-- LIBRA CCTV — initial database schema
-- Run with: supabase db push (after linking a project)

create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Profiles (roles)
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('admin', 'operator', 'viewer');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role public.user_role not null default 'viewer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce((new.raw_user_meta_data->>'role')::public.user_role, 'viewer')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Cameras
-- ---------------------------------------------------------------------------
create type public.camera_status as enum ('online', 'offline', 'degraded', 'unknown');

create table public.cameras (
  id uuid primary key default uuid_generate_v4(),
  device_id text unique not null,
  name text not null,
  location text,
  owner_id uuid references public.profiles(id) on delete set null,
  status public.camera_status not null default 'offline',
  last_seen_at timestamptz,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index cameras_owner_idx on public.cameras(owner_id);
create index cameras_status_idx on public.cameras(status);

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------
create type public.event_type as enum (
  'motion', 'person', 'vehicle', 'object', 'intrusion', 'scene_change', 'presence', 'unknown'
);

create table public.events (
  id text primary key,
  camera_id uuid references public.cameras(id) on delete set null,
  camera_device_id text,
  camera_name text,
  user_id uuid references public.profiles(id) on delete set null,
  event_type public.event_type not null,
  confidence numeric(4,3),
  object_count integer not null default 0,
  motion_detected boolean not null default false,
  snapshot_url text,
  clip_url text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index events_camera_idx on public.events(camera_id);
create index events_created_idx on public.events(created_at desc);
create index events_type_idx on public.events(event_type);
create index events_metadata_idx on public.events using gin (metadata);

-- ---------------------------------------------------------------------------
-- Alerts
-- ---------------------------------------------------------------------------
create type public.alert_channel as enum ('in_app', 'push', 'telegram', 'email', 'sound');
create type public.alert_status as enum ('pending', 'sent', 'failed');

create table public.alerts (
  id uuid primary key default uuid_generate_v4(),
  event_id text references public.events(id) on delete cascade,
  camera_id uuid references public.cameras(id) on delete set null,
  camera_device_id text,
  channel public.alert_channel not null,
  status public.alert_status not null default 'pending',
  message text,
  created_at timestamptz not null default now()
);

create index alerts_event_idx on public.alerts(event_id);
create index alerts_created_idx on public.alerts(created_at desc);

-- ---------------------------------------------------------------------------
-- Audit logs
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  resource text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_created_idx on public.audit_logs(created_at desc);
create index audit_user_idx on public.audit_logs(user_id);

-- ---------------------------------------------------------------------------
-- Camera health
-- ---------------------------------------------------------------------------
create table public.camera_health (
  id uuid primary key default uuid_generate_v4(),
  camera_id uuid references public.cameras(id) on delete cascade,
  battery_level integer,
  storage_free_mb integer,
  network_quality text,
  fps integer,
  temperature_c numeric(5,2),
  reported_at timestamptz not null default now()
);

create index health_camera_idx on public.camera_health(camera_id, reported_at desc);

-- ---------------------------------------------------------------------------
-- Emergency contacts
-- ---------------------------------------------------------------------------
create table public.emergency_contacts (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  email text,
  phone text,
  telegram_chat_id text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helper: role check
-- ---------------------------------------------------------------------------
create or replace function public.current_role()
returns public.user_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role() = 'admin';
$$;

create or replace function public.is_operator_or_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role() in ('admin', 'operator');
$$;

-- ---------------------------------------------------------------------------
-- Updated-at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end;
$$;

create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Realtime publication
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.events;
alter publication supabase_realtime add table public.alerts;
alter publication supabase_realtime add table public.cameras;
alter publication supabase_realtime add table public.camera_health;
