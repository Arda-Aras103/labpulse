-- Harden LabPulse RLS policies, append-only audit log, and database-level prod guardrails
-- Additive migration (never modifies 20261226111500_create_labpulse_tables.sql)

-- 1) Enforce env=prod & protected guardrails at the PostgreSQL layer (defense in depth)
alter table public.lab_sessions
  add constraint lab_sessions_prod_requires_protected
    check (environment <> 'prod' or protected),
  add constraint lab_sessions_protected_cannot_teardown
    check (not ((protected or environment = 'prod') and status = 'torn_down'));

drop policy if exists "lab_sessions_delete_own" on public.lab_sessions;
create policy "lab_sessions_delete_own" on public.lab_sessions for delete
  to authenticated
  using (
    (select auth.uid()) = owner_id
    and not protected
    and environment <> 'prod'
  );

-- 2) Prevent cross-tenant FK existence probing on teardown_events.lab_session_id
create index if not exists teardown_events_lab_session_idx
  on public.teardown_events (lab_session_id)
  where lab_session_id is not null;

drop policy if exists "teardown_events_insert_own" on public.teardown_events;
create policy "teardown_events_insert_own" on public.teardown_events for insert
  to authenticated
  with check (
    (select auth.uid()) = owner_id
    and (
      lab_session_id is null
      or exists (
        select 1
        from public.lab_sessions s
        where s.id = lab_session_id
          and s.owner_id = (select auth.uid())
      )
    )
  );

-- 3) Make teardown_events append-only for authenticated clients (immutable audit trail)
drop policy if exists "teardown_events_update_own" on public.teardown_events;
drop policy if exists "teardown_events_delete_own" on public.teardown_events;
revoke update, delete on public.teardown_events from authenticated;
