-- Create LabPulse core tables with owner-only Row Level Security (AWS Amplify Gen 3 PostgreSQL 17)

create table public.lab_sessions (
  id                     bigint generated always as identity primary key,
  owner_id               text not null default auth.uid() references auth."user"(id) on delete cascade,
  name                   text not null,
  environment            text not null default 'dev' check (environment in ('dev', 'workshop', 'sandbox', 'prod')),
  region                 text not null default 'eu-west-1',
  owner_label            text not null default '',
  blueprint_id           text,
  ttl_hours              integer not null default 6 check (ttl_hours > 0 and ttl_hours <= 720),
  started_at             timestamptz not null default now(),
  expires_at             timestamptz not null,
  status                 text not null default 'running' check (status in ('running', 'torn_down')),
  protected              boolean not null default false,
  budget_usd             numeric(10, 2) not null default 10.00 check (budget_usd >= 0),
  estimated_monthly_usd  numeric(10, 2) not null default 0.00 check (estimated_monthly_usd >= 0),
  resources              jsonb not null default '[]'::jsonb,
  notes                  text not null default '',
  torn_down_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index lab_sessions_owner_idx on public.lab_sessions (owner_id);
create index lab_sessions_status_expires_idx on public.lab_sessions (owner_id, status, expires_at);

alter table public.lab_sessions enable row level security;

create policy "lab_sessions_select_own" on public.lab_sessions for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "lab_sessions_insert_own" on public.lab_sessions for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "lab_sessions_update_own" on public.lab_sessions for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "lab_sessions_delete_own" on public.lab_sessions for delete
  to authenticated using ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.lab_sessions to authenticated;

create table public.teardown_events (
  id                     bigint generated always as identity primary key,
  owner_id               text not null default auth.uid() references auth."user"(id) on delete cascade,
  lab_session_id         bigint references public.lab_sessions(id) on delete set null,
  lab_name               text not null,
  action                 text not null check (action in ('created', 'extended', 'torn_down', 'protected_block')),
  prevented_monthly_usd  numeric(10, 2) not null default 0.00 check (prevented_monthly_usd >= 0),
  summary                text not null default '',
  created_at             timestamptz not null default now()
);

create index teardown_events_owner_idx on public.teardown_events (owner_id, created_at desc);

alter table public.teardown_events enable row level security;

create policy "teardown_events_select_own" on public.teardown_events for select
  to authenticated using ((select auth.uid()) = owner_id);
create policy "teardown_events_insert_own" on public.teardown_events for insert
  to authenticated with check ((select auth.uid()) = owner_id);
create policy "teardown_events_update_own" on public.teardown_events for update
  to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
create policy "teardown_events_delete_own" on public.teardown_events for delete
  to authenticated using ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.teardown_events to authenticated;
