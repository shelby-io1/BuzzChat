-- =============================================================================
-- Migration 009: Corporate Event Handler (Teams, Tasks, Registration & Check-In)
-- =============================================================================
-- Adds:
--   1. Corporate registration settings on public.events
--   2. public.event_teams & public.event_team_members (Registration, Security, Decor, etc.)
--   3. public.event_tasks (team checklists & assignments)
--   4. public.event_registrations (custom form fields, approval workflow, QR pass codes, check-in)
--   5. Strict RLS + Role-based authorization helpers + Atomic RPCs + Realtime
-- =============================================================================

begin;

-- 1. Extend public.events with corporate registration settings
alter table public.events
  add column if not exists registration_enabled boolean not null default true,
  add column if not exists require_approval boolean not null default false,
  add column if not exists registration_fields jsonb not null default '[
    {"key":"id_number","label":"Student / Employee ID","required":true},
    {"key":"department","label":"Department / Organization","required":true},
    {"key":"phone","label":"Phone Number","required":false}
  ]'::jsonb;

-- 2. Event Teams (Registration, Security, Decor, Logistics, Media, etc.)
create table if not exists public.event_teams (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  category text not null default 'custom'
    check (category in ('registration', 'security', 'decor', 'logistics', 'media', 'hospitality', 'technical', 'custom')),
  description text not null default '',
  color text not null default '#3D4B59',
  can_view_registrations boolean not null default false,
  can_manage_registrations boolean not null default false,
  can_checkin boolean not null default false,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, name)
);

create index if not exists idx_event_teams_event on public.event_teams (event_id, created_at asc);

create table if not exists public.event_team_members (
  team_id uuid not null references public.event_teams(id) on delete cascade,
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('lead', 'member')),
  added_by uuid references public.profiles(id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create index if not exists idx_event_team_members_event_user on public.event_team_members (event_id, user_id);
create index if not exists idx_event_team_members_user on public.event_team_members (user_id);

-- 3. Team Tasks & Checklists
create table if not exists public.event_tasks (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  team_id uuid not null references public.event_teams(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  notes text not null default '',
  assignee_id uuid references public.profiles(id) on delete set null,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_at timestamptz,
  completed_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_event_tasks_event_team on public.event_tasks (event_id, team_id, created_at asc);
create index if not exists idx_event_tasks_assignee on public.event_tasks (assignee_id) where assignee_id is not null;

-- 4. Event Registrations & Check-In Roster
create table if not exists public.event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'approved'
    check (status in ('pending', 'approved', 'rejected', 'waitlist', 'cancelled')),
  pass_code text not null,
  form_data jsonb not null default '{}'::jsonb,
  checked_in boolean not null default false,
  checked_in_at timestamptz,
  checked_in_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  registered_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, user_id),
  unique (event_id, pass_code)
);

create index if not exists idx_event_registrations_event_status on public.event_registrations (event_id, status, registered_at asc);
create index if not exists idx_event_registrations_pass on public.event_registrations (event_id, pass_code);
create index if not exists idx_event_registrations_user on public.event_registrations (user_id);

-- 5. Authorization Helper Functions
create or replace function public.is_event_team_member(p_event_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.event_team_members etm
    where etm.event_id = p_event_id
      and etm.user_id = p_user_id
  );
$$;

revoke all on function public.is_event_team_member(uuid, uuid) from public, anon;
grant execute on function public.is_event_team_member(uuid, uuid) to authenticated;

create or replace function public.is_event_team_lead(p_team_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.event_team_members etm
    where etm.team_id = p_team_id
      and etm.user_id = p_user_id
      and etm.role = 'lead'
  );
$$;

revoke all on function public.is_event_team_lead(uuid, uuid) from public, anon;
grant execute on function public.is_event_team_lead(uuid, uuid) to authenticated;

create or replace function public.can_view_event_registrations(p_event_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.is_event_host(p_event_id, p_user_id)
    or exists (
      select 1
      from public.event_team_members etm
      join public.event_teams et on et.id = etm.team_id
      where etm.event_id = p_event_id
        and etm.user_id = p_user_id
        and (et.can_view_registrations or et.can_manage_registrations or et.can_checkin)
    );
$$;

revoke all on function public.can_view_event_registrations(uuid, uuid) from public, anon;
grant execute on function public.can_view_event_registrations(uuid, uuid) to authenticated;

create or replace function public.can_manage_event_registrations(p_event_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.is_event_host(p_event_id, p_user_id)
    or exists (
      select 1
      from public.event_team_members etm
      join public.event_teams et on et.id = etm.team_id
      where etm.event_id = p_event_id
        and etm.user_id = p_user_id
        and et.can_manage_registrations = true
    );
$$;

revoke all on function public.can_manage_event_registrations(uuid, uuid) from public, anon;
grant execute on function public.can_manage_event_registrations(uuid, uuid) to authenticated;

create or replace function public.can_checkin_event(p_event_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select public.is_event_host(p_event_id, p_user_id)
    or exists (
      select 1
      from public.event_team_members etm
      join public.event_teams et on et.id = etm.team_id
      where etm.event_id = p_event_id
        and etm.user_id = p_user_id
        and et.can_checkin = true
    );
$$;

revoke all on function public.can_checkin_event(uuid, uuid) from public, anon;
grant execute on function public.can_checkin_event(uuid, uuid) to authenticated;

-- Update can_view_event so assigned event team members can also view private events
create or replace function public.can_view_event(p_event_id uuid, p_user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_ev record;
begin
  if p_user_id is null then
    return false;
  end if;

  select id, creator_id, community_id, visibility
  into v_ev
  from public.events
  where id = p_event_id;

  if v_ev.id is null then
    return false;
  end if;

  if v_ev.creator_id = p_user_id
     or public.is_event_host(p_event_id, p_user_id)
     or public.is_event_team_member(p_event_id, p_user_id) then
    return true;
  end if;

  if public.is_blocked_between(v_ev.creator_id, p_user_id) then
    return false;
  end if;

  if v_ev.visibility = 'public' then
    return true;
  end if;

  if v_ev.visibility = 'community' then
    return v_ev.community_id is not null
      and public.is_community_member(v_ev.community_id, p_user_id);
  end if;

  -- private: invited, existing attendee, or registered
  return exists (
    select 1
    from public.event_rsvps er
    where er.event_id = p_event_id
      and er.user_id = p_user_id
  ) or exists (
    select 1
    from public.event_registrations reg
    where reg.event_id = p_event_id
      and reg.user_id = p_user_id
  );
end;
$$;

-- Helper: Generate readable 6-char pass code (BZ-XXXXXX)
create or replace function public.generate_event_pass_code(p_event_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_attempt int := 0;
  v_i int;
begin
  loop
    v_attempt := v_attempt + 1;
    v_code := 'BZ-';
    for v_i in 1..6 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
    end loop;

    exit when not exists (
      select 1
      from public.event_registrations
      where event_id = p_event_id and pass_code = v_code
    ) or v_attempt >= 25;
  end loop;

  return v_code;
end;
$$;

revoke all on function public.generate_event_pass_code(uuid) from public, anon, authenticated;

-- 6. RLS & Least-Privilege Grants
alter table public.event_teams enable row level security;
alter table public.event_team_members enable row level security;
alter table public.event_tasks enable row level security;
alter table public.event_registrations enable row level security;

drop policy if exists "event_teams_select_authorized" on public.event_teams;
create policy "event_teams_select_authorized"
  on public.event_teams for select
  to authenticated
  using (public.can_view_event(event_id, auth.uid()));

drop policy if exists "event_team_members_select_authorized" on public.event_team_members;
create policy "event_team_members_select_authorized"
  on public.event_team_members for select
  to authenticated
  using (public.can_view_event(event_id, auth.uid()));

drop policy if exists "event_tasks_select_authorized" on public.event_tasks;
create policy "event_tasks_select_authorized"
  on public.event_tasks for select
  to authenticated
  using (
    public.is_event_host(event_id, auth.uid())
    or public.is_event_team_member(event_id, auth.uid())
  );

drop policy if exists "event_registrations_select_authorized" on public.event_registrations;
create policy "event_registrations_select_authorized"
  on public.event_registrations for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.can_view_event_registrations(event_id, auth.uid())
  );

revoke all on table public.event_teams from public, anon, authenticated;
grant select on table public.event_teams to authenticated;
grant all on table public.event_teams to service_role;

revoke all on table public.event_team_members from public, anon, authenticated;
grant select on table public.event_team_members to authenticated;
grant all on table public.event_team_members to service_role;

revoke all on table public.event_tasks from public, anon, authenticated;
grant select on table public.event_tasks to authenticated;
grant all on table public.event_tasks to service_role;

revoke all on table public.event_registrations from public, anon, authenticated;
grant select on table public.event_registrations to authenticated;
grant all on table public.event_registrations to service_role;

-- 7. RPC: Update Event Registration Settings (hosts only)
create or replace function public.update_event_registration_settings(
  p_event_id uuid,
  p_registration_enabled boolean default true,
  p_require_approval boolean default false,
  p_registration_fields jsonb default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.is_event_host(p_event_id, v_caller) then
    raise exception 'Only event organizers can update registration settings.';
  end if;

  update public.events
  set registration_enabled = coalesce(p_registration_enabled, registration_enabled),
      require_approval = coalesce(p_require_approval, require_approval),
      registration_fields = coalesce(p_registration_fields, registration_fields),
      updated_at = now()
  where id = p_event_id;
end;
$$;

revoke all on function public.update_event_registration_settings(uuid, boolean, boolean, jsonb) from public, anon;
grant execute on function public.update_event_registration_settings(uuid, boolean, boolean, jsonb) to authenticated;

-- 8. RPCs: Event Teams & Members
create or replace function public.create_event_team(
  p_event_id uuid,
  p_name text,
  p_category text default 'custom',
  p_description text default '',
  p_color text default '#3D4B59',
  p_can_view_registrations boolean default false,
  p_can_manage_registrations boolean default false,
  p_can_checkin boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_cat text := lower(btrim(coalesce(p_category, 'custom')));
  v_team_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.is_event_host(p_event_id, v_caller) then
    raise exception 'Only event organizers can create teams.';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'Team name must be between 2 and 60 characters.';
  end if;

  if v_cat not in ('registration', 'security', 'decor', 'logistics', 'media', 'hospitality', 'technical', 'custom') then
    v_cat := 'custom';
  end if;

  insert into public.event_teams (
    event_id,
    name,
    category,
    description,
    color,
    can_view_registrations,
    can_manage_registrations,
    can_checkin,
    created_by
  )
  values (
    p_event_id,
    v_name,
    v_cat,
    left(btrim(coalesce(p_description, '')), 500),
    coalesce(nullif(btrim(p_color), ''), '#3D4B59'),
    coalesce(p_can_view_registrations, false) or coalesce(p_can_manage_registrations, false) or coalesce(p_can_checkin, false),
    coalesce(p_can_manage_registrations, false),
    coalesce(p_can_checkin, false),
    v_caller
  )
  returning id into v_team_id;

  return v_team_id;
end;
$$;

revoke all on function public.create_event_team(uuid, text, text, text, text, boolean, boolean, boolean) from public, anon;
grant execute on function public.create_event_team(uuid, text, text, text, text, boolean, boolean, boolean) to authenticated;

create or replace function public.delete_event_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_event_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  select event_id into v_event_id from public.event_teams where id = p_team_id;
  if v_event_id is null then
    raise exception 'Team not found.';
  end if;

  if not public.is_event_host(v_event_id, v_caller) then
    raise exception 'Only event organizers can delete teams.';
  end if;

  delete from public.event_teams where id = p_team_id;
end;
$$;

revoke all on function public.delete_event_team(uuid) from public, anon;
grant execute on function public.delete_event_team(uuid) to authenticated;

create or replace function public.upsert_event_team_member(
  p_team_id uuid,
  p_user_id uuid,
  p_role text default 'member'
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_team record;
  v_event_title text;
  v_role text := lower(btrim(coalesce(p_role, 'member')));
  v_existed boolean;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if v_role not in ('lead', 'member') then
    raise exception 'Invalid team role.';
  end if;

  select id, event_id, name into v_team from public.event_teams where id = p_team_id;
  if v_team.id is null then
    raise exception 'Team not found.';
  end if;

  if not public.is_event_host(v_team.event_id, v_caller)
     and not public.is_event_team_lead(p_team_id, v_caller) then
    raise exception 'Only event organizers or team leads can manage team members.';
  end if;

  if public.is_blocked_between(v_caller, p_user_id) then
    raise exception 'Cannot add this user to the team.';
  end if;

  select exists(
    select 1 from public.event_team_members where team_id = p_team_id and user_id = p_user_id
  ) into v_existed;

  insert into public.event_team_members (team_id, event_id, user_id, role, added_by)
  values (p_team_id, v_team.event_id, p_user_id, v_role, v_caller)
  on conflict (team_id, user_id) do update
    set role = excluded.role;

  if not v_existed and p_user_id <> v_caller then
    select title into v_event_title from public.events where id = v_team.event_id;
    insert into public.notifications (
      user_id, actor_id, type, title, body, entity_type, entity_id, metadata
    )
    values (
      p_user_id,
      v_caller,
      'event_invite',
      'Assigned to ' || v_team.name || ' team',
      'You were added as ' || case when v_role = 'lead' then 'Team Lead' else 'Team Member' end || ' for ' || coalesce(v_event_title, 'an event') || '.',
      'event',
      v_team.event_id,
      jsonb_build_object('team_id', p_team_id, 'team_name', v_team.name, 'role', v_role)
    );
  end if;
end;
$$;

revoke all on function public.upsert_event_team_member(uuid, uuid, text) from public, anon;
grant execute on function public.upsert_event_team_member(uuid, uuid, text) to authenticated;

create or replace function public.remove_event_team_member(
  p_team_id uuid,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_event_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  select event_id into v_event_id from public.event_teams where id = p_team_id;
  if v_event_id is null then
    raise exception 'Team not found.';
  end if;

  if p_user_id <> v_caller
     and not public.is_event_host(v_event_id, v_caller)
     and not public.is_event_team_lead(p_team_id, v_caller) then
    raise exception 'Not authorized to remove this team member.';
  end if;

  delete from public.event_team_members
  where team_id = p_team_id and user_id = p_user_id;
end;
$$;

revoke all on function public.remove_event_team_member(uuid, uuid) from public, anon;
grant execute on function public.remove_event_team_member(uuid, uuid) to authenticated;

-- 9. RPCs: Team Tasks & Checklists
create or replace function public.create_event_task(
  p_team_id uuid,
  p_title text,
  p_notes text default '',
  p_assignee_id uuid default null,
  p_priority text default 'medium',
  p_due_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_event_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_priority text := lower(btrim(coalesce(p_priority, 'medium')));
  v_task_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  select event_id into v_event_id from public.event_teams where id = p_team_id;
  if v_event_id is null then
    raise exception 'Team not found.';
  end if;

  if not public.is_event_host(v_event_id, v_caller)
     and not public.is_event_team_lead(p_team_id, v_caller) then
    raise exception 'Only organizers or team leads can create tasks.';
  end if;

  if char_length(v_title) < 2 or char_length(v_title) > 160 then
    raise exception 'Task title must be between 2 and 160 characters.';
  end if;

  if v_priority not in ('low', 'medium', 'high') then
    v_priority := 'medium';
  end if;

  insert into public.event_tasks (
    event_id,
    team_id,
    title,
    notes,
    assignee_id,
    priority,
    due_at,
    created_by
  )
  values (
    v_event_id,
    p_team_id,
    v_title,
    left(btrim(coalesce(p_notes, '')), 1000),
    p_assignee_id,
    v_priority,
    p_due_at,
    v_caller
  )
  returning id into v_task_id;

  return v_task_id;
end;
$$;

revoke all on function public.create_event_task(uuid, text, text, uuid, text, timestamptz) from public, anon;
grant execute on function public.create_event_task(uuid, text, text, uuid, text, timestamptz) to authenticated;

create or replace function public.update_event_task_status(
  p_task_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_task record;
  v_status text := lower(btrim(coalesce(p_status, '')));
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if v_status not in ('todo', 'in_progress', 'done') then
    raise exception 'Invalid task status.';
  end if;

  select id, event_id, team_id into v_task from public.event_tasks where id = p_task_id;
  if v_task.id is null then
    raise exception 'Task not found.';
  end if;

  if not public.is_event_host(v_task.event_id, v_caller)
     and not exists (
       select 1 from public.event_team_members
       where team_id = v_task.team_id and user_id = v_caller
     ) then
    raise exception 'Only organizers or members of this team can update task status.';
  end if;

  update public.event_tasks
  set status = v_status,
      completed_at = case when v_status = 'done' then now() else null end,
      updated_at = now()
  where id = p_task_id;
end;
$$;

revoke all on function public.update_event_task_status(uuid, text) from public, anon;
grant execute on function public.update_event_task_status(uuid, text) to authenticated;

create or replace function public.delete_event_task(p_task_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_task record;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  select id, event_id, team_id into v_task from public.event_tasks where id = p_task_id;
  if v_task.id is null then
    raise exception 'Task not found.';
  end if;

  if not public.is_event_host(v_task.event_id, v_caller)
     and not public.is_event_team_lead(v_task.team_id, v_caller) then
    raise exception 'Only organizers or team leads can delete tasks.';
  end if;

  delete from public.event_tasks where id = p_task_id;
end;
$$;

revoke all on function public.delete_event_task(uuid) from public, anon;
grant execute on function public.delete_event_task(uuid) to authenticated;

-- 10. RPCs: Event Registration, Approval & Check-In (Manual + QR Pass Code)
create or replace function public.register_for_buzz_event(
  p_event_id uuid,
  p_form_data jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_ev record;
  v_existing record;
  v_approved_count int := 0;
  v_status text;
  v_pass_code text;
  v_reg_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.can_view_event(p_event_id, v_caller) then
    raise exception 'Event not found or access denied.';
  end if;

  select id, title, capacity, status, registration_enabled, require_approval
  into v_ev
  from public.events
  where id = p_event_id
  for update;

  if v_ev.status = 'cancelled' then
    raise exception 'This event has been cancelled.';
  end if;

  if not coalesce(v_ev.registration_enabled, true) then
    raise exception 'Registration is closed for this event.';
  end if;

  select id, status, pass_code
  into v_existing
  from public.event_registrations
  where event_id = p_event_id and user_id = v_caller;

  if v_existing.id is not null and v_existing.status in ('pending', 'approved', 'waitlist') then
    update public.event_registrations
    set form_data = coalesce(p_form_data, '{}'::jsonb),
        updated_at = now()
    where id = v_existing.id;

    return jsonb_build_object(
      'id', v_existing.id,
      'status', v_existing.status,
      'pass_code', v_existing.pass_code
    );
  end if;

  if coalesce(v_ev.require_approval, false) then
    v_status := 'pending';
  else
    v_status := 'approved';
    if v_ev.capacity is not null then
      select count(*)
      into v_approved_count
      from public.event_registrations
      where event_id = p_event_id and status = 'approved';

      if v_approved_count >= v_ev.capacity then
        v_status := 'waitlist';
      end if;
    end if;
  end if;

  v_pass_code := coalesce(v_existing.pass_code, public.generate_event_pass_code(p_event_id));

  insert into public.event_registrations (
    event_id, user_id, status, pass_code, form_data, checked_in, checked_in_at, checked_in_by, registered_at, updated_at
  )
  values (
    p_event_id, v_caller, v_status, v_pass_code, coalesce(p_form_data, '{}'::jsonb), false, null, null, now(), now()
  )
  on conflict (event_id, user_id) do update
    set status = excluded.status,
        form_data = excluded.form_data,
        checked_in = false,
        checked_in_at = null,
        checked_in_by = null,
        updated_at = now()
  returning id into v_reg_id;

  -- Keep RSVP status in sync
  insert into public.event_rsvps (event_id, user_id, status, remind_enabled, responded_at)
  values (
    p_event_id,
    v_caller,
    case when v_status = 'approved' then 'going' when v_status = 'waitlist' then 'waitlist' else 'interested' end,
    true,
    now()
  )
  on conflict (event_id, user_id) do update
    set status = excluded.status,
        responded_at = now();

  return jsonb_build_object(
    'id', v_reg_id,
    'status', v_status,
    'pass_code', v_pass_code
  );
end;
$$;

revoke all on function public.register_for_buzz_event(uuid, jsonb) from public, anon;
grant execute on function public.register_for_buzz_event(uuid, jsonb) to authenticated;

create or replace function public.cancel_event_registration(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_prev_status text;
  v_title text;
  v_promoted record;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  select title into v_title from public.events where id = p_event_id for update;

  select status into v_prev_status
  from public.event_registrations
  where event_id = p_event_id and user_id = v_caller;

  if v_prev_status is null then
    return;
  end if;

  update public.event_registrations
  set status = 'cancelled',
      checked_in = false,
      checked_in_at = null,
      checked_in_by = null,
      updated_at = now()
  where event_id = p_event_id and user_id = v_caller;

  update public.event_rsvps
  set status = 'not_going', responded_at = now()
  where event_id = p_event_id and user_id = v_caller;

  if v_prev_status = 'approved' then
    select id, user_id into v_promoted
    from public.event_registrations
    where event_id = p_event_id and status = 'waitlist'
    order by registered_at asc
    limit 1;

    if v_promoted.id is not null then
      update public.event_registrations
      set status = 'approved', updated_at = now()
      where id = v_promoted.id;

      insert into public.event_rsvps (event_id, user_id, status, remind_enabled, responded_at)
      values (p_event_id, v_promoted.user_id, 'going', true, now())
      on conflict (event_id, user_id) do update
        set status = 'going', responded_at = now();

      insert into public.notifications (
        user_id, actor_id, type, title, body, entity_type, entity_id, metadata
      )
      values (
        v_promoted.user_id,
        null,
        'event_invite',
        'Registration confirmed for ' || coalesce(v_title, 'event'),
        'A spot opened up and your registration has been approved!',
        'event',
        p_event_id,
        jsonb_build_object('promoted', true)
      );
    end if;
  end if;
end;
$$;

revoke all on function public.cancel_event_registration(uuid) from public, anon;
grant execute on function public.cancel_event_registration(uuid) to authenticated;

create or replace function public.review_event_registration(
  p_registration_id uuid,
  p_decision text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_reg record;
  v_title text;
  v_decision text := lower(btrim(coalesce(p_decision, '')));
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if v_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected.';
  end if;

  select id, event_id, user_id, status into v_reg
  from public.event_registrations
  where id = p_registration_id;

  if v_reg.id is null then
    raise exception 'Registration not found.';
  end if;

  if not public.can_manage_event_registrations(v_reg.event_id, v_caller) then
    raise exception 'You do not have permission to approve or reject registrations.';
  end if;

  select title into v_title from public.events where id = v_reg.event_id;

  update public.event_registrations
  set status = v_decision,
      reviewed_by = v_caller,
      reviewed_at = now(),
      checked_in = case when v_decision = 'rejected' then false else checked_in end,
      updated_at = now()
  where id = p_registration_id;

  insert into public.event_rsvps (event_id, user_id, status, remind_enabled, responded_at)
  values (
    v_reg.event_id,
    v_reg.user_id,
    case when v_decision = 'approved' then 'going' else 'not_going' end,
    true,
    now()
  )
  on conflict (event_id, user_id) do update
    set status = excluded.status,
        responded_at = now();

  if v_reg.user_id <> v_caller then
    insert into public.notifications (
      user_id, actor_id, type, title, body, entity_type, entity_id, metadata
    )
    values (
      v_reg.user_id,
      v_caller,
      'event_invite',
      case when v_decision = 'approved'
        then 'Registration approved: ' || coalesce(v_title, 'Event')
        else 'Registration declined: ' || coalesce(v_title, 'Event')
      end,
      case when v_decision = 'approved'
        then 'Your QR entry pass is ready inside the event page.'
        else 'Your registration request was not approved.'
      end,
      'event',
      v_reg.event_id,
      jsonb_build_object('decision', v_decision)
    );
  end if;
end;
$$;

revoke all on function public.review_event_registration(uuid, text) from public, anon;
grant execute on function public.review_event_registration(uuid, text) to authenticated;

create or replace function public.checkin_event_attendee(
  p_registration_id uuid,
  p_checked_in boolean default true
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_reg record;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  select id, event_id, status into v_reg
  from public.event_registrations
  where id = p_registration_id;

  if v_reg.id is null then
    raise exception 'Registration not found.';
  end if;

  if not public.can_checkin_event(v_reg.event_id, v_caller) then
    raise exception 'Only organizers and authorized check-in teams can mark attendance.';
  end if;

  if p_checked_in and v_reg.status <> 'approved' then
    raise exception 'Only approved registrants can be checked in (current status: %).', v_reg.status;
  end if;

  update public.event_registrations
  set checked_in = coalesce(p_checked_in, true),
      checked_in_at = case when coalesce(p_checked_in, true) then now() else null end,
      checked_in_by = case when coalesce(p_checked_in, true) then v_caller else null end,
      updated_at = now()
  where id = p_registration_id;
end;
$$;

revoke all on function public.checkin_event_attendee(uuid, boolean) from public, anon;
grant execute on function public.checkin_event_attendee(uuid, boolean) to authenticated;

create or replace function public.checkin_event_by_pass_code(
  p_event_id uuid,
  p_pass_code text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_pass_code, '')));
  v_reg record;
  v_name text;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.can_checkin_event(p_event_id, v_caller) then
    raise exception 'Only organizers and authorized check-in teams can scan passes.';
  end if;

  if v_code = '' then
    return jsonb_build_object('ok', false, 'message', 'Pass code is required.');
  end if;

  select id, user_id, status, pass_code, checked_in, checked_in_at
  into v_reg
  from public.event_registrations
  where event_id = p_event_id
    and upper(pass_code) = v_code;

  if v_reg.id is null then
    return jsonb_build_object('ok', false, 'message', 'No registration found for pass code ' || v_code || '.');
  end if;

  select coalesce(nullif(btrim(full_name), ''), '@' || username, 'Member')
  into v_name
  from public.profiles
  where id = v_reg.user_id;

  if v_reg.status <> 'approved' then
    return jsonb_build_object(
      'ok', false,
      'registration_id', v_reg.id,
      'attendee_name', v_name,
      'status', v_reg.status,
      'pass_code', v_reg.pass_code,
      'message', v_name || ' is not approved yet (status: ' || v_reg.status || ').'
    );
  end if;

  if v_reg.checked_in then
    return jsonb_build_object(
      'ok', true,
      'already_checked_in', true,
      'registration_id', v_reg.id,
      'attendee_name', v_name,
      'status', v_reg.status,
      'pass_code', v_reg.pass_code,
      'checked_in_at', v_reg.checked_in_at,
      'message', v_name || ' is already checked in.'
    );
  end if;

  update public.event_registrations
  set checked_in = true,
      checked_in_at = now(),
      checked_in_by = v_caller,
      updated_at = now()
  where id = v_reg.id;

  return jsonb_build_object(
    'ok', true,
    'already_checked_in', false,
    'registration_id', v_reg.id,
    'attendee_name', v_name,
    'status', v_reg.status,
    'pass_code', v_reg.pass_code,
    'checked_in_at', now(),
    'message', 'Checked in ' || v_name || ' (' || v_reg.pass_code || ')!'
  );
end;
$$;

revoke all on function public.checkin_event_by_pass_code(uuid, text) from public, anon;
grant execute on function public.checkin_event_by_pass_code(uuid, text) to authenticated;

-- 11. Realtime
do $$
begin
  alter publication supabase_realtime add table public.event_teams;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.event_team_members;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.event_tasks;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.event_registrations;
exception when duplicate_object then null;
end $$;

commit;
