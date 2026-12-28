-- Lock prod/protected downgrade via UPDATE and bound text/JSONB input sizes
-- Additive migration (never modifies earlier migrations)

-- 1) Prevent client UPDATE from downgrading env=prod or disabling protection
create or replace function public.prevent_prod_protection_downgrade()
returns trigger
language plpgsql
as $$
begin
  if old.environment = 'prod' and new.environment <> 'prod' then
    raise exception 'Cannot downgrade environment from prod via client update'
      using errcode = '42501';
  end if;

  if old.protected and not new.protected then
    raise exception 'Cannot disable protection flag via client update'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists lab_sessions_prevent_prod_downgrade on public.lab_sessions;
create trigger lab_sessions_prevent_prod_downgrade
  before update on public.lab_sessions
  for each row
  execute function public.prevent_prod_protection_downgrade();

-- 2) Bound text & JSONB payload sizes at the database layer (defense against Data API storage abuse)
alter table public.lab_sessions
  add constraint lab_sessions_name_len check (char_length(name) between 1 and 120),
  add constraint lab_sessions_region_len check (char_length(region) between 2 and 32),
  add constraint lab_sessions_owner_label_len check (char_length(owner_label) <= 120),
  add constraint lab_sessions_notes_len check (char_length(notes) <= 2000),
  add constraint lab_sessions_resources_bounds check (
    jsonb_typeof(resources) = 'array'
    and octet_length(resources::text) <= 8192
  );

alter table public.teardown_events
  add constraint teardown_events_lab_name_len check (char_length(lab_name) between 1 and 120),
  add constraint teardown_events_summary_len check (char_length(summary) <= 500);
