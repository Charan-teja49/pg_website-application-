-- PG — Hostel Management
-- Migration 0010: Single Generic PG Configuration Table
--
-- Non-destructive, additive migration.
-- Establishes the single property configuration table (`pg_config`) for the deployment.
-- Preserves existing multi-building schema, `buildings` table, `building_id` columns,
-- foreign keys, RLS policies, views, triggers, and all existing data.

-- ============================================================
-- 1. CREATE PG_CONFIG TABLE (SINGLE-RECORD ENFORCED)
-- ============================================================
create table if not exists pg_config (
  id           bigint primary key default 1 check (id = 1),
  name         text not null default 'PG',
  address      text default 'Main Road, PG Hostel',
  phone        text default '+91 9876543210',
  email        text default 'contact@pghostel.com',
  description  text default 'Single Generic PG Management Property',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Seed initial single PG property configuration row if empty
insert into pg_config (id, name, address, phone, email, description)
values (1, 'PG', 'Main Road, PG Hostel', '+91 9876543210', 'contact@pghostel.com', 'Single Generic PG Management Property')
on conflict (id) do nothing;

-- Keep updated_at fresh on pg_config updates
drop trigger if exists trg_pg_config_updated on pg_config;
create trigger trg_pg_config_updated
  before update on pg_config
  for each row execute function set_updated_at();

-- ============================================================
-- 2. ROW-LEVEL SECURITY (RLS) POLICIES FOR PG_CONFIG
-- ============================================================
alter table pg_config enable row level security;

-- Read access: All authenticated users (students & staff) can read PG configuration
drop policy if exists "pg_config_read_authenticated" on pg_config;
create policy "pg_config_read_authenticated"
  on pg_config for select to authenticated
  using (true);

-- Read access: Anonymous users (for public view) can read PG configuration
drop policy if exists "pg_config_read_anon" on pg_config;
create policy "pg_config_read_anon"
  on pg_config for select to anon
  using (true);

-- Write access: Admin users only
drop policy if exists "pg_config_write_admin" on pg_config;
create policy "pg_config_write_admin"
  on pg_config for all to authenticated
  using (
    exists (
      select 1 from admins
      where auth_user_id = auth.uid() and is_active = true
    )
  )
  with check (
    exists (
      select 1 from admins
      where auth_user_id = auth.uid() and is_active = true
    )
  );
