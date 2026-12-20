-- =============================================================================
-- Migration 011: Festival Sub-Events (Parent -> Child) & Stalls / Fun Zones
-- =============================================================================
-- Enables university festivals & corporate summits (e.g., COMBITS) to host:
--   1. Nested Sub-Events (Hackathon, Robo War, PUBG, Workshops, Activities)
--      with entry fee, prize pool, and squad/team registration support.
--   2. Stalls & Fun Zones Directory (Food Stalls, Merch, Gaming Zones, Booths).
-- =============================================================================

begin;

-- 1. Extend public.events for Parent -> Sub-Events & Competition Metadata
alter table public.events
  add column if not exists parent_event_id uuid references public.events(id) on delete cascade,
  add column if not exists event_category text not null default 'general'
    check (event_category in ('general', 'festival', 'competition', 'hackathon', 'gaming', 'workshop', 'stall', 'activity', 'session')),
  add column if not exists entry_fee numeric(12,2) not null default 0,
  add column if not exists prize_pool text not null default '',
  add column if not exists team_registration_enabled boolean not null default false;

create index if not exists idx_events_parent
  on public.events (parent_event_id, starts_at asc)
  where parent_event_id is not null;

-- 2. Stalls & Fun Zones Directory (Food Stalls, Merch, Activity Zones, Sponsor Booths)
create table if not exists public.event_stalls (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  category text not null default 'food'
    check (category in ('food', 'fun_activity', 'merch', 'sponsor_booth', 'gaming_zone', 'info', 'other')),
  booth_number text not null default '',
  owner_name text not null default '',
  owner_contact text not null default '',
  fee_amount numeric(12,2) not null default 0,
  status text not null default 'approved'
    check (status in ('requested', 'approved', 'paid', 'setup_done')),
  notes text not null default '',
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_event_stalls_event on public.event_stalls (event_id, created_at asc);

alter table public.event_stalls enable row level security;

drop policy if exists "event_stalls_select_authorized" on public.event_stalls;
create policy "event_stalls_select_authorized"
  on public.event_stalls for select to authenticated
  using (public.can_view_event(event_id, auth.uid()));

revoke all on table public.event_stalls from public, anon, authenticated;
grant select on table public.event_stalls to authenticated;
grant all on table public.event_stalls to service_role;

-- 3. RPC: Create Sub-Event under a Parent Festival / Main Event
create or replace function public.create_buzz_sub_event(
  p_parent_event_id uuid,
  p_title text,
  p_description text default '',
  p_event_category text default 'competition',
  p_event_mode text default 'in_person',
  p_location text default '',
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null,
  p_capacity int default null,
  p_entry_fee numeric default 0,
  p_prize_pool text default '',
  p_team_registration_enabled boolean default false,
  p_require_approval boolean default false,
  p_cover_color text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_parent record;
  v_cat text := lower(btrim(coalesce(p_event_category, 'competition')));
  v_mode text := lower(btrim(coalesce(p_event_mode, 'in_person')));
  v_title text := btrim(coalesce(p_title, ''));
  v_sub_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  select id, visibility, community_id, cover_color, starts_at, ends_at, currency, parent_event_id
  into v_parent
  from public.events
  where id = p_parent_event_id;

  if v_parent.id is null then
    raise exception 'Parent event not found.';
  end if;

  if v_parent.parent_event_id is not null then
    raise exception 'Sub-events cannot be nested more than one level deep.';
  end if;

  if not public.is_event_host(p_parent_event_id, v_caller)
     and not public.is_event_team_member(p_parent_event_id, v_caller) then
    raise exception 'Only organizers or event team members can create sub-events.';
  end if;

  if char_length(v_title) < 2 or char_length(v_title) > 140 then
    raise exception 'Sub-event title must be between 2 and 140 characters.';
  end if;

  if v_cat not in ('general', 'festival', 'competition', 'hackathon', 'gaming', 'workshop', 'stall', 'activity', 'session') then
    v_cat := 'competition';
  end if;

  if v_mode not in ('online', 'in_person') then
    v_mode := 'in_person';
  end if;

  insert into public.events (
    creator_id,
    community_id,
    parent_event_id,
    event_category,
    title,
    description,
    cover_color,
    visibility,
    event_mode,
    location,
    starts_at,
    ends_at,
    capacity,
    room_enabled,
    registration_enabled,
    require_approval,
    entry_fee,
    prize_pool,
    team_registration_enabled,
    currency
  )
  values (
    v_caller,
    v_parent.community_id,
    p_parent_event_id,
    v_cat,
    v_title,
    left(btrim(coalesce(p_description, '')), 4000),
    coalesce(nullif(btrim(coalesce(p_cover_color, '')), ''), v_parent.cover_color, '#3D4B59'),
    v_parent.visibility,
    v_mode,
    left(btrim(coalesce(p_location, '')), 200),
    coalesce(p_starts_at, v_parent.starts_at),
    coalesce(p_ends_at, v_parent.ends_at),
    p_capacity,
    v_mode = 'online',
    true,
    coalesce(p_require_approval, false),
    greatest(0, coalesce(p_entry_fee, 0)),
    left(btrim(coalesce(p_prize_pool, '')), 120),
    coalesce(p_team_registration_enabled, false),
    coalesce(v_parent.currency, 'USD')
  )
  returning id into v_sub_id;

  -- Mark parent event as a festival if still general
  update public.events
  set event_category = 'festival'
  where id = p_parent_event_id and event_category = 'general';

  -- Add creator + parent primary hosts as hosts of the sub-event
  insert into public.event_hosts (event_id, user_id, role)
  values (v_sub_id, v_caller, 'host')
  on conflict do nothing;

  insert into public.event_hosts (event_id, user_id, role)
  select v_sub_id, eh.user_id, 'co_host'
  from public.event_hosts eh
  where eh.event_id = p_parent_event_id and eh.user_id <> v_caller
  on conflict do nothing;

  insert into public.event_rsvps (event_id, user_id, status, remind_enabled)
  values (v_sub_id, v_caller, 'going', true)
  on conflict do nothing;

  return v_sub_id;
end;
$$;

revoke all on function public.create_buzz_sub_event(uuid, text, text, text, text, text, timestamptz, timestamptz, int, numeric, text, boolean, boolean, text) from public, anon;
grant execute on function public.create_buzz_sub_event(uuid, text, text, text, text, text, timestamptz, timestamptz, int, numeric, text, boolean, boolean, text) to authenticated;

-- 4. RPCs: Stalls & Fun Zones
create or replace function public.add_event_stall(
  p_event_id uuid,
  p_name text,
  p_category text default 'food',
  p_booth_number text default '',
  p_owner_name text default '',
  p_owner_contact text default '',
  p_fee_amount numeric default 0,
  p_status text default 'approved',
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_cat text := lower(btrim(coalesce(p_category, 'food')));
  v_status text := lower(btrim(coalesce(p_status, 'approved')));
  v_id uuid;
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.is_event_host(p_event_id, v_caller)
     and not public.is_event_team_member(p_event_id, v_caller) then
    raise exception 'Only organizers or event team members can add stalls.';
  end if;
  if v_cat not in ('food', 'fun_activity', 'merch', 'sponsor_booth', 'gaming_zone', 'info', 'other') then
    v_cat := 'other';
  end if;
  if v_status not in ('requested', 'approved', 'paid', 'setup_done') then
    v_status := 'approved';
  end if;

  insert into public.event_stalls (
    event_id, name, category, booth_number, owner_name, owner_contact, fee_amount, status, notes, created_by
  )
  values (
    p_event_id,
    btrim(p_name),
    v_cat,
    left(btrim(coalesce(p_booth_number, '')), 30),
    left(btrim(coalesce(p_owner_name, '')), 120),
    left(btrim(coalesce(p_owner_contact, '')), 160),
    greatest(0, coalesce(p_fee_amount, 0)),
    v_status,
    left(btrim(coalesce(p_notes, '')), 400),
    v_caller
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.add_event_stall(uuid, text, text, text, text, text, numeric, text, text) from public, anon;
grant execute on function public.add_event_stall(uuid, text, text, text, text, text, numeric, text, text) to authenticated;

create or replace function public.update_event_stall_status(p_stall_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_event_id uuid;
  v_status text := lower(btrim(coalesce(p_status, 'approved')));
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if v_status not in ('requested', 'approved', 'paid', 'setup_done') then
    raise exception 'Invalid stall status.';
  end if;
  select event_id into v_event_id from public.event_stalls where id = p_stall_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller)
     and not public.is_event_team_member(v_event_id, v_caller) then
    raise exception 'Not authorized.';
  end if;
  update public.event_stalls set status = v_status where id = p_stall_id;
end;
$$;

revoke all on function public.update_event_stall_status(uuid, text) from public, anon;
grant execute on function public.update_event_stall_status(uuid, text) to authenticated;

create or replace function public.delete_event_stall(p_stall_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_event_id uuid;
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  select event_id into v_event_id from public.event_stalls where id = p_stall_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller) then
    raise exception 'Only event organizers can delete stalls.';
  end if;
  delete from public.event_stalls where id = p_stall_id;
end;
$$;

revoke all on function public.delete_event_stall(uuid) from public, anon;
grant execute on function public.delete_event_stall(uuid) to authenticated;

-- 5. Realtime
do $$ begin alter publication supabase_realtime add table public.event_stalls; exception when duplicate_object then null; end $$;

commit;
