-- ============================================================================
-- Migration 005: Phase 1 Moderation, Reporting, Community Moderation & Appeals
-- ============================================================================
-- Non-destructive, idempotent migration.
-- Adds:
--   1. Platform role & account status on profiles (protected by trigger against self-escalation)
--   2. Community moderator role support + community_member_restrictions table
--   3. public.reports table (strict confidentiality: reported users cannot read reports)
--   4. public.moderation_actions table (immutable audit trail; no UPDATE/DELETE for anyone)
--   5. public.moderation_appeals table (user appeal submission & moderator resolution)
--   6. Authorized RPCs: submit_report(), execute_moderation_action(),
--      submit_moderation_appeal(), review_moderation_appeal()
--
-- Rollback guidance:
--   Drop RPCs and tables moderation_appeals, moderation_actions, reports,
--   community_member_restrictions. Retain audit tables in production for compliance.
-- ============================================================================

-- 1. Platform role & account status on profiles (immutable to regular users)
alter table public.profiles
  add column if not exists app_role text not null default 'user'
    check (app_role in ('user', 'moderator', 'admin')),
  add column if not exists account_status text not null default 'active'
    check (account_status in ('active', 'suspended', 'banned')),
  add column if not exists suspended_until timestamptz;

create or replace function public.guard_profile_privileged_columns()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
begin
  -- Allow trusted server/service_role and internal SECURITY DEFINER RPCs (via role check)
  if v_caller is null then
    return new;
  end if;

  -- Users cannot self-escalate app_role (service_role only)
  if new.app_role is distinct from old.app_role then
    raise exception 'Account role cannot be modified from client sessions';
  end if;

  -- Suspension/ban status may only be updated by service_role or authorized moderation RPCs
  if (new.account_status is distinct from old.account_status
      or new.suspended_until is distinct from old.suspended_until)
     and current_setting('buzzchat.allow_privileged_profile_update', true) is distinct from 'true' then
    raise exception 'Privileged account fields cannot be modified directly';
  end if;

  return new;
end;
$$;

drop trigger if exists on_profile_privilege_guard on public.profiles;
create trigger on_profile_privilege_guard
  before update on public.profiles
  for each row execute procedure public.guard_profile_privileged_columns();

create or replace function public.is_platform_moderator(p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select
    (auth.uid() is null or p_user_id = auth.uid())
    and exists (
      select 1 from public.profiles
      where id = p_user_id
        and app_role in ('moderator', 'admin')
        and account_status = 'active'
    );
$$;

-- 2. Extend community_members role to support 'moderator' + community restrictions table
alter table public.community_members
  drop constraint if exists community_members_role_check;
alter table public.community_members
  add constraint community_members_role_check
  check (role in ('admin', 'moderator', 'member'));

create or replace function public.is_community_moderator(p_community_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select
    (auth.uid() is null or p_user_id = auth.uid())
    and exists (
      select 1 from public.community_members
      where community_id = p_community_id
        and user_id = p_user_id
        and role in ('admin', 'moderator')
    );
$$;

create table if not exists public.community_member_restrictions (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  restriction_type text not null check (restriction_type in ('mute', 'suspend', 'ban')),
  reason text not null,
  expires_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  lifted_at timestamptz
);

create index if not exists idx_comm_restrictions_lookup
  on public.community_member_restrictions (community_id, user_id)
  where lifted_at is null;

alter table public.community_member_restrictions enable row level security;

drop policy if exists "comm_restrictions_select_mod_or_self" on public.community_member_restrictions;
create policy "comm_restrictions_select_mod_or_self"
  on public.community_member_restrictions for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_community_moderator(community_id, auth.uid())
    or public.is_platform_moderator(auth.uid())
  );

revoke all on table public.community_member_restrictions from public, anon, authenticated;
grant select on table public.community_member_restrictions to authenticated;
grant all on table public.community_member_restrictions to service_role;

-- 3. Reports table (strict reporter confidentiality)
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in (
    'account',
    'message',
    'post',
    'status',
    'community',
    'community_member',
    'attachment'
  )),
  target_id uuid not null,
  target_user_id uuid references public.profiles(id) on delete set null,
  community_id uuid references public.communities(id) on delete set null,
  reason text not null check (reason in (
    'spam',
    'harassment',
    'bullying',
    'impersonation',
    'hate_or_abuse',
    'sexual_or_inappropriate',
    'threats_or_violence',
    'scam_or_fraud',
    'copyright',
    'other'
  )),
  details text not null default '',
  evidence_snapshot jsonb not null default '{}'::jsonb,
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high', 'critical')),
  status text not null default 'pending' check (status in ('pending', 'under_review', 'resolved', 'rejected')),
  assigned_moderator_id uuid references public.profiles(id) on delete set null,
  moderator_notes text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reports_status_created
  on public.reports (status, created_at desc);

create index if not exists idx_reports_community
  on public.reports (community_id, status, created_at desc)
  where community_id is not null;

create index if not exists idx_reports_reporter_recent
  on public.reports (reporter_id, created_at desc);

alter table public.reports enable row level security;

-- Platform mods read all; community mods read ONLY reports in their community.
-- Reporters can view their own reports via get_my_reports() without internal moderator_notes.
-- Reported users can NEVER read reports targeting them.
drop policy if exists "reports_select_authorized" on public.reports;
create policy "reports_select_authorized"
  on public.reports for select
  to authenticated
  using (
    public.is_platform_moderator(auth.uid())
    or (
      community_id is not null
      and public.is_community_moderator(community_id, auth.uid())
    )
  );

revoke all on table public.reports from public, anon, authenticated;
grant select on table public.reports to authenticated;
grant all on table public.reports to service_role;

-- 4. Immutable moderation actions audit log (NO UPDATE or DELETE policy for anyone!)
create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  moderator_id uuid references public.profiles(id) on delete set null,
  scope text not null check (scope in ('platform', 'community')),
  target_type text not null,
  target_id uuid not null,
  target_user_id uuid references public.profiles(id) on delete set null,
  community_id uuid references public.communities(id) on delete set null,
  report_id uuid references public.reports(id) on delete set null,
  action_type text not null check (action_type in (
    'warning',
    'content_removed',
    'content_restricted',
    'temp_suspend_account',
    'perm_ban_account',
    'account_restored',
    'community_mute',
    'community_suspend',
    'community_ban',
    'member_removed',
    'messaging_restricted',
    'report_dismissed'
  )),
  reason text not null,
  duration_hours int,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_mod_actions_target_user
  on public.moderation_actions (target_user_id, created_at desc);

create index if not exists idx_mod_actions_created
  on public.moderation_actions (created_at desc);

alter table public.moderation_actions enable row level security;

drop policy if exists "mod_actions_select_authorized" on public.moderation_actions;
create policy "mod_actions_select_authorized"
  on public.moderation_actions for select
  to authenticated
  using (
    public.is_platform_moderator(auth.uid())
    or (
      community_id is not null
      and public.is_community_moderator(community_id, auth.uid())
    )
    or target_user_id = auth.uid()
  );

-- Immutable audit trail: no client INSERT, UPDATE, or DELETE
revoke all on table public.moderation_actions from public, anon, authenticated;
grant select on table public.moderation_actions to authenticated;
grant all on table public.moderation_actions to service_role;

-- 5. Moderation Appeals table
create table if not exists public.moderation_appeals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  action_id uuid not null references public.moderation_actions(id) on delete cascade,
  explanation text not null,
  status text not null default 'pending' check (status in ('pending', 'under_review', 'approved', 'denied')),
  reviewer_id uuid references public.profiles(id) on delete set null,
  reviewer_response text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint unique_one_appeal_per_action unique (user_id, action_id)
);

alter table public.moderation_appeals enable row level security;

drop policy if exists "mod_appeals_select_authorized" on public.moderation_appeals;
create policy "mod_appeals_select_authorized"
  on public.moderation_appeals for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_platform_moderator(auth.uid())
    or exists (
      select 1 from public.moderation_actions ma
      where ma.id = action_id
        and ma.community_id is not null
        and public.is_community_moderator(ma.community_id, auth.uid())
    )
  );

revoke all on table public.moderation_appeals from public, anon, authenticated;
grant select on table public.moderation_appeals to authenticated;
grant all on table public.moderation_appeals to service_role;

-- 6. Authorized Moderation RPCs

-- Submit report (enforces reporter = auth.uid(), target validation, duplicate & rate limits)
create or replace function public.submit_report(
  p_target_type text,
  p_target_id uuid,
  p_reason text,
  p_details text default '',
  p_community_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_recent_count int := 0;
  v_target_user_id uuid := null;
  v_evidence jsonb := '{}'::jsonb;
  v_severity text := 'medium';
  v_report_id uuid;
  v_resolved_community_id uuid := p_community_id;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  -- Rate limit: max 10 reports per hour per user
  select count(*)
  into v_recent_count
  from public.reports
  where reporter_id = v_caller
    and created_at > now() - interval '1 hour';

  if v_recent_count >= 10 then
    raise exception 'You have submitted too many reports recently. Please wait before submitting another.';
  end if;

  -- Prevent duplicate report spam on the same target within 24 hours
  if exists (
    select 1 from public.reports
    where reporter_id = v_caller
      and target_type = p_target_type
      and target_id = p_target_id
      and created_at > now() - interval '24 hours'
  ) then
    raise exception 'You have already reported this item recently.';
  end if;

  -- Validate target exists & snapshot evidence safely
  if p_target_type = 'account' then
    if p_target_id = v_caller then
      raise exception 'You cannot report your own account.';
    end if;
    select id, jsonb_build_object('username', username, 'full_name', full_name)
    into v_target_user_id, v_evidence
    from public.profiles where id = p_target_id;
    if v_target_user_id is null then raise exception 'Reported account not found.'; end if;

  elsif p_target_type = 'message' then
    select m.sender_id, c.community_id,
           jsonb_build_object('conversation_id', m.conversation_id, 'content', left(m.content, 500), 'message_type', m.message_type)
    into v_target_user_id, v_resolved_community_id, v_evidence
    from public.messages m
    join public.conversations c on c.id = m.conversation_id
    where m.id = p_target_id
      and public.is_conversation_member(m.conversation_id, v_caller);
    if v_target_user_id is null then raise exception 'Reported message not found or inaccessible.'; end if;

  elsif p_target_type = 'post' then
    select bp.author_id, jsonb_build_object('content', left(bp.content, 500), 'visibility', bp.visibility)
    into v_target_user_id, v_evidence
    from public.buzz_posts bp
    where bp.id = p_target_id
      and public.can_view_buzz_post(bp.author_id, bp.visibility, bp.allowed_user_ids, v_caller);
    if v_target_user_id is null then raise exception 'Reported post not found or inaccessible.'; end if;

  elsif p_target_type = 'status' then
    select s.user_id, jsonb_build_object('content', left(coalesce(s.content, ''), 300), 'media_type', s.media_type)
    into v_target_user_id, v_evidence
    from public.user_statuses s
    where s.id = p_target_id
      and public.can_view_status(s.user_id, v_caller);
    if v_target_user_id is null then raise exception 'Reported status not found or inaccessible.'; end if;

  elsif p_target_type = 'community' then
    select cm.created_by, cm.id, jsonb_build_object('name', cm.name, 'description', left(coalesce(cm.description, ''), 300))
    into v_target_user_id, v_resolved_community_id, v_evidence
    from public.communities cm
    where cm.id = p_target_id
      and public.is_community_member(cm.id, v_caller);
    if v_resolved_community_id is null then raise exception 'Reported community not found or inaccessible.'; end if;

  elsif p_target_type = 'community_member' then
    if p_community_id is null or not public.is_community_member(p_community_id, v_caller) then
      raise exception 'Community membership required to report a community member.';
    end if;
    select p.id, jsonb_build_object('username', p.username, 'full_name', p.full_name)
    into v_target_user_id, v_evidence
    from public.profiles p where p.id = p_target_id;
    if v_target_user_id is null then raise exception 'Reported member not found.'; end if;

  elsif p_target_type = 'attachment' then
    select a.uploader_id, c.community_id,
           jsonb_build_object('file_name', a.file_name, 'mime_type', a.mime_type, 'conversation_id', a.conversation_id)
    into v_target_user_id, v_resolved_community_id, v_evidence
    from public.attachments a
    join public.conversations c on c.id = a.conversation_id
    where a.id = p_target_id
      and public.is_conversation_member(a.conversation_id, v_caller);
    if v_target_user_id is null then raise exception 'Reported attachment not found or inaccessible.'; end if;
  else
    raise exception 'Unsupported report target type.';
  end if;

  v_severity := case
    when p_reason in ('threats_or_violence', 'sexual_or_inappropriate') then 'critical'
    when p_reason in ('harassment', 'bullying', 'hate_or_abuse', 'scam_or_fraud', 'impersonation') then 'high'
    when p_reason in ('copyright') then 'medium'
    else 'low'
  end;

  insert into public.reports (
    reporter_id,
    target_type,
    target_id,
    target_user_id,
    community_id,
    reason,
    details,
    evidence_snapshot,
    severity
  )
  values (
    v_caller,
    p_target_type,
    p_target_id,
    v_target_user_id,
    v_resolved_community_id,
    p_reason,
    left(trim(coalesce(p_details, '')), 1000),
    v_evidence,
    v_severity
  )
  returning id into v_report_id;

  return v_report_id;
end;
$$;

-- Reporter-safe view of own submitted reports (never leaks internal moderator_notes)
create or replace function public.get_my_submitted_reports()
returns table (
  id uuid,
  target_type text,
  reason text,
  status text,
  created_at timestamptz,
  resolved_at timestamptz
)
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select r.id, r.target_type, r.reason, r.status, r.created_at, r.resolved_at
  from public.reports r
  where r.reporter_id = auth.uid()
  order by r.created_at desc
  limit 50;
$$;

-- Execute moderation action (strict role separation: community mods cannot take platform actions!)
create or replace function public.execute_moderation_action(
  p_report_id uuid,
  p_action_type text,
  p_reason text,
  p_duration_hours int default null,
  p_moderator_notes text default null,
  p_next_report_status text default 'resolved'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_is_platform_mod boolean := false;
  v_is_comm_mod boolean := false;
  v_report record;
  v_scope text;
  v_expires_at timestamptz := null;
  v_action_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  if trim(coalesce(p_reason, '')) = '' then
    raise exception 'A moderation reason is required.';
  end if;

  select * into v_report from public.reports where id = p_report_id;
  if v_report.id is null then
    raise exception 'Report not found.';
  end if;

  v_is_platform_mod := public.is_platform_moderator(v_caller);
  v_is_comm_mod := (
    v_report.community_id is not null
    and public.is_community_moderator(v_report.community_id, v_caller)
  );

  if not v_is_platform_mod and not v_is_comm_mod then
    raise exception 'Insufficient moderation privileges.';
  end if;

  -- Enforce strict role boundary: community moderators can NEVER execute platform-wide bans/suspensions
  if not v_is_platform_mod then
    if p_action_type in ('temp_suspend_account', 'perm_ban_account', 'account_restored') then
      raise exception 'Community moderators cannot modify platform-wide account status.';
    end if;
    v_scope := 'community';
  else
    v_scope := 'platform';
  end if;

  if p_duration_hours is not null and p_duration_hours > 0 then
    v_expires_at := now() + make_interval(hours => p_duration_hours);
  end if;

  -- Apply enforcement side effects
  if p_action_type = 'content_removed' then
    if v_report.target_type = 'message' then
      update public.messages
      set content = '[Removed by moderation]',
          deleted_at = now()
      where id = v_report.target_id;
    elsif v_report.target_type = 'post' then
      delete from public.buzz_posts where id = v_report.target_id;
    elsif v_report.target_type = 'status' then
      delete from public.user_statuses where id = v_report.target_id;
    end if;

  elsif p_action_type = 'temp_suspend_account' and v_report.target_user_id is not null then
    perform set_config('buzzchat.allow_privileged_profile_update', 'true', true);
    update public.profiles
    set account_status = 'suspended',
        suspended_until = coalesce(v_expires_at, now() + interval '24 hours')
    where id = v_report.target_user_id;

  elsif p_action_type = 'perm_ban_account' and v_report.target_user_id is not null then
    perform set_config('buzzchat.allow_privileged_profile_update', 'true', true);
    update public.profiles
    set account_status = 'banned',
        suspended_until = null
    where id = v_report.target_user_id;

  elsif p_action_type = 'account_restored' and v_report.target_user_id is not null then
    perform set_config('buzzchat.allow_privileged_profile_update', 'true', true);
    update public.profiles
    set account_status = 'active',
        suspended_until = null
    where id = v_report.target_user_id;

  elsif p_action_type in ('community_mute', 'community_suspend', 'community_ban')
        and v_report.community_id is not null
        and v_report.target_user_id is not null then
    insert into public.community_member_restrictions (
      community_id, user_id, restriction_type, reason, expires_at, created_by
    )
    values (
      v_report.community_id,
      v_report.target_user_id,
      replace(p_action_type, 'community_', ''),
      left(trim(p_reason), 500),
      v_expires_at,
      v_caller
    );

    if p_action_type = 'community_ban' then
      delete from public.community_members
      where community_id = v_report.community_id
        and user_id = v_report.target_user_id;
    end if;

  elsif p_action_type = 'member_removed'
        and v_report.community_id is not null
        and v_report.target_user_id is not null then
    delete from public.community_members
    where community_id = v_report.community_id
      and user_id = v_report.target_user_id;
  end if;

  -- Record immutable audit action
  insert into public.moderation_actions (
    moderator_id,
    scope,
    target_type,
    target_id,
    target_user_id,
    community_id,
    report_id,
    action_type,
    reason,
    duration_hours,
    expires_at
  )
  values (
    v_caller,
    v_scope,
    v_report.target_type,
    v_report.target_id,
    v_report.target_user_id,
    v_report.community_id,
    v_report.id,
    p_action_type,
    left(trim(p_reason), 500),
    p_duration_hours,
    v_expires_at
  )
  returning id into v_action_id;

  -- Update report status
  update public.reports
  set status = case
        when p_next_report_status in ('under_review', 'resolved', 'rejected') then p_next_report_status
        else 'resolved'
      end,
      assigned_moderator_id = v_caller,
      moderator_notes = coalesce(nullif(trim(coalesce(p_moderator_notes, '')), ''), moderator_notes),
      resolved_at = case when p_next_report_status in ('resolved', 'rejected') then now() else resolved_at end,
      updated_at = now()
  where id = v_report.id;

  -- Notify affected user for warnings/enforcements (never exposing reporter!)
  if v_report.target_user_id is not null and p_action_type <> 'report_dismissed' then
    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      entity_type,
      entity_id
    )
    values (
      v_report.target_user_id,
      'moderation_warning',
      'Moderation notice: ' || replace(p_action_type, '_', ' '),
      left(trim(p_reason), 240),
      'moderation_action',
      v_action_id
    );
  end if;

  return v_action_id;
end;
$$;

-- Submit appeal on an action taken against the caller
create or replace function public.submit_moderation_appeal(
  p_action_id uuid,
  p_explanation text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_clean text := trim(coalesce(p_explanation, ''));
  v_appeal_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;
  if char_length(v_clean) < 10 then
    raise exception 'Please provide at least 10 characters explaining your appeal.';
  end if;

  if not exists (
    select 1 from public.moderation_actions
    where id = p_action_id and target_user_id = v_caller
  ) then
    raise exception 'Moderation action not found for your account.';
  end if;

  insert into public.moderation_appeals (user_id, action_id, explanation)
  values (v_caller, p_action_id, left(v_clean, 1500))
  returning id into v_appeal_id;

  return v_appeal_id;
end;
$$;

-- Review appeal (authorized platform or scoped community moderator)
create or replace function public.review_moderation_appeal(
  p_appeal_id uuid,
  p_decision text,
  p_response text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_appeal record;
  v_action record;
  v_is_platform_mod boolean := false;
  v_is_comm_mod boolean := false;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;
  if p_decision not in ('under_review', 'approved', 'denied') then
    raise exception 'Invalid appeal decision.';
  end if;

  select * into v_appeal from public.moderation_appeals where id = p_appeal_id;
  if v_appeal.id is null then
    raise exception 'Appeal not found.';
  end if;

  select * into v_action from public.moderation_actions where id = v_appeal.action_id;
  v_is_platform_mod := public.is_platform_moderator(v_caller);
  v_is_comm_mod := (
    v_action.community_id is not null
    and public.is_community_moderator(v_action.community_id, v_caller)
  );

  if not v_is_platform_mod and not v_is_comm_mod then
    raise exception 'Insufficient privileges to review this appeal.';
  end if;

  update public.moderation_appeals
  set status = p_decision,
      reviewer_id = v_caller,
      reviewer_response = left(trim(coalesce(p_response, '')), 1000),
      decided_at = case when p_decision in ('approved', 'denied') then now() else decided_at end
  where id = p_appeal_id;

  -- If approved on account suspension/ban (platform mod only), restore account
  if p_decision = 'approved' and v_is_platform_mod
     and v_action.action_type in ('temp_suspend_account', 'perm_ban_account') then
    perform set_config('buzzchat.allow_privileged_profile_update', 'true', true);
    update public.profiles
    set account_status = 'active',
        suspended_until = null
    where id = v_appeal.user_id;
  end if;

  insert into public.notifications (user_id, type, title, body, entity_type, entity_id)
  values (
    v_appeal.user_id,
    'moderation_warning',
    'Appeal update: ' || p_decision,
    left(coalesce(nullif(trim(p_response), ''), 'Your moderation appeal has been updated.'), 240),
    'moderation_appeal',
    v_appeal.id
  );
end;
$$;

-- Least-privilege grants
revoke all on function public.guard_profile_privileged_columns() from public, anon, authenticated;
revoke all on function public.is_platform_moderator(uuid) from public, anon, authenticated;
revoke all on function public.is_community_moderator(uuid, uuid) from public, anon, authenticated;
revoke all on function public.submit_report(text, uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function public.get_my_submitted_reports() from public, anon, authenticated;
revoke all on function public.execute_moderation_action(uuid, text, text, int, text, text) from public, anon, authenticated;
revoke all on function public.submit_moderation_appeal(uuid, text) from public, anon, authenticated;
revoke all on function public.review_moderation_appeal(uuid, text, text) from public, anon, authenticated;

grant execute on function public.is_platform_moderator(uuid) to authenticated;
grant execute on function public.is_community_moderator(uuid, uuid) to authenticated;
grant execute on function public.submit_report(text, uuid, text, text, uuid) to authenticated;
grant execute on function public.get_my_submitted_reports() to authenticated;
grant execute on function public.execute_moderation_action(uuid, text, text, int, text, text) to authenticated;
grant execute on function public.submit_moderation_appeal(uuid, text) to authenticated;
grant execute on function public.review_moderation_appeal(uuid, text, text) to authenticated;
