-- =============================================================================
-- Migration 008: Buzz Rooms (LiveKit-Backed Voice/Video Stages & Room Chat)
-- =============================================================================
-- Creates:
--   1. public.rooms, public.room_participants, public.room_messages
--   2. Links public.events.room_id -> public.rooms(id)
--   3. Strict RLS enforcing visibility (public / private / community), blocks, & kicks
--   4. Hardened SECURITY DEFINER RPCs for creating, joining, leaving, raising hand,
--      moderating participants (speaker/listener/mod/mute/kick), room chat & ending
--   5. Realtime publication for live stage & chat updates
-- =============================================================================

begin;

-- 1. Core tables
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  community_id uuid references public.communities(id) on delete cascade,
  event_id uuid references public.events(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 2 and 140),
  topic text not null default '',
  room_type text not null default 'voice' check (room_type in ('voice', 'video')),
  visibility text not null default 'public' check (visibility in ('public', 'private', 'community')),
  status text not null default 'live' check (status in ('scheduled', 'live', 'ended')),
  scheduled_for timestamptz,
  recurrence text not null default 'none' check (recurrence in ('none', 'daily', 'weekly', 'monthly')),
  max_participants int not null default 50 check (max_participants between 2 and 500),
  livekit_room_name text not null unique,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_rooms_status_created on public.rooms (status, created_at desc);
create index if not exists idx_rooms_community on public.rooms (community_id, status) where community_id is not null;
create index if not exists idx_rooms_event on public.rooms (event_id) where event_id is not null;

-- Add FK from events.room_id -> rooms(id) if not already present
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'events_room_id_fkey'
  ) then
    alter table public.events
      add constraint events_room_id_fkey
      foreign key (room_id) references public.rooms(id) on delete set null;
  end if;
end $$;

create table if not exists public.room_participants (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'listener' check (role in ('host', 'moderator', 'speaker', 'listener')),
  is_muted boolean not null default true,
  hand_raised boolean not null default false,
  hand_raised_at timestamptz,
  is_kicked boolean not null default false,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (room_id, user_id)
);

create index if not exists idx_room_participants_active
  on public.room_participants (room_id, role)
  where left_at is null and is_kicked = false;

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 1000),
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_room_messages_room_created
  on public.room_messages (room_id, created_at asc);

-- 2. Authorization helpers
create or replace function public.is_room_moderator(p_room_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.rooms r
    where r.id = p_room_id and r.host_id = p_user_id
  ) or exists (
    select 1 from public.room_participants rp
    where rp.room_id = p_room_id
      and rp.user_id = p_user_id
      and rp.role in ('host', 'moderator')
      and rp.is_kicked = false
  );
$$;

revoke all on function public.is_room_moderator(uuid, uuid) from public, anon;
grant execute on function public.is_room_moderator(uuid, uuid) to authenticated;

create or replace function public.can_access_room(p_room_id uuid, p_user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_room record;
begin
  if p_user_id is null then
    return false;
  end if;

  select id, host_id, community_id, event_id, visibility
  into v_room
  from public.rooms
  where id = p_room_id;

  if v_room.id is null then
    return false;
  end if;

  if v_room.host_id = p_user_id then
    return true;
  end if;

  if public.is_blocked_between(v_room.host_id, p_user_id) then
    return false;
  end if;

  -- Kicked users cannot re-enter or read messages
  if exists (
    select 1 from public.room_participants rp
    where rp.room_id = p_room_id
      and rp.user_id = p_user_id
      and rp.is_kicked = true
  ) then
    return false;
  end if;

  if v_room.visibility = 'public' then
    return true;
  end if;

  if v_room.visibility = 'community' then
    return v_room.community_id is not null
      and public.is_community_member(v_room.community_id, p_user_id);
  end if;

  -- Private room: invited/participant OR invited to linked event
  if exists (
    select 1 from public.room_participants rp
    where rp.room_id = p_room_id and rp.user_id = p_user_id
  ) then
    return true;
  end if;

  if v_room.event_id is not null and public.can_view_event(v_room.event_id, p_user_id) then
    return true;
  end if;

  return false;
end;
$$;

revoke all on function public.can_access_room(uuid, uuid) from public, anon;
grant execute on function public.can_access_room(uuid, uuid) to authenticated;

-- 3. Enable RLS & Least-Privilege Grants
alter table public.rooms enable row level security;
alter table public.room_participants enable row level security;
alter table public.room_messages enable row level security;

drop policy if exists "rooms_select_authorized" on public.rooms;
create policy "rooms_select_authorized"
  on public.rooms for select
  to authenticated
  using (public.can_access_room(id, auth.uid()));

drop policy if exists "room_participants_select_authorized" on public.room_participants;
create policy "room_participants_select_authorized"
  on public.room_participants for select
  to authenticated
  using (public.can_access_room(room_id, auth.uid()));

drop policy if exists "room_messages_select_authorized" on public.room_messages;
create policy "room_messages_select_authorized"
  on public.room_messages for select
  to authenticated
  using (
    deleted_at is null
    and public.can_access_room(room_id, auth.uid())
    and not public.is_blocked_between(sender_id, auth.uid())
  );

revoke all on table public.rooms from public, anon, authenticated;
grant select on table public.rooms to authenticated;
grant all on table public.rooms to service_role;

revoke all on table public.room_participants from public, anon, authenticated;
grant select on table public.room_participants to authenticated;
grant all on table public.room_participants to service_role;

revoke all on table public.room_messages from public, anon, authenticated;
grant select on table public.room_messages to authenticated;
grant all on table public.room_messages to service_role;

-- 4. RPC: Create Room (Live now or Scheduled)
create or replace function public.create_buzz_room(
  p_title text,
  p_topic text default '',
  p_room_type text default 'voice',
  p_visibility text default 'public',
  p_scheduled_for timestamptz default null,
  p_recurrence text default 'none',
  p_max_participants int default 50,
  p_community_id uuid default null,
  p_event_id uuid default null,
  p_invite_user_ids uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_type text := lower(btrim(coalesce(p_room_type, 'voice')));
  v_vis text := lower(btrim(coalesce(p_visibility, 'public')));
  v_rec text := lower(btrim(coalesce(p_recurrence, 'none')));
  v_status text;
  v_room_id uuid;
  v_lk_name text;
  v_host_name text;
  v_uid uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if char_length(v_title) < 2 or char_length(v_title) > 140 then
    raise exception 'Room title must be between 2 and 140 characters.';
  end if;

  if v_type not in ('voice', 'video') then
    raise exception 'Invalid room type.';
  end if;

  if v_vis not in ('public', 'private', 'community') then
    raise exception 'Invalid room visibility.';
  end if;

  if v_rec not in ('none', 'daily', 'weekly', 'monthly') then
    raise exception 'Invalid recurrence.';
  end if;

  if p_max_participants is null or p_max_participants < 2 or p_max_participants > 500 then
    raise exception 'Max participants must be between 2 and 500.';
  end if;

  if v_vis = 'community' then
    if p_community_id is null or not public.is_community_member(p_community_id, v_caller) then
      raise exception 'Community membership required for a community room.';
    end if;
  elsif p_community_id is not null and not public.is_community_member(p_community_id, v_caller) then
    raise exception 'You must belong to the selected community.';
  end if;

  if p_event_id is not null and not public.is_event_host(p_event_id, v_caller) then
    raise exception 'Only event hosts can launch a room for this event.';
  end if;

  v_status := case when p_scheduled_for is not null and p_scheduled_for > now() + interval '5 minutes' then 'scheduled' else 'live' end;
  v_lk_name := 'buzzroom_' || replace(gen_random_uuid()::text, '-', '');

  insert into public.rooms (
    host_id,
    community_id,
    event_id,
    title,
    topic,
    room_type,
    visibility,
    status,
    scheduled_for,
    recurrence,
    max_participants,
    livekit_room_name,
    started_at
  )
  values (
    v_caller,
    p_community_id,
    p_event_id,
    v_title,
    left(btrim(coalesce(p_topic, '')), 240),
    v_type,
    v_vis,
    v_status,
    p_scheduled_for,
    v_rec,
    p_max_participants,
    v_lk_name,
    case when v_status = 'live' then now() else null end
  )
  returning id into v_room_id;

  -- Add creator as host
  insert into public.room_participants (room_id, user_id, role, is_muted, left_at)
  values (
    v_room_id,
    v_caller,
    'host',
    false,
    case when v_status = 'live' then null else now() end
  );

  -- Link back to event if launched from an event
  if p_event_id is not null then
    update public.events
    set room_id = v_room_id,
        status = case when v_status = 'live' then 'live' else status end,
        updated_at = now()
    where id = p_event_id;
  end if;

  select coalesce(nullif(btrim(full_name), ''), '@' || username, 'Someone')
  into v_host_name
  from public.profiles where id = v_caller;

  -- Invite private/selected users
  if p_invite_user_ids is not null then
    foreach v_uid in array p_invite_user_ids loop
      if v_uid is null or v_uid = v_caller or public.is_blocked_between(v_caller, v_uid) then
        continue;
      end if;
      insert into public.room_participants (room_id, user_id, role, is_muted, left_at)
      values (v_room_id, v_uid, 'listener', true, now())
      on conflict (room_id, user_id) do nothing;

      insert into public.notifications (
        user_id, actor_id, type, title, body, entity_type, entity_id, metadata
      )
      values (
        v_uid,
        v_caller,
        'event_invite',
        v_host_name || ' invited you to Buzz Room: ' || v_title,
        case when v_status = 'live' then 'Live now — tap to join!' else 'Scheduled room — open Calls → Rooms to view.' end,
        'room',
        v_room_id,
        jsonb_build_object('room_type', v_type, 'status', v_status)
      );
    end loop;
  end if;

  return v_room_id;
end;
$$;

revoke all on function public.create_buzz_room(text, text, text, text, timestamptz, text, int, uuid, uuid, uuid[]) from public, anon;
grant execute on function public.create_buzz_room(text, text, text, text, timestamptz, text, int, uuid, uuid, uuid[]) to authenticated;

-- 5. RPC: Join Room
create or replace function public.join_buzz_room(p_room_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_room record;
  v_existing record;
  v_active_count int := 0;
  v_role text;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.can_access_room(p_room_id, v_caller) then
    raise exception 'Room not found or access denied.';
  end if;

  select id, host_id, status, max_participants
  into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if v_room.status = 'ended' then
    raise exception 'This room has already ended.';
  end if;

  if v_room.status = 'scheduled' then
    if v_room.host_id = v_caller or public.is_room_moderator(p_room_id, v_caller) then
      update public.rooms set status = 'live', started_at = now(), updated_at = now() where id = p_room_id;
    else
      raise exception 'This room has not started yet.';
    end if;
  end if;

  select role, is_kicked, left_at
  into v_existing
  from public.room_participants
  where room_id = p_room_id and user_id = v_caller;

  if v_existing.is_kicked = true then
    raise exception 'You were removed from this room.';
  end if;

  if v_existing.role is null or v_existing.left_at is not null then
    select count(*)
    into v_active_count
    from public.room_participants
    where room_id = p_room_id and left_at is null and is_kicked = false;

    if v_active_count >= v_room.max_participants and v_room.host_id <> v_caller then
      raise exception 'This room is currently full.';
    end if;
  end if;

  v_role := coalesce(
    v_existing.role,
    case when v_room.host_id = v_caller then 'host' else 'listener' end
  );

  insert into public.room_participants (room_id, user_id, role, is_muted, hand_raised, left_at, joined_at)
  values (
    p_room_id,
    v_caller,
    v_role,
    case when v_role = 'listener' then true else false end,
    false,
    null,
    now()
  )
  on conflict (room_id, user_id) do update
    set left_at = null,
        joined_at = now(),
        hand_raised = false;

  return v_role;
end;
$$;

revoke all on function public.join_buzz_room(uuid) from public, anon;
grant execute on function public.join_buzz_room(uuid) to authenticated;

-- 6. RPC: Leave Room
create or replace function public.leave_buzz_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
begin
  if v_caller is null then
    return;
  end if;

  update public.room_participants
  set left_at = now(), hand_raised = false, hand_raised_at = null
  where room_id = p_room_id and user_id = v_caller;
end;
$$;

revoke all on function public.leave_buzz_room(uuid) from public, anon;
grant execute on function public.leave_buzz_room(uuid) to authenticated;

-- 7. RPC: Raise / Lower Hand
create or replace function public.toggle_room_hand_raise(
  p_room_id uuid,
  p_raised boolean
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

  update public.room_participants
  set hand_raised = p_raised,
      hand_raised_at = case when p_raised then now() else null end
  where room_id = p_room_id
    and user_id = v_caller
    and left_at is null
    and is_kicked = false;
end;
$$;

revoke all on function public.toggle_room_hand_raise(uuid, boolean) from public, anon;
grant execute on function public.toggle_room_hand_raise(uuid, boolean) to authenticated;

-- 8. RPC: Host / Moderator Participant Controls
create or replace function public.manage_room_participant(
  p_room_id uuid,
  p_target_user_id uuid,
  p_action text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_host_id uuid;
  v_act text := lower(btrim(coalesce(p_action, '')));
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.is_room_moderator(p_room_id, v_caller) then
    raise exception 'Only room hosts or moderators can perform this action.';
  end if;

  select host_id into v_host_id from public.rooms where id = p_room_id;
  if p_target_user_id = v_host_id then
    raise exception 'Cannot modify the room host.';
  end if;

  if v_act = 'approve_speaker' then
    update public.room_participants
    set role = 'speaker', hand_raised = false, hand_raised_at = null, is_muted = false
    where room_id = p_room_id and user_id = p_target_user_id and is_kicked = false;
  elsif v_act = 'move_to_listener' then
    update public.room_participants
    set role = 'listener', is_muted = true, hand_raised = false, hand_raised_at = null
    where room_id = p_room_id and user_id = p_target_user_id;
  elsif v_act = 'make_moderator' then
    if v_caller <> v_host_id then
      raise exception 'Only the host can assign moderators.';
    end if;
    update public.room_participants
    set role = 'moderator', hand_raised = false, hand_raised_at = null
    where room_id = p_room_id and user_id = p_target_user_id and is_kicked = false;
  elsif v_act = 'remove_moderator' then
    if v_caller <> v_host_id then
      raise exception 'Only the host can remove moderators.';
    end if;
    update public.room_participants
    set role = 'speaker'
    where room_id = p_room_id and user_id = p_target_user_id and role = 'moderator';
  elsif v_act = 'force_mute' then
    update public.room_participants
    set is_muted = true
    where room_id = p_room_id and user_id = p_target_user_id;
  elsif v_act = 'dismiss_hand' then
    update public.room_participants
    set hand_raised = false, hand_raised_at = null
    where room_id = p_room_id and user_id = p_target_user_id;
  elsif v_act = 'kick' then
    update public.room_participants
    set is_kicked = true, left_at = now(), hand_raised = false, is_muted = true
    where room_id = p_room_id and user_id = p_target_user_id;
  else
    raise exception 'Unsupported moderation action.';
  end if;
end;
$$;

revoke all on function public.manage_room_participant(uuid, uuid, text) from public, anon;
grant execute on function public.manage_room_participant(uuid, uuid, text) to authenticated;

-- 9. RPC: End Room
create or replace function public.end_buzz_room(p_room_id uuid)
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

  if not public.is_room_moderator(p_room_id, v_caller) then
    raise exception 'Only the room host or moderator can end this room.';
  end if;

  select event_id into v_event_id from public.rooms where id = p_room_id;

  update public.rooms
  set status = 'ended', ended_at = now(), updated_at = now()
  where id = p_room_id;

  update public.room_participants
  set left_at = coalesce(left_at, now()), hand_raised = false
  where room_id = p_room_id and left_at is null;

  if v_event_id is not null then
    update public.events
    set status = 'ended', updated_at = now()
    where id = v_event_id and status = 'live';
  end if;
end;
$$;

revoke all on function public.end_buzz_room(uuid) from public, anon;
grant execute on function public.end_buzz_room(uuid) to authenticated;

-- 10. RPC: Post Room Chat Message
create or replace function public.post_room_message(
  p_room_id uuid,
  p_content text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_text text := btrim(coalesce(p_content, ''));
  v_msg_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.can_access_room(p_room_id, v_caller) then
    raise exception 'Room not found or access denied.';
  end if;

  if char_length(v_text) < 1 or char_length(v_text) > 1000 then
    raise exception 'Message must be between 1 and 1000 characters.';
  end if;

  insert into public.room_messages (room_id, sender_id, content)
  values (p_room_id, v_caller, v_text)
  returning id into v_msg_id;

  return v_msg_id;
end;
$$;

revoke all on function public.post_room_message(uuid, text) from public, anon;
grant execute on function public.post_room_message(uuid, text) to authenticated;

-- 11. Realtime
do $$
begin
  alter publication supabase_realtime add table public.rooms;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.room_participants;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.room_messages;
exception when duplicate_object then null;
end $$;

commit;
