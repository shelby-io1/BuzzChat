-- =============================================================================
-- Migration 010: Full Corporate Event Suite Pro (Upgrades A, B, C + Guests & Sponsors)
-- =============================================================================
-- Adds:
--   Upgrade A: Run of Show schedule, Event Broadcasts, Guest Pass Tiers, Team Chat link
--   Upgrade B: Budget & Contingency tracker, Vendor Directory, Permits/Documents Vault
--   Upgrade C: Live On-Site Incident Desk, Post-Event Attendee Feedback & Wrap-Up
--   Showcase:  VIP Guests / Speakers list & Sponsors list
-- =============================================================================

begin;

-- 1. Extend existing tables
alter table public.events
  add column if not exists total_budget numeric(12,2) not null default 0,
  add column if not exists contingency_percent int not null default 10
    check (contingency_percent between 0 and 50),
  add column if not exists currency text not null default 'USD';

alter table public.event_teams
  add column if not exists chat_conversation_id uuid references public.conversations(id) on delete set null;

alter table public.event_registrations
  add column if not exists tier text not null default 'general'
    check (tier in ('general', 'vip', 'speaker', 'sponsor', 'staff'));

-- 2. VIP Guests & Speakers
create table if not exists public.event_guests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  role_title text not null default '',
  organization text not null default '',
  category text not null default 'vip'
    check (category in ('vip', 'speaker', 'chief_guest', 'performer', 'host_guest')),
  bio text not null default '',
  contact_info text not null default '',
  confirmed boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_event_guests_event on public.event_guests (event_id, created_at asc);

-- 3. Event Sponsors & Partners
create table if not exists public.event_sponsors (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  tier text not null default 'gold'
    check (tier in ('title', 'platinum', 'gold', 'silver', 'partner', 'community')),
  contribution_amount numeric(12,2) not null default 0,
  contribution_notes text not null default '',
  website_url text not null default '',
  contact_name text not null default '',
  contact_info text not null default '',
  status text not null default 'confirmed'
    check (status in ('prospect', 'pledged', 'confirmed', 'paid')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_event_sponsors_event on public.event_sponsors (event_id, created_at asc);

-- 4. Run of Show (Schedule)
create table if not exists public.event_schedule_items (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text not null default '',
  owner_label text not null default '',
  team_id uuid references public.event_teams(id) on delete set null,
  notes text not null default '',
  status text not null default 'upcoming'
    check (status in ('upcoming', 'live', 'done', 'delayed')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_event_schedule_event on public.event_schedule_items (event_id, starts_at asc);

-- 5. Event Broadcasts (Announcements)
create table if not exists public.event_announcements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  audience text not null default 'all_approved'
    check (audience in ('all_approved', 'checked_in', 'vip', 'teams')),
  title text not null check (char_length(btrim(title)) between 2 and 140),
  body text not null check (char_length(btrim(body)) between 1 and 1500),
  recipient_count int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_event_announcements_event on public.event_announcements (event_id, created_at desc);

-- 6. Budget & Expense Tracker
create table if not exists public.event_budget_items (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  category text not null default 'other'
    check (category in ('venue', 'catering', 'decor', 'tech', 'security', 'marketing', 'printing', 'hospitality', 'other')),
  title text not null check (char_length(btrim(title)) between 2 and 140),
  estimated_amount numeric(12,2) not null default 0,
  actual_amount numeric(12,2) not null default 0,
  status text not null default 'planned'
    check (status in ('planned', 'approved', 'paid')),
  team_id uuid references public.event_teams(id) on delete set null,
  notes text not null default '',
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_event_budget_event on public.event_budget_items (event_id, created_at asc);

-- 7. Vendor Directory
create table if not exists public.event_vendors (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  category text not null default 'other',
  contact_name text not null default '',
  contact_info text not null default '',
  quoted_cost numeric(12,2) not null default 0,
  status text not null default 'shortlisted'
    check (status in ('shortlisted', 'booked', 'confirmed', 'paid')),
  team_id uuid references public.event_teams(id) on delete set null,
  notes text not null default '',
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_event_vendors_event on public.event_vendors (event_id, created_at asc);

-- 8. Documents & Permits Vault
create table if not exists public.event_documents (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 140),
  category text not null default 'other'
    check (category in ('permit', 'contract', 'floor_plan', 'schedule', 'insurance', 'other')),
  url text not null default '',
  status text not null default 'pending'
    check (status in ('draft', 'pending', 'approved')),
  notes text not null default '',
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_event_documents_event on public.event_documents (event_id, created_at desc);

-- 9. Live On-Site Incident / Issue Desk
create table if not exists public.event_incidents (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  location text not null default '',
  details text not null default '',
  severity text not null default 'medium'
    check (severity in ('low', 'medium', 'high', 'critical')),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'resolved')),
  assigned_team_id uuid references public.event_teams(id) on delete set null,
  reported_by uuid not null references public.profiles(id) on delete cascade,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_event_incidents_event on public.event_incidents (event_id, status, created_at desc);

-- 10. Post-Event Attendee Feedback
create table if not exists public.event_feedback (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create index if not exists idx_event_feedback_event on public.event_feedback (event_id, created_at desc);

-- 11. Enable RLS & Least-Privilege Grants
alter table public.event_guests enable row level security;
alter table public.event_sponsors enable row level security;
alter table public.event_schedule_items enable row level security;
alter table public.event_announcements enable row level security;
alter table public.event_budget_items enable row level security;
alter table public.event_vendors enable row level security;
alter table public.event_documents enable row level security;
alter table public.event_incidents enable row level security;
alter table public.event_feedback enable row level security;

-- Publicly viewable (to anyone who can view the event): Guests, Sponsors, Schedule, Announcements, Feedback
drop policy if exists "event_guests_select_authorized" on public.event_guests;
create policy "event_guests_select_authorized"
  on public.event_guests for select to authenticated
  using (public.can_view_event(event_id, auth.uid()));

drop policy if exists "event_sponsors_select_authorized" on public.event_sponsors;
create policy "event_sponsors_select_authorized"
  on public.event_sponsors for select to authenticated
  using (public.can_view_event(event_id, auth.uid()));

drop policy if exists "event_schedule_select_authorized" on public.event_schedule_items;
create policy "event_schedule_select_authorized"
  on public.event_schedule_items for select to authenticated
  using (public.can_view_event(event_id, auth.uid()));

drop policy if exists "event_announcements_select_authorized" on public.event_announcements;
create policy "event_announcements_select_authorized"
  on public.event_announcements for select to authenticated
  using (public.can_view_event(event_id, auth.uid()));

drop policy if exists "event_feedback_select_authorized" on public.event_feedback;
create policy "event_feedback_select_authorized"
  on public.event_feedback for select to authenticated
  using (public.can_view_event(event_id, auth.uid()));

-- Internal Ops (Organizers + Event Team Members only): Budget, Vendors, Documents, Incidents
drop policy if exists "event_budget_select_staff" on public.event_budget_items;
create policy "event_budget_select_staff"
  on public.event_budget_items for select to authenticated
  using (public.is_event_host(event_id, auth.uid()) or public.is_event_team_member(event_id, auth.uid()));

drop policy if exists "event_vendors_select_staff" on public.event_vendors;
create policy "event_vendors_select_staff"
  on public.event_vendors for select to authenticated
  using (public.is_event_host(event_id, auth.uid()) or public.is_event_team_member(event_id, auth.uid()));

drop policy if exists "event_documents_select_staff" on public.event_documents;
create policy "event_documents_select_staff"
  on public.event_documents for select to authenticated
  using (public.is_event_host(event_id, auth.uid()) or public.is_event_team_member(event_id, auth.uid()));

drop policy if exists "event_incidents_select_staff" on public.event_incidents;
create policy "event_incidents_select_staff"
  on public.event_incidents for select to authenticated
  using (public.is_event_host(event_id, auth.uid()) or public.is_event_team_member(event_id, auth.uid()));

revoke all on table public.event_guests from public, anon, authenticated;
grant select on table public.event_guests to authenticated;
grant all on table public.event_guests to service_role;

revoke all on table public.event_sponsors from public, anon, authenticated;
grant select on table public.event_sponsors to authenticated;
grant all on table public.event_sponsors to service_role;

revoke all on table public.event_schedule_items from public, anon, authenticated;
grant select on table public.event_schedule_items to authenticated;
grant all on table public.event_schedule_items to service_role;

revoke all on table public.event_announcements from public, anon, authenticated;
grant select on table public.event_announcements to authenticated;
grant all on table public.event_announcements to service_role;

revoke all on table public.event_budget_items from public, anon, authenticated;
grant select on table public.event_budget_items to authenticated;
grant all on table public.event_budget_items to service_role;

revoke all on table public.event_vendors from public, anon, authenticated;
grant select on table public.event_vendors to authenticated;
grant all on table public.event_vendors to service_role;

revoke all on table public.event_documents from public, anon, authenticated;
grant select on table public.event_documents to authenticated;
grant all on table public.event_documents to service_role;

revoke all on table public.event_incidents from public, anon, authenticated;
grant select on table public.event_incidents to authenticated;
grant all on table public.event_incidents to service_role;

revoke all on table public.event_feedback from public, anon, authenticated;
grant select on table public.event_feedback to authenticated;
grant all on table public.event_feedback to service_role;

-- 12. RPCs: Registration Tier & Team Chat Link
create or replace function public.update_event_registration_tier(
  p_registration_id uuid,
  p_tier text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_event_id uuid;
  v_tier text := lower(btrim(coalesce(p_tier, 'general')));
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if v_tier not in ('general', 'vip', 'speaker', 'sponsor', 'staff') then
    raise exception 'Invalid registration tier.';
  end if;

  select event_id into v_event_id from public.event_registrations where id = p_registration_id;
  if v_event_id is null then raise exception 'Registration not found.'; end if;

  if not public.can_manage_event_registrations(v_event_id, v_caller) then
    raise exception 'Not authorized to update pass tier.';
  end if;

  update public.event_registrations
  set tier = v_tier, updated_at = now()
  where id = p_registration_id;
end;
$$;

revoke all on function public.update_event_registration_tier(uuid, text) from public, anon;
grant execute on function public.update_event_registration_tier(uuid, text) to authenticated;

create or replace function public.link_event_team_chat(
  p_team_id uuid,
  p_conversation_id uuid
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
  if v_caller is null then raise exception 'Authentication required.'; end if;
  select event_id into v_event_id from public.event_teams where id = p_team_id;
  if v_event_id is null then raise exception 'Team not found.'; end if;

  if not public.is_event_host(v_event_id, v_caller)
     and not public.is_event_team_lead(p_team_id, v_caller) then
    raise exception 'Only organizers or team leads can link a team chat.';
  end if;

  update public.event_teams
  set chat_conversation_id = p_conversation_id
  where id = p_team_id;
end;
$$;

revoke all on function public.link_event_team_chat(uuid, uuid) from public, anon;
grant execute on function public.link_event_team_chat(uuid, uuid) to authenticated;

-- 13. RPCs: VIP Guests & Speakers
create or replace function public.add_event_guest(
  p_event_id uuid,
  p_name text,
  p_role_title text default '',
  p_organization text default '',
  p_category text default 'vip',
  p_bio text default '',
  p_contact_info text default '',
  p_confirmed boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_cat text := lower(btrim(coalesce(p_category, 'vip')));
  v_id uuid;
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.is_event_host(p_event_id, v_caller)
     and not public.is_event_team_member(p_event_id, v_caller) then
    raise exception 'Only organizers or event team members can add guests.';
  end if;
  if v_cat not in ('vip', 'speaker', 'chief_guest', 'performer', 'host_guest') then
    v_cat := 'vip';
  end if;

  insert into public.event_guests (
    event_id, name, role_title, organization, category, bio, contact_info, confirmed, created_by
  )
  values (
    p_event_id,
    btrim(p_name),
    left(btrim(coalesce(p_role_title, '')), 120),
    left(btrim(coalesce(p_organization, '')), 120),
    v_cat,
    left(btrim(coalesce(p_bio, '')), 600),
    left(btrim(coalesce(p_contact_info, '')), 160),
    coalesce(p_confirmed, true),
    v_caller
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.add_event_guest(uuid, text, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.add_event_guest(uuid, text, text, text, text, text, text, boolean) to authenticated;

create or replace function public.delete_event_guest(p_guest_id uuid)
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
  select event_id into v_event_id from public.event_guests where id = p_guest_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller) then
    raise exception 'Only event organizers can remove guests.';
  end if;
  delete from public.event_guests where id = p_guest_id;
end;
$$;

revoke all on function public.delete_event_guest(uuid) from public, anon;
grant execute on function public.delete_event_guest(uuid) to authenticated;

-- 14. RPCs: Sponsors
create or replace function public.add_event_sponsor(
  p_event_id uuid,
  p_name text,
  p_tier text default 'gold',
  p_contribution_amount numeric default 0,
  p_contribution_notes text default '',
  p_website_url text default '',
  p_contact_name text default '',
  p_contact_info text default '',
  p_status text default 'confirmed'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_tier text := lower(btrim(coalesce(p_tier, 'gold')));
  v_status text := lower(btrim(coalesce(p_status, 'confirmed')));
  v_id uuid;
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.is_event_host(p_event_id, v_caller)
     and not public.is_event_team_member(p_event_id, v_caller) then
    raise exception 'Only organizers or event team members can add sponsors.';
  end if;
  if v_tier not in ('title', 'platinum', 'gold', 'silver', 'partner', 'community') then
    v_tier := 'partner';
  end if;
  if v_status not in ('prospect', 'pledged', 'confirmed', 'paid') then
    v_status := 'confirmed';
  end if;

  insert into public.event_sponsors (
    event_id, name, tier, contribution_amount, contribution_notes,
    website_url, contact_name, contact_info, status, created_by
  )
  values (
    p_event_id,
    btrim(p_name),
    v_tier,
    greatest(0, coalesce(p_contribution_amount, 0)),
    left(btrim(coalesce(p_contribution_notes, '')), 400),
    left(btrim(coalesce(p_website_url, '')), 300),
    left(btrim(coalesce(p_contact_name, '')), 120),
    left(btrim(coalesce(p_contact_info, '')), 160),
    v_status,
    v_caller
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.add_event_sponsor(uuid, text, text, numeric, text, text, text, text, text) from public, anon;
grant execute on function public.add_event_sponsor(uuid, text, text, numeric, text, text, text, text, text) to authenticated;

create or replace function public.delete_event_sponsor(p_sponsor_id uuid)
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
  select event_id into v_event_id from public.event_sponsors where id = p_sponsor_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller) then
    raise exception 'Only event organizers can remove sponsors.';
  end if;
  delete from public.event_sponsors where id = p_sponsor_id;
end;
$$;

revoke all on function public.delete_event_sponsor(uuid) from public, anon;
grant execute on function public.delete_event_sponsor(uuid) to authenticated;

-- 15. RPCs: Run of Show Schedule
create or replace function public.add_event_schedule_item(
  p_event_id uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz default null,
  p_location text default '',
  p_owner_label text default '',
  p_team_id uuid default null,
  p_notes text default ''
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
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.is_event_host(p_event_id, v_caller)
     and not public.is_event_team_member(p_event_id, v_caller) then
    raise exception 'Only organizers or event team members can edit the schedule.';
  end if;

  insert into public.event_schedule_items (
    event_id, title, starts_at, ends_at, location, owner_label, team_id, notes, created_by
  )
  values (
    p_event_id,
    btrim(p_title),
    p_starts_at,
    p_ends_at,
    left(btrim(coalesce(p_location, '')), 120),
    left(btrim(coalesce(p_owner_label, '')), 120),
    p_team_id,
    left(btrim(coalesce(p_notes, '')), 600),
    v_caller
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.add_event_schedule_item(uuid, text, timestamptz, timestamptz, text, text, uuid, text) from public, anon;
grant execute on function public.add_event_schedule_item(uuid, text, timestamptz, timestamptz, text, text, uuid, text) to authenticated;

create or replace function public.update_event_schedule_status(
  p_item_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_event_id uuid;
  v_status text := lower(btrim(coalesce(p_status, 'upcoming')));
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if v_status not in ('upcoming', 'live', 'done', 'delayed') then
    raise exception 'Invalid schedule status.';
  end if;
  select event_id into v_event_id from public.event_schedule_items where id = p_item_id;
  if v_event_id is null then raise exception 'Schedule item not found.'; end if;
  if not public.is_event_host(v_event_id, v_caller)
     and not public.is_event_team_member(v_event_id, v_caller) then
    raise exception 'Not authorized to update schedule status.';
  end if;
  update public.event_schedule_items set status = v_status where id = p_item_id;
end;
$$;

revoke all on function public.update_event_schedule_status(uuid, text) from public, anon;
grant execute on function public.update_event_schedule_status(uuid, text) to authenticated;

create or replace function public.delete_event_schedule_item(p_item_id uuid)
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
  select event_id into v_event_id from public.event_schedule_items where id = p_item_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller) then
    raise exception 'Only organizers can delete schedule items.';
  end if;
  delete from public.event_schedule_items where id = p_item_id;
end;
$$;

revoke all on function public.delete_event_schedule_item(uuid) from public, anon;
grant execute on function public.delete_event_schedule_item(uuid) to authenticated;

-- 16. RPC: Event Broadcasts (Announcements + In-App Notifications)
create or replace function public.send_event_broadcast(
  p_event_id uuid,
  p_title text,
  p_body text,
  p_audience text default 'all_approved'
)
returns int
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_aud text := lower(btrim(coalesce(p_audience, 'all_approved')));
  v_event_title text;
  v_uid uuid;
  v_count int := 0;
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.is_event_host(p_event_id, v_caller) then
    raise exception 'Only event organizers can send broadcasts.';
  end if;
  if v_aud not in ('all_approved', 'checked_in', 'vip', 'teams') then
    v_aud := 'all_approved';
  end if;

  select title into v_event_title from public.events where id = p_event_id;
  if v_event_title is null then raise exception 'Event not found.'; end if;

  for v_uid in
    select distinct uid from (
      select user_id as uid from public.event_registrations
      where event_id = p_event_id
        and (
          (v_aud = 'all_approved' and status = 'approved')
          or (v_aud = 'checked_in' and status = 'approved' and checked_in = true)
          or (v_aud = 'vip' and status = 'approved' and tier in ('vip', 'speaker', 'sponsor'))
        )
      union
      select user_id as uid from public.event_rsvps
      where event_id = p_event_id and v_aud = 'all_approved' and status = 'going'
      union
      select user_id as uid from public.event_team_members
      where event_id = p_event_id and v_aud = 'teams'
    ) targets
    where uid is not null and uid <> v_caller
  loop
    v_count := v_count + 1;
    insert into public.notifications (
      user_id, actor_id, type, title, body, entity_type, entity_id, metadata
    )
    values (
      v_uid,
      v_caller,
      'event_invite',
      '[' || v_event_title || '] ' || btrim(p_title),
      left(btrim(p_body), 240),
      'event',
      p_event_id,
      jsonb_build_object('broadcast', true, 'audience', v_aud)
    );
  end loop;

  insert into public.event_announcements (
    event_id, sender_id, audience, title, body, recipient_count
  )
  values (
    p_event_id, v_caller, v_aud, btrim(p_title), btrim(p_body), v_count
  );

  return v_count;
end;
$$;

revoke all on function public.send_event_broadcast(uuid, text, text, text) from public, anon;
grant execute on function public.send_event_broadcast(uuid, text, text, text) to authenticated;

-- 17. RPCs: Budget, Vendors & Documents
create or replace function public.update_event_budget_config(
  p_event_id uuid,
  p_total_budget numeric,
  p_contingency_percent int default 10,
  p_currency text default 'USD'
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.is_event_host(p_event_id, v_caller) then
    raise exception 'Only event organizers can update the budget.';
  end if;

  update public.events
  set total_budget = greatest(0, coalesce(p_total_budget, 0)),
      contingency_percent = least(50, greatest(0, coalesce(p_contingency_percent, 10))),
      currency = upper(left(coalesce(nullif(btrim(p_currency), ''), 'USD'), 6)),
      updated_at = now()
  where id = p_event_id;
end;
$$;

revoke all on function public.update_event_budget_config(uuid, numeric, int, text) from public, anon;
grant execute on function public.update_event_budget_config(uuid, numeric, int, text) to authenticated;

create or replace function public.upsert_event_budget_item(
  p_event_id uuid,
  p_item_id uuid default null,
  p_category text default 'other',
  p_title text default '',
  p_estimated_amount numeric default 0,
  p_actual_amount numeric default 0,
  p_status text default 'planned',
  p_team_id uuid default null,
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_cat text := lower(btrim(coalesce(p_category, 'other')));
  v_status text := lower(btrim(coalesce(p_status, 'planned')));
  v_id uuid;
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.is_event_host(p_event_id, v_caller)
     and not public.is_event_team_member(p_event_id, v_caller) then
    raise exception 'Only organizers or event team members can manage budget items.';
  end if;
  if v_cat not in ('venue', 'catering', 'decor', 'tech', 'security', 'marketing', 'printing', 'hospitality', 'other') then
    v_cat := 'other';
  end if;
  if v_status not in ('planned', 'approved', 'paid') then
    v_status := 'planned';
  end if;

  if p_item_id is not null then
    update public.event_budget_items
    set category = v_cat,
        title = coalesce(nullif(btrim(p_title), ''), title),
        estimated_amount = greatest(0, coalesce(p_estimated_amount, estimated_amount)),
        actual_amount = greatest(0, coalesce(p_actual_amount, actual_amount)),
        status = v_status,
        team_id = p_team_id,
        notes = left(btrim(coalesce(p_notes, '')), 400),
        updated_at = now()
    where id = p_item_id and event_id = p_event_id
    returning id into v_id;
    return v_id;
  end if;

  insert into public.event_budget_items (
    event_id, category, title, estimated_amount, actual_amount, status, team_id, notes, created_by
  )
  values (
    p_event_id, v_cat, btrim(p_title),
    greatest(0, coalesce(p_estimated_amount, 0)),
    greatest(0, coalesce(p_actual_amount, 0)),
    v_status, p_team_id, left(btrim(coalesce(p_notes, '')), 400), v_caller
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.upsert_event_budget_item(uuid, uuid, text, text, numeric, numeric, text, uuid, text) from public, anon;
grant execute on function public.upsert_event_budget_item(uuid, uuid, text, text, numeric, numeric, text, uuid, text) to authenticated;

create or replace function public.delete_event_budget_item(p_item_id uuid)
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
  select event_id into v_event_id from public.event_budget_items where id = p_item_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller) then
    raise exception 'Only organizers can delete budget items.';
  end if;
  delete from public.event_budget_items where id = p_item_id;
end;
$$;

revoke all on function public.delete_event_budget_item(uuid) from public, anon;
grant execute on function public.delete_event_budget_item(uuid) to authenticated;

create or replace function public.add_event_vendor(
  p_event_id uuid,
  p_name text,
  p_category text default 'other',
  p_contact_name text default '',
  p_contact_info text default '',
  p_quoted_cost numeric default 0,
  p_status text default 'shortlisted',
  p_team_id uuid default null,
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_status text := lower(btrim(coalesce(p_status, 'shortlisted')));
  v_id uuid;
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.is_event_host(p_event_id, v_caller)
     and not public.is_event_team_member(p_event_id, v_caller) then
    raise exception 'Only organizers or event team members can add vendors.';
  end if;
  if v_status not in ('shortlisted', 'booked', 'confirmed', 'paid') then
    v_status := 'shortlisted';
  end if;

  insert into public.event_vendors (
    event_id, name, category, contact_name, contact_info, quoted_cost, status, team_id, notes, created_by
  )
  values (
    p_event_id, btrim(p_name), left(btrim(coalesce(p_category, 'other')), 60),
    left(btrim(coalesce(p_contact_name, '')), 120),
    left(btrim(coalesce(p_contact_info, '')), 160),
    greatest(0, coalesce(p_quoted_cost, 0)),
    v_status, p_team_id, left(btrim(coalesce(p_notes, '')), 400), v_caller
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.add_event_vendor(uuid, text, text, text, text, numeric, text, uuid, text) from public, anon;
grant execute on function public.add_event_vendor(uuid, text, text, text, text, numeric, text, uuid, text) to authenticated;

create or replace function public.update_event_vendor_status(p_vendor_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_event_id uuid;
  v_status text := lower(btrim(coalesce(p_status, 'shortlisted')));
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if v_status not in ('shortlisted', 'booked', 'confirmed', 'paid') then
    raise exception 'Invalid vendor status.';
  end if;
  select event_id into v_event_id from public.event_vendors where id = p_vendor_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller)
     and not public.is_event_team_member(v_event_id, v_caller) then
    raise exception 'Not authorized.';
  end if;
  update public.event_vendors set status = v_status where id = p_vendor_id;
end;
$$;

revoke all on function public.update_event_vendor_status(uuid, text) from public, anon;
grant execute on function public.update_event_vendor_status(uuid, text) to authenticated;

create or replace function public.delete_event_vendor(p_vendor_id uuid)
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
  select event_id into v_event_id from public.event_vendors where id = p_vendor_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller) then
    raise exception 'Only organizers can delete vendors.';
  end if;
  delete from public.event_vendors where id = p_vendor_id;
end;
$$;

revoke all on function public.delete_event_vendor(uuid) from public, anon;
grant execute on function public.delete_event_vendor(uuid) to authenticated;

create or replace function public.add_event_document(
  p_event_id uuid,
  p_title text,
  p_category text default 'other',
  p_url text default '',
  p_status text default 'pending',
  p_notes text default ''
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_cat text := lower(btrim(coalesce(p_category, 'other')));
  v_status text := lower(btrim(coalesce(p_status, 'pending')));
  v_id uuid;
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.is_event_host(p_event_id, v_caller)
     and not public.is_event_team_member(p_event_id, v_caller) then
    raise exception 'Only organizers or event team members can add documents.';
  end if;
  if v_cat not in ('permit', 'contract', 'floor_plan', 'schedule', 'insurance', 'other') then
    v_cat := 'other';
  end if;
  if v_status not in ('draft', 'pending', 'approved') then
    v_status := 'pending';
  end if;

  insert into public.event_documents (event_id, title, category, url, status, notes, uploaded_by)
  values (
    p_event_id, btrim(p_title), v_cat,
    left(btrim(coalesce(p_url, '')), 500),
    v_status, left(btrim(coalesce(p_notes, '')), 400), v_caller
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.add_event_document(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.add_event_document(uuid, text, text, text, text, text) to authenticated;

create or replace function public.update_event_document_status(p_doc_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_event_id uuid;
  v_status text := lower(btrim(coalesce(p_status, 'pending')));
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if v_status not in ('draft', 'pending', 'approved') then raise exception 'Invalid status.'; end if;
  select event_id into v_event_id from public.event_documents where id = p_doc_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller)
     and not public.is_event_team_member(v_event_id, v_caller) then
    raise exception 'Not authorized.';
  end if;
  update public.event_documents set status = v_status where id = p_doc_id;
end;
$$;

revoke all on function public.update_event_document_status(uuid, text) from public, anon;
grant execute on function public.update_event_document_status(uuid, text) to authenticated;

create or replace function public.delete_event_document(p_doc_id uuid)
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
  select event_id into v_event_id from public.event_documents where id = p_doc_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller) then
    raise exception 'Only organizers can delete documents.';
  end if;
  delete from public.event_documents where id = p_doc_id;
end;
$$;

revoke all on function public.delete_event_document(uuid) from public, anon;
grant execute on function public.delete_event_document(uuid) to authenticated;

-- 18. RPCs: Live On-Site Incidents
create or replace function public.report_event_incident(
  p_event_id uuid,
  p_title text,
  p_location text default '',
  p_details text default '',
  p_severity text default 'medium',
  p_assigned_team_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_sev text := lower(btrim(coalesce(p_severity, 'medium')));
  v_id uuid;
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.is_event_host(p_event_id, v_caller)
     and not public.is_event_team_member(p_event_id, v_caller) then
    raise exception 'Only organizers or event team members can report operational incidents.';
  end if;
  if v_sev not in ('low', 'medium', 'high', 'critical') then v_sev := 'medium'; end if;

  insert into public.event_incidents (
    event_id, title, location, details, severity, assigned_team_id, reported_by
  )
  values (
    p_event_id, btrim(p_title),
    left(btrim(coalesce(p_location, '')), 120),
    left(btrim(coalesce(p_details, '')), 600),
    v_sev, p_assigned_team_id, v_caller
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.report_event_incident(uuid, text, text, text, text, uuid) from public, anon;
grant execute on function public.report_event_incident(uuid, text, text, text, text, uuid) to authenticated;

create or replace function public.update_event_incident_status(
  p_incident_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_event_id uuid;
  v_status text := lower(btrim(coalesce(p_status, 'open')));
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if v_status not in ('open', 'in_progress', 'resolved') then raise exception 'Invalid status.'; end if;
  select event_id into v_event_id from public.event_incidents where id = p_incident_id;
  if v_event_id is null then return; end if;
  if not public.is_event_host(v_event_id, v_caller)
     and not public.is_event_team_member(v_event_id, v_caller) then
    raise exception 'Not authorized.';
  end if;

  update public.event_incidents
  set status = v_status,
      resolved_by = case when v_status = 'resolved' then v_caller else null end,
      resolved_at = case when v_status = 'resolved' then now() else null end
  where id = p_incident_id;
end;
$$;

revoke all on function public.update_event_incident_status(uuid, text) from public, anon;
grant execute on function public.update_event_incident_status(uuid, text) to authenticated;

-- 19. RPC: Post-Event Feedback
create or replace function public.submit_event_feedback(
  p_event_id uuid,
  p_rating int,
  p_comment text default ''
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
begin
  if v_caller is null then raise exception 'Authentication required.'; end if;
  if not public.can_view_event(p_event_id, v_caller) then
    raise exception 'Event not found or access denied.';
  end if;
  if p_rating < 1 or p_rating > 5 then
    raise exception 'Rating must be between 1 and 5.';
  end if;

  insert into public.event_feedback (event_id, user_id, rating, comment)
  values (p_event_id, v_caller, p_rating, left(btrim(coalesce(p_comment, '')), 1000))
  on conflict (event_id, user_id) do update
    set rating = excluded.rating,
        comment = excluded.comment,
        created_at = now();
end;
$$;

revoke all on function public.submit_event_feedback(uuid, int, text) from public, anon;
grant execute on function public.submit_event_feedback(uuid, int, text) to authenticated;

-- 20. Realtime
do $$ begin alter publication supabase_realtime add table public.event_guests; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.event_sponsors; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.event_schedule_items; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.event_announcements; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.event_budget_items; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.event_vendors; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.event_documents; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.event_incidents; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.event_feedback; exception when duplicate_object then null; end $$;

commit;
