-- Legislation 360 — core schema for the Supabase runtime.
-- Rebuildable from code: `supabase db reset` (local) or `supabase db push` (remote, owner-approved only).
-- No real data, passwords, e-mails or keys here. See docs/DATA_MODEL.md and docs/adr/0001-*.md.
--
-- Layout
--   app.*      private schema, NOT exposed through the Data API (PostgREST). Business data + identities.
--   public.*   only what a signed-in browser may touch directly: its own preferences, a metadata-only
--              change feed for Realtime, and RPCs that are granted to service_role only.
-- Every business write goes through the l360-api Edge Function, which runs the shared TypeScript
-- permission/validation/audit core (src/core/server.ts) and commits with public.l360_apply().

create schema if not exists app;
revoke all on schema app from public, anon, authenticated;
grant usage on schema app to service_role;
-- authenticated needs USAGE only so RLS policies can call app.my_role(); every table stays revoked + RLS.
grant usage on schema app to authenticated;

-- ───────────────────────── identities (relational) ─────────────────────────

create table app.organizations (
  id            text primary key check (id ~ '^[a-z][a-z0-9_]{1,40}$'),
  name          text not null,
  -- Business roles a member of this organisation may hold. A profile whose person has another role is refused.
  allowed_roles text[] not null,
  created_at    timestamptz not null default now(),
  created_by    uuid,
  updated_at    timestamptz not null default now(),
  updated_by    uuid,
  version       integer not null default 1,
  deleted_at    timestamptz
);

-- One row per sign-in account. The business role lives on the person record (app.records, tbl='people'),
-- because the shared core reads it there; the profile adds organisation, activation and the link.
create table app.profiles (
  user_id              uuid primary key references auth.users (id) on delete cascade,
  person_id            text not null unique,
  org_id               text not null references app.organizations (id),
  active               boolean not null default true,
  must_change_password boolean not null default true,
  created_at           timestamptz not null default now(),
  created_by           uuid,
  updated_at           timestamptz not null default now(),
  updated_by           uuid,
  version              integer not null default 1,
  deleted_at           timestamptz
);
create index profiles_org on app.profiles (org_id);

-- ───────────────────────── business data (generic, versioned) ─────────────────────────

create table app.records (
  tbl        text not null check (tbl ~ '^[a-z_]{2,40}$'),
  id         text not null check (length(id) between 1 and 120),
  version    integer not null check (version >= 1),
  row        jsonb not null check (jsonb_typeof(row) = 'object'),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz,
  primary key (tbl, id)
);
create index records_tbl_updated on app.records (tbl, updated_at desc);
create index records_live on app.records (tbl) where deleted_at is null;

-- Per-field audit, written in the same transaction as the change (public.l360_apply).
create table app.audit_log (
  id             text primary key,
  at             timestamptz not null,
  actor_id       text not null,            -- business person id
  actor_user     uuid,                     -- auth user that made the request
  org_id         text,
  tbl            text not null,
  row_id         text not null,
  field          text not null,
  old_value      jsonb,
  new_value      jsonb,
  via            text not null check (via in ('direct','import','ai_suggestion','sync','undo','delete','admin')),
  row_version    integer,
  correlation_id uuid,
  import_ref     text,
  source         text not null default 'web'
);
create index audit_row on app.audit_log (tbl, row_id, at desc);
create index audit_at on app.audit_log (at desc);
create index audit_actor on app.audit_log (actor_id, at desc);

-- Idempotency: a retried request with the same key returns the first answer instead of writing twice.
create table app.idempotency (
  key        text primary key check (length(key) between 8 and 100),
  user_id    uuid not null,
  result     jsonb not null,
  created_at timestamptz not null default now()
);
create index idempotency_created on app.idempotency (created_at);

alter table app.organizations enable row level security;
alter table app.profiles      enable row level security;
alter table app.records       enable row level security;
alter table app.audit_log     enable row level security;
alter table app.idempotency   enable row level security;
-- Default deny: no policies for anon/authenticated on app.*. Only service_role (bypassrls) reaches them.
revoke all on all tables in schema app from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema app to service_role;

-- Audit is append-only, even for the service role: no update/delete.
revoke update, delete, truncate on app.audit_log from service_role;

-- ───────────────────────── helpers ─────────────────────────

create or replace function app.touch() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.version := old.version + 1; end if;
  return new;
end $$;
create trigger organizations_touch before update on app.organizations for each row execute function app.touch();
create trigger profiles_touch      before update on app.profiles      for each row execute function app.touch();

-- The business role of the signed-in user (null when unknown or deactivated). Used by RLS on public.change_feed.
create or replace function app.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select r.row ->> 'role'
  from app.profiles p
  join app.records r on r.tbl = 'people' and r.id = p.person_id and r.deleted_at is null
  where p.user_id = (select auth.uid()) and p.active and p.deleted_at is null
    and coalesce((r.row ->> 'active')::boolean, true)
$$;
revoke all on function app.my_role() from public, anon;
grant execute on function app.my_role() to authenticated, service_role;
