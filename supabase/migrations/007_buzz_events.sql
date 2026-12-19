-- =============================================================================
-- Migration 007: Buzz Events (Public, Private & Community Events)
-- =============================================================================
-- Creates:
--   1. public.events, public.event_hosts, public.event_rsvps, public.event_comments
--   2. Strict RLS enforcing visibility (public / private / community) & user blocks
--   3. Atomic capacity + automatic waitlist promotion RPCs
--   4. In-app event_invite notifications for invited attendees & promoted waitlist users
-- =============================================================================

begin;

-- 1. Core tables
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles(id) on delete cascade,
  community_id uuid references public.communities(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  title text not null check (char_length(btrim(title)) between 2 and 140),
  description text not null default '',
  cover_url text,
  cover_color text not null default '#3D4B59',
  visibility text not null default 'public' check (visibility in ('public', 'private', 'community')),
  event_mode text not null default 'online' check (event_mode in ('online', 'in_person')),
  location text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  recurrence text not null default 'none' check (recurrence in ('none', 'daily', 'weekly', 'monthly')),
  capacity int check (capacity is null or capacity between 2 and 10000),
  room_enabled boolean not null default true,
  room_id uuid,
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'ended', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_valid_time_range check (ends_at > starts_at)
);

create index if not exists idx_events_starts_at on public.events (starts_at asc);
create index if not exists idx_events_community on public.events (community_id, starts_at asc) where community_id is not null;
create index if not exists idx_events_creator on public.events (creator_id, starts_at desc);

create table if not exists public.event_hosts (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'co_host' check (role in ('host', 'co_host')),
  added_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists idx_event_hosts_user on public.event_hosts (user_id);

create table if not exists public.event_rsvps (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('going', 'interested', 'not_going', 'waitlist', 'invited')),
  remind_enabled boolean not null default true,
  responded_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists idx_event_rsvps_user on public.event_rsvps (user_id, status);
create index if not exists idx_event_rsvps_event_status on public.event_rsvps (event_id, status, responded_at asc);

create table if not exists public.event_comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 2000),
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_event_comments_event on public.event_comments (event_id, created_at asc);

-- 2. Authorization helper functions
create or replace function public.is_event_host(p_event_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.event_hosts eh
    where eh.event_id = p_event_id
      and eh.user_id = p_user_id
  );
$$;

revoke all on function public.is_event_host(uuid, uuid) from public, anon;
grant execute on function public.is_event_host(uuid, uuid) to authenticated;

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

  if v_ev.creator_id = p_user_id or public.is_event_host(p_event_id, p_user_id) then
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

  -- private: invited or existing attendee
  return exists (
    select 1
    from public.event_rsvps er
    where er.event_id = p_event_id
      and er.user_id = p_user_id
  );
end;
$$;

revoke all on function public.can_view_event(uuid, uuid) from public, anon;
grant execute on function public.can_view_event(uuid, uuid) to authenticated;

-- 3. Enable RLS & Least-Privilege Grants
alter table public.events enable row level security;
alter table public.event_hosts enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.event_comments enable row level security;

drop policy if exists "events_select_authorized" on public.events;
create policy "events_select_authorized"
  on public.events for select
  to authenticated
  using (public.can_view_event(id, auth.uid()));

drop policy if exists "event_hosts_select_authorized" on public.event_hosts;
create policy "event_hosts_select_authorized"
  on public.event_hosts for select
  to authenticated
  using (public.can_view_event(event_id, auth.uid()));

drop policy if exists "event_rsvps_select_authorized" on public.event_rsvps;
create policy "event_rsvps_select_authorized"
  on public.event_rsvps for select
  to authenticated
  using (public.can_view_event(event_id, auth.uid()));

drop policy if exists "event_comments_select_authorized" on public.event_comments;
create policy "event_comments_select_authorized"
  on public.event_comments for select
  to authenticated
  using (
    deleted_at is null
    and public.can_view_event(event_id, auth.uid())
    and not public.is_blocked_between(user_id, auth.uid())
  );

revoke all on table public.events from public, anon, authenticated;
grant select on table public.events to authenticated;
grant all on table public.events to service_role;

revoke all on table public.event_hosts from public, anon, authenticated;
grant select on table public.event_hosts to authenticated;
grant all on table public.event_hosts to service_role;

revoke all on table public.event_rsvps from public, anon, authenticated;
grant select on table public.event_rsvps to authenticated;
grant all on table public.event_rsvps to service_role;

revoke all on table public.event_comments from public, anon, authenticated;
grant select on table public.event_comments to authenticated;
grant all on table public.event_comments to service_role;

-- 4. RPC: Create Event
create or replace function public.create_buzz_event(
  p_title text,
  p_description text default '',
  p_visibility text default 'public',
  p_event_mode text default 'online',
  p_location text default '',
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null,
  p_recurrence text default 'none',
  p_capacity int default null,
  p_community_id uuid default null,
  p_cover_url text default null,
  p_cover_color text default '#3D4B59',
  p_room_enabled boolean default true,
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
  v_desc text := btrim(coalesce(p_description, ''));
  v_vis text := lower(btrim(coalesce(p_visibility, 'public')));
  v_mode text := lower(btrim(coalesce(p_event_mode, 'online')));
  v_rec text := lower(btrim(coalesce(p_recurrence, 'none')));
  v_event_id uuid;
  v_creator_name text;
  v_invitee uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if char_length(v_title) < 2 or char_length(v_title) > 140 then
    raise exception 'Event title must be between 2 and 140 characters.';
  end if;

  if v_vis not in ('public', 'private', 'community') then
    raise exception 'Invalid event visibility.';
  end if;

  if v_mode not in ('online', 'in_person') then
    raise exception 'Invalid event mode.';
  end if;

  if v_rec not in ('none', 'daily', 'weekly', 'monthly') then
    raise exception 'Invalid recurrence value.';
  end if;

  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Event end time must be after start time.';
  end if;

  if p_capacity is not null and (p_capacity < 2 or p_capacity > 10000) then
    raise exception 'Capacity must be between 2 and 10,000.';
  end if;

  if v_vis = 'community' then
    if p_community_id is null or not public.is_community_member(p_community_id, v_caller) then
      raise exception 'You must belong to the selected community to host a community event.';
    end if;
  elsif p_community_id is not null and not public.is_community_member(p_community_id, v_caller) then
    raise exception 'You must belong to the selected community.';
  end if;

  insert into public.events (
    creator_id,
    community_id,
    title,
    description,
    cover_url,
    cover_color,
    visibility,
    event_mode,
    location,
    starts_at,
    ends_at,
    recurrence,
    capacity,
    room_enabled
  )
  values (
    v_caller,
    p_community_id,
    v_title,
    left(v_desc, 4000),
    nullif(btrim(coalesce(p_cover_url, '')), ''),
    coalesce(nullif(btrim(p_cover_color), ''), '#3D4B59'),
    v_vis,
    v_mode,
    left(btrim(coalesce(p_location, '')), 200),
    p_starts_at,
    p_ends_at,
    v_rec,
    p_capacity,
    coalesce(p_room_enabled, true) and v_mode = 'online'
  )
  returning id into v_event_id;

  insert into public.event_hosts (event_id, user_id, role)
  values (v_event_id, v_caller, 'host')
  on conflict do nothing;

  insert into public.event_rsvps (event_id, user_id, status, remind_enabled)
  values (v_event_id, v_caller, 'going', true)
  on conflict do nothing;

  select coalesce(nullif(btrim(full_name), ''), '@' || username, 'Someone')
  into v_creator_name
  from public.profiles
  where id = v_caller;

  if p_invite_user_ids is not null then
    foreach v_invitee in array p_invite_user_ids loop
      if v_invitee is null or v_invitee = v_caller then
        continue;
      end if;
      if public.is_blocked_between(v_caller, v_invitee) then
        continue;
      end if;
      insert into public.event_rsvps (event_id, user_id, status, remind_enabled)
      values (v_event_id, v_invitee, 'invited', true)
      on conflict (event_id, user_id) do nothing;

      insert into public.notifications (
        user_id, actor_id, type, title, body, entity_type, entity_id, metadata
      )
      values (
        v_invitee,
        v_caller,
        'event_invite',
        v_creator_name || ' invited you to ' || v_title,
        'Tap to view details and RSVP.',
        'event',
        v_event_id,
        jsonb_build_object('starts_at', p_starts_at)
      );
    end loop;
  end if;

  return v_event_id;
end;
$$;

revoke all on function public.create_buzz_event(text, text, text, text, text, timestamptz, timestamptz, text, int, uuid, text, text, boolean, uuid[]) from public, anon;
grant execute on function public.create_buzz_event(text, text, text, text, text, timestamptz, timestamptz, text, int, uuid, text, text, boolean, uuid[]) to authenticated;

-- 5. RPC: RSVP with atomic capacity check & automatic waitlist promotion
create or replace function public.rsvp_buzz_event(
  p_event_id uuid,
  p_status text,
  p_remind_enabled boolean default true
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_ev record;
  v_requested text := lower(btrim(coalesce(p_status, '')));
  v_prev_status text;
  v_going_count int := 0;
  v_final_status text;
  v_promoted_user uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if v_requested not in ('going', 'interested', 'not_going') then
    raise exception 'Invalid RSVP status.';
  end if;

  if not public.can_view_event(p_event_id, v_caller) then
    raise exception 'Event not found or access denied.';
  end if;

  -- Lock event row to prevent capacity race conditions
  select id, title, capacity, status
  into v_ev
  from public.events
  where id = p_event_id
  for update;

  if v_ev.status = 'cancelled' then
    raise exception 'This event has been cancelled.';
  end if;

  select status
  into v_prev_status
  from public.event_rsvps
  where event_id = p_event_id and user_id = v_caller;

  v_final_status := v_requested;

  if v_requested = 'going' and coalesce(v_prev_status, '') <> 'going' and v_ev.capacity is not null then
    select count(*)
    into v_going_count
    from public.event_rsvps
    where event_id = p_event_id and status = 'going';

    if v_going_count >= v_ev.capacity then
      v_final_status := 'waitlist';
    end if;
  end if;

  insert into public.event_rsvps (event_id, user_id, status, remind_enabled, responded_at)
  values (p_event_id, v_caller, v_final_status, coalesce(p_remind_enabled, true), now())
  on conflict (event_id, user_id) do update
    set status = excluded.status,
        remind_enabled = excluded.remind_enabled,
        responded_at = now();

  -- If someone who was 'going' stepped down, promote the earliest waitlisted attendee
  if v_prev_status = 'going' and v_final_status <> 'going' then
    select user_id
    into v_promoted_user
    from public.event_rsvps
    where event_id = p_event_id and status = 'waitlist'
    order by responded_at asc
    limit 1;

    if v_promoted_user is not null then
      update public.event_rsvps
      set status = 'going', responded_at = now()
      where event_id = p_event_id and user_id = v_promoted_user;

      insert into public.notifications (
        user_id, actor_id, type, title, body, entity_type, entity_id, metadata
      )
      values (
        v_promoted_user,
        null,
        'event_invite',
        'A spot opened up for ' || v_ev.title,
        'You have been moved from the waitlist to Going!',
        'event',
        p_event_id,
        jsonb_build_object('promoted', true)
      );
    end if;
  end if;

  return v_final_status;
end;
$$;

revoke all on function public.rsvp_buzz_event(uuid, text, boolean) from public, anon;
grant execute on function public.rsvp_buzz_event(uuid, text, boolean) to authenticated;

-- 6. RPC: Invite users to an event (hosts/co-hosts only)
create or replace function public.invite_to_buzz_event(
  p_event_id uuid,
  p_user_ids uuid[]
)
returns int
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_title text;
  v_starts_at timestamptz;
  v_inviter_name text;
  v_uid uuid;
  v_added int := 0;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.is_event_host(p_event_id, v_caller) then
    raise exception 'Only event hosts can send invitations.';
  end if;

  select title, starts_at into v_title, v_starts_at from public.events where id = p_event_id;
  if v_title is null then
    raise exception 'Event not found.';
  end if;

  select coalesce(nullif(btrim(full_name), ''), '@' || username, 'Someone')
  into v_inviter_name
  from public.profiles where id = v_caller;

  foreach v_uid in array coalesce(p_user_ids, '{}') loop
    if v_uid is null or v_uid = v_caller or public.is_blocked_between(v_caller, v_uid) then
      continue;
    end if;

    insert into public.event_rsvps (event_id, user_id, status, remind_enabled)
    values (p_event_id, v_uid, 'invited', true)
    on conflict (event_id, user_id) do nothing;

    if found then
      v_added := v_added + 1;
      insert into public.notifications (
        user_id, actor_id, type, title, body, entity_type, entity_id, metadata
      )
      values (
        v_uid,
        v_caller,
        'event_invite',
        v_inviter_name || ' invited you to ' || v_title,
        'Open Hub → Events to view details and RSVP.',
        'event',
        p_event_id,
        jsonb_build_object('starts_at', v_starts_at)
      );
    end if;
  end loop;

  return v_added;
end;
$$;

revoke all on function public.invite_to_buzz_event(uuid, uuid[]) from public, anon;
grant execute on function public.invite_to_buzz_event(uuid, uuid[]) to authenticated;

-- 7. RPC: Manage co-hosts (primary creator only)
create or replace function public.manage_event_host(
  p_event_id uuid,
  p_target_user_id uuid,
  p_make_cohost boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_creator uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  select creator_id into v_creator from public.events where id = p_event_id;
  if v_creator is null then
    raise exception 'Event not found.';
  end if;

  if v_creator <> v_caller then
    raise exception 'Only the primary event host can manage co-hosts.';
  end if;

  if p_target_user_id = v_creator then
    raise exception 'Cannot change primary host role.';
  end if;

  if p_make_cohost then
    insert into public.event_hosts (event_id, user_id, role)
    values (p_event_id, p_target_user_id, 'co_host')
    on conflict (event_id, user_id) do nothing;
  else
    delete from public.event_hosts
    where event_id = p_event_id and user_id = p_target_user_id and role = 'co_host';
  end if;
end;
$$;

revoke all on function public.manage_event_host(uuid, uuid, boolean) from public, anon;
grant execute on function public.manage_event_host(uuid, uuid, boolean) to authenticated;

-- 8. RPC: Event Comments
create or replace function public.post_event_comment(
  p_event_id uuid,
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
  v_comment_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.can_view_event(p_event_id, v_caller) then
    raise exception 'Event not found or access denied.';
  end if;

  if char_length(v_text) < 1 or char_length(v_text) > 2000 then
    raise exception 'Comment must be between 1 and 2000 characters.';
  end if;

  insert into public.event_comments (event_id, user_id, content)
  values (p_event_id, v_caller, v_text)
  returning id into v_comment_id;

  return v_comment_id;
end;
$$;

revoke all on function public.post_event_comment(uuid, text) from public, anon;
grant execute on function public.post_event_comment(uuid, text) to authenticated;

create or replace function public.delete_event_comment(p_comment_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_row record;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  select id, event_id, user_id into v_row from public.event_comments where id = p_comment_id;
  if v_row.id is null then
    raise exception 'Comment not found.';
  end if;

  if v_row.user_id <> v_caller
     and not public.is_event_host(v_row.event_id, v_caller)
     and not public.is_platform_moderator(v_caller) then
    raise exception 'Not authorized to delete this comment.';
  end if;

  update public.event_comments set deleted_at = now() where id = p_comment_id;
end;
$$;

revoke all on function public.delete_event_comment(uuid) from public, anon;
grant execute on function public.delete_event_comment(uuid) to authenticated;

-- 9. RPC: Cancel Event (host/co-host)
create or replace function public.cancel_buzz_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_title text;
  v_attendee record;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.is_event_host(p_event_id, v_caller) then
    raise exception 'Only event hosts can cancel this event.';
  end if;

  select title into v_title from public.events where id = p_event_id;
  if v_title is null then
    raise exception 'Event not found.';
  end if;

  update public.events
  set status = 'cancelled', updated_at = now()
  where id = p_event_id;

  for v_attendee in
    select user_id
    from public.event_rsvps
    where event_id = p_event_id
      and status in ('going', 'interested', 'waitlist')
      and user_id <> v_caller
  loop
    insert into public.notifications (
      user_id, actor_id, type, title, body, entity_type, entity_id, metadata
    )
    values (
      v_attendee.user_id,
      v_caller,
      'event_invite',
      'Event cancelled: ' || v_title,
      'The host cancelled this event.',
      'event',
      p_event_id,
      jsonb_build_object('cancelled', true)
    );
  end loop;
end;
$$;

revoke all on function public.cancel_buzz_event(uuid) from public, anon;
grant execute on function public.cancel_buzz_event(uuid) to authenticated;

-- 10. Realtime for events, RSVPs & comments
do $$
begin
  alter publication supabase_realtime add table public.events;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.event_rsvps;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.event_comments;
exception when duplicate_object then null;
end $$;

commit;
