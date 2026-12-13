-- ============================================================================
-- Migration 004: Phase 1 Device/Session Management & Security Activity Logs
-- ============================================================================
-- Non-destructive, idempotent migration.
-- Adds:
--   1. public.user_sessions — tracks active device/browser sessions alongside
--      real Supabase Auth signOut({ scope: 'local' | 'others' | 'global' }) revocation
--   2. public.security_events — immutable append-only user security activity log
--      (never stores passwords, JWTs, or secrets)
--   3. Authorized RPCs: upsert_my_session(), mark_other_sessions_revoked(), log_security_event()
--
-- Rollback guidance:
--   Drop tables public.user_sessions and public.security_events and associated RPCs.
-- ============================================================================

create table if not exists public.user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  session_key text not null,
  device_name text not null,
  browser text not null,
  os text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint user_sessions_unique_key unique (user_id, session_key)
);

create index if not exists idx_user_sessions_user_active
  on public.user_sessions (user_id, last_active_at desc);

alter table public.user_sessions enable row level security;

drop policy if exists "user_sessions_select_own" on public.user_sessions;
create policy "user_sessions_select_own"
  on public.user_sessions for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "user_sessions_delete_own" on public.user_sessions;
create policy "user_sessions_delete_own"
  on public.user_sessions for delete
  to authenticated
  using (user_id = auth.uid());

-- Writes go through RPCs so timestamps & user_id are server-controlled
revoke all on table public.user_sessions from public, anon, authenticated;
grant select, delete on table public.user_sessions to authenticated;
grant all on table public.user_sessions to service_role;

create table if not exists public.security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null check (event_type in (
    'login_success',
    'new_device_session',
    'password_changed',
    'password_reset_requested',
    'email_change_requested',
    'session_revoked',
    'all_other_sessions_revoked',
    'all_sessions_revoked',
    'privacy_settings_updated',
    'account_deletion_requested'
  )),
  summary text not null,
  device_info text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_security_events_user_created
  on public.security_events (user_id, created_at desc);

alter table public.security_events enable row level security;

-- Strictly append-only audit log: users can only SELECT their own events
drop policy if exists "security_events_select_own" on public.security_events;
create policy "security_events_select_own"
  on public.security_events for select
  to authenticated
  using (user_id = auth.uid());

revoke all on table public.security_events from public, anon, authenticated;
grant select on table public.security_events to authenticated;
grant all on table public.security_events to service_role;

-- Upsert current browser/device session heartbeat (logs new_device_session on first sight)
create or replace function public.upsert_my_session(
  p_session_key text,
  p_device_name text,
  p_browser text,
  p_os text
)
returns public.user_sessions
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_clean_key text := left(trim(coalesce(p_session_key, '')), 128);
  v_existed boolean := false;
  v_row public.user_sessions;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;
  if char_length(v_clean_key) < 8 then
    raise exception 'Invalid session key';
  end if;

  select exists (
    select 1 from public.user_sessions
    where user_id = v_caller and session_key = v_clean_key
  ) into v_existed;

  insert into public.user_sessions (
    user_id,
    session_key,
    device_name,
    browser,
    os,
    is_active,
    created_at,
    last_active_at,
    revoked_at
  )
  values (
    v_caller,
    v_clean_key,
    left(coalesce(nullif(trim(p_device_name), ''), 'Web Device'), 80),
    left(coalesce(nullif(trim(p_browser), ''), 'Browser'), 60),
    left(coalesce(nullif(trim(p_os), ''), 'Unknown OS'), 60),
    true,
    now(),
    now(),
    null
  )
  on conflict (user_id, session_key) do update
  set device_name = excluded.device_name,
      browser = excluded.browser,
      os = excluded.os,
      is_active = true,
      last_active_at = now(),
      revoked_at = null
  returning * into v_row;

  if not v_existed then
    insert into public.security_events (user_id, event_type, summary, device_info)
    values (
      v_caller,
      'new_device_session',
      'Signed in on ' || v_row.device_name,
      v_row.browser || ' on ' || v_row.os
    );
  end if;

  return v_row;
end;
$$;

-- Record session revocation after real Supabase Auth signOut({ scope: 'others' | 'global' | 'local' })
create or replace function public.mark_sessions_revoked(
  p_scope text,
  p_keep_session_key text default null
)
returns int
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_count int := 0;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  if p_scope = 'others' then
    update public.user_sessions
    set is_active = false,
        revoked_at = now()
    where user_id = v_caller
      and is_active = true
      and (p_keep_session_key is null or session_key <> p_keep_session_key);
    get diagnostics v_count = row_count;

    insert into public.security_events (user_id, event_type, summary)
    values (v_caller, 'all_other_sessions_revoked', 'Signed out all other active sessions');
  elsif p_scope = 'global' then
    update public.user_sessions
    set is_active = false,
        revoked_at = now()
    where user_id = v_caller
      and is_active = true;
    get diagnostics v_count = row_count;

    insert into public.security_events (user_id, event_type, summary)
    values (v_caller, 'all_sessions_revoked', 'Signed out all active sessions across all devices');
  elsif p_scope = 'local' and p_keep_session_key is not null then
    update public.user_sessions
    set is_active = false,
        revoked_at = now()
    where user_id = v_caller
      and session_key = p_keep_session_key;
    get diagnostics v_count = row_count;
  end if;

  return v_count;
end;
$$;

-- Append-only security event logger (never accepts secret tokens)
create or replace function public.log_security_event(
  p_event_type text,
  p_summary text,
  p_device_info text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  insert into public.security_events (user_id, event_type, summary, device_info)
  values (
    v_caller,
    p_event_type,
    left(coalesce(nullif(trim(p_summary), ''), p_event_type), 200),
    left(nullif(trim(coalesce(p_device_info, '')), ''), 120)
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.upsert_my_session(text, text, text, text) from public, anon, authenticated;
revoke all on function public.mark_sessions_revoked(text, text) from public, anon, authenticated;
revoke all on function public.log_security_event(text, text, text) from public, anon, authenticated;

grant execute on function public.upsert_my_session(text, text, text, text) to authenticated;
grant execute on function public.mark_sessions_revoked(text, text) to authenticated;
grant execute on function public.log_security_event(text, text, text) to authenticated;
