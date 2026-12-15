-- Browser-facing objects and service-only RPCs. See docs/PERMISSIONS_MATRIX.md.

-- ───────────────────────── personal preferences (private by default) ─────────────────────────
create table public.user_prefs (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  prefs      jsonb not null default '{}'::jsonb check (jsonb_typeof(prefs) = 'object' and pg_column_size(prefs) < 32768),
  updated_at timestamptz not null default now(),
  version    integer not null default 1
);
alter table public.user_prefs enable row level security;
revoke all on public.user_prefs from public, anon;
grant select, insert, update on public.user_prefs to authenticated;
create policy prefs_select_own on public.user_prefs for select to authenticated using (user_id = (select auth.uid()));
create policy prefs_insert_own on public.user_prefs for insert to authenticated with check (user_id = (select auth.uid()));
create policy prefs_update_own on public.user_prefs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger user_prefs_touch before update on public.user_prefs for each row execute function app.touch();

-- ───────────────────────── change feed (metadata only, for Realtime) ─────────────────────────
-- Carries the table name only: no row id, no values. A client that sees an event re-reads its own,
-- permission-filtered snapshot from the Edge Function. Treasury users only see events for their tables.
create table public.change_feed (
  id  bigint generated always as identity primary key,
  at  timestamptz not null default now(),
  tbl text not null
);
create index change_feed_at on public.change_feed (at);
alter table public.change_feed enable row level security;
revoke all on public.change_feed from public, anon;
grant select on public.change_feed to authenticated;
create policy feed_select on public.change_feed for select to authenticated using (
  case (select app.my_role())
    when 'treasury' then tbl in ('cycles','people','decisions','anchor_cards','procedure_stages','lists')
    when 'ministry_viewer' then false
    else (select app.my_role()) is not null
  end
);
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.change_feed;
  end if;
end $$;

-- ───────────────────────── service-only RPCs ─────────────────────────

-- Identity of a request: profile + organisation. Called by the Edge Function after verifying the JWT.
create or replace function public.l360_profile(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('user_id', p.user_id, 'person_id', p.person_id, 'org_id', p.org_id, 'active', p.active,
                            'must_change_password', p.must_change_password, 'allowed_roles', to_jsonb(o.allowed_roles),
                            'org_name', o.name)
  from app.profiles p join app.organizations o on o.id = p.org_id and o.deleted_at is null
  where p.user_id = p_user and p.deleted_at is null
$$;

-- Full snapshot for the shared core. Audit is capped to the most recent p_audit_limit entries.
create or replace function public.l360_snapshot(p_audit_limit integer default 20000) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'records', coalesce((select jsonb_object_agg(tbl, rows) from (
        select tbl, jsonb_agg(row order by id) as rows from app.records group by tbl) t), '{}'::jsonb),
    'audit', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'actor_id', actor_id, 'table', tbl, 'row_id', row_id, 'field', field, 'old_value', old_value, 'new_value', new_value, 'via', via) order by at, id)
      from (select * from app.audit_log where via <> 'admin' order by at desc, id desc limit greatest(p_audit_limit, 0)) a), '[]'::jsonb)
  )
$$;

-- Atomic commit of one request: optimistic version checks, rows, audit, change feed and idempotency in ONE transaction.
-- p_changes: [{tbl, id, expected (null = insert), row}]  p_audit: [AuditEntry]
create or replace function public.l360_apply(p_changes jsonb, p_audit jsonb, p_user uuid, p_org text,
                                             p_correlation uuid, p_idem text default null, p_result jsonb default null,
                                             p_source text default 'web')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c jsonb; n integer; v integer; tbls text[] := '{}'::text[];
begin
  if p_idem is not null then
    perform 1 from app.idempotency where key = p_idem;
    if found then raise exception 'idempotent replay' using errcode = 'P0001', hint = 'duplicate'; end if;
  end if;
  for c in select * from jsonb_array_elements(coalesce(p_changes, '[]'::jsonb)) loop
    v := (c -> 'row' ->> 'version')::integer;
    if c -> 'expected' is null or jsonb_typeof(c -> 'expected') = 'null' then
      insert into app.records (tbl, id, version, row, created_by, updated_by, deleted_at)
      values (c ->> 'tbl', c ->> 'id', v, c -> 'row', p_user, p_user, (c -> 'row' ->> 'deleted_at')::timestamptz)
      on conflict (tbl, id) do nothing;
      get diagnostics n = row_count;
    else
      update app.records set version = v, row = c -> 'row', updated_at = now(), updated_by = p_user,
             deleted_at = (c -> 'row' ->> 'deleted_at')::timestamptz
      where tbl = c ->> 'tbl' and id = c ->> 'id' and version = (c ->> 'expected')::integer;
      get diagnostics n = row_count;
    end if;
    if n <> 1 then
      raise exception 'version conflict on %/%', c ->> 'tbl', c ->> 'id' using errcode = '40001', hint = 'conflict';
    end if;
    tbls := array_append(tbls, c ->> 'tbl');
  end loop;

  insert into app.audit_log (id, at, actor_id, actor_user, org_id, tbl, row_id, field, old_value, new_value, via, row_version, correlation_id, source)
  select a ->> 'id', (a ->> 'at')::timestamptz, a ->> 'actor_id', p_user, p_org, a ->> 'table', a ->> 'row_id', a ->> 'field',
         a -> 'old_value', a -> 'new_value', a ->> 'via',
         (select (x -> 'row' ->> 'version')::integer from jsonb_array_elements(p_changes) x
           where x ->> 'tbl' = a ->> 'table' and x ->> 'id' = a ->> 'row_id' limit 1),
         p_correlation, p_source
  from jsonb_array_elements(coalesce(p_audit, '[]'::jsonb)) a;

  insert into public.change_feed (tbl) select distinct unnest(tbls);
  if p_idem is not null then
    insert into app.idempotency (key, user_id, result) values (p_idem, p_user, coalesce(p_result, '{}'::jsonb));
  end if;
  return jsonb_build_object('ok', true, 'rows', jsonb_array_length(coalesce(p_changes, '[]'::jsonb)));
end $$;

create or replace function public.l360_idempotent(p_idem text, p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select result from app.idempotency where key = p_idem and user_id = p_user
$$;

-- Admin: accounts, activation, audit of admin actions. Authorisation (admin role) is checked in the Edge Function.
create or replace function public.l360_admin_users() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'email', u.email, 'person_id', p.person_id, 'org_id', p.org_id,
           'active', p.active, 'must_change_password', p.must_change_password, 'last_sign_in_at', u.last_sign_in_at,
           'created_at', p.created_at) order by p.created_at), '[]'::jsonb)
  from app.profiles p join auth.users u on u.id = p.user_id where p.deleted_at is null
$$;

create or replace function public.l360_admin_upsert_profile(p_actor_user uuid, p_actor_person text, p_user uuid, p_person text,
                                                            p_org text, p_active boolean, p_must_change boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare old app.profiles;
begin
  select * into old from app.profiles where user_id = p_user;
  insert into app.profiles (user_id, person_id, org_id, active, must_change_password, created_by, updated_by)
  values (p_user, p_person, p_org, coalesce(p_active, true), coalesce(p_must_change, true), p_actor_user, p_actor_user)
  on conflict (user_id) do update set person_id = excluded.person_id, org_id = excluded.org_id,
    active = coalesce(p_active, app.profiles.active), must_change_password = coalesce(p_must_change, app.profiles.must_change_password),
    updated_by = p_actor_user;
  insert into app.audit_log (id, at, actor_id, actor_user, org_id, tbl, row_id, field, old_value, new_value, via, source)
  values (gen_random_uuid()::text, now(), coalesce(p_actor_person, 'system'), p_actor_user, p_org, 'profiles', p_user::text,
          case when old.user_id is null then 'create' else 'update' end,
          case when old.user_id is null then null else jsonb_build_object('person_id', old.person_id, 'org_id', old.org_id, 'active', old.active) end,
          jsonb_build_object('person_id', p_person, 'org_id', p_org, 'active', coalesce(p_active, old.active, true)), 'admin', 'admin');
  return jsonb_build_object('ok', true);
end $$;

-- Free-tier indicators for the admin screen (no business values).
create or replace function public.l360_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'records', (select count(*) from app.records),
    'audit', (select count(*) from app.audit_log),
    'users', (select count(*) from app.profiles where deleted_at is null),
    'active_users', (select count(*) from app.profiles where active and deleted_at is null),
    'feed', (select count(*) from public.change_feed),
    'orgs', (select coalesce(jsonb_object_agg(id, to_jsonb(allowed_roles)), '{}'::jsonb) from app.organizations where deleted_at is null),
    'org_names', (select coalesce(jsonb_object_agg(id, name), '{}'::jsonb) from app.organizations where deleted_at is null),
    'now', now())
$$;

-- Housekeeping, safe to run any time (idempotency keys > 2 days, change feed > 7 days).
create or replace function public.l360_housekeeping() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a integer; b integer;
begin
  delete from app.idempotency where created_at < now() - interval '2 days'; get diagnostics a = row_count;
  delete from public.change_feed where at < now() - interval '7 days'; get diagnostics b = row_count;
  return jsonb_build_object('idempotency', a, 'feed', b);
end $$;

-- Lock every RPC down to the service role. The browser never calls them directly.
do $$ declare f text; begin
  foreach f in array array['l360_profile(uuid)','l360_snapshot(integer)',
    'l360_apply(jsonb,jsonb,uuid,text,uuid,text,jsonb,text)','l360_idempotent(text,uuid)','l360_admin_users()',
    'l360_admin_upsert_profile(uuid,text,uuid,text,text,boolean,boolean)','l360_status()','l360_housekeeping()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- New functions in public are not executable by anon/authenticated unless granted explicitly.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
