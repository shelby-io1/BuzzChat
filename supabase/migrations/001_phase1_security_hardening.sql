-- ============================================================================
-- Migration 001: Phase 1 Database Security Hardening & Integrity
-- ============================================================================
-- Non-destructive, idempotent migration preserving all existing user records.
-- Fixes:
--   1. CRITICAL: Immutable conversation_id/user_id on conversation_members + alias lock guard
--   2. CRITICAL: Immutable conversation_id/sender_id on messages + membership WITH CHECK
--   3. CRITICAL: Hardened conversations UPDATE guard (immutable requested_by/type/group_kind/created_by)
--   4. HIGH:     Bind RLS helper functions to auth.uid() to eliminate cross-user privacy oracles
--   5. HIGH:     Fix record_status_view() concurrent insert race (ROW_COUNT check)
--   6. HIGH:     Standardize SET search_path = pg_catalog, public on all SECURITY DEFINER functions
--   7. HIGH:     Enforce block checks in DM/group/space/community/attachment/buzz_likes flows
--   8. HIGH:     Prevent destructive ON DELETE CASCADE on conversations.created_by & communities.created_by
--   9. HIGH:     Harden Supabase Storage buckets (size/MIME limits, UUID regex guard, DELETE policies)
--  10. MEDIUM:   Add missing performance & integrity indexes
--
-- Rollback guidance:
--   Policies, triggers, functions, and indexes below can be reverted individually via
--   DROP TRIGGER / CREATE OR REPLACE FUNCTION / DROP INDEX. Making created_by nullable
--   with ON DELETE SET NULL is strictly safer than ON DELETE CASCADE and should not be rolled back.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Harden SECURITY DEFINER RLS helper functions (caller binding + pg_catalog search_path)
-- ----------------------------------------------------------------------------
create or replace function public.is_conversation_member(p_conversation_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select
    (auth.uid() is null or p_user_id = auth.uid())
    and exists (
      select 1
      from public.conversation_members
      where conversation_id = p_conversation_id
        and user_id = p_user_id
    );
$$;

create or replace function public.is_conversation_admin(p_conversation_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select
    (auth.uid() is null or p_user_id = auth.uid())
    and exists (
      select 1
      from public.conversation_members
      where conversation_id = p_conversation_id
        and user_id = p_user_id
        and role = 'admin'
    );
$$;

create or replace function public.is_account_private(p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select coalesce(
    (select is_private_account from public.user_settings where user_id = p_user_id),
    false
  );
$$;

create or replace function public.is_blocked_between(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select
    (auth.uid() is null or p_user_a = auth.uid() or p_user_b = auth.uid())
    and exists (
      select 1
      from public.user_blocks
      where (blocker_id = p_user_a and blocked_id = p_user_b)
         or (blocker_id = p_user_b and blocked_id = p_user_a)
    );
$$;

create or replace function public.is_community_member(p_community_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select
    (auth.uid() is null or p_user_id = auth.uid())
    and exists (
      select 1
      from public.community_members
      where community_id = p_community_id
        and user_id = p_user_id
    );
$$;

create or replace function public.is_community_admin(p_community_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select
    (auth.uid() is null or p_user_id = auth.uid())
    and exists (
      select 1
      from public.community_members
      where community_id = p_community_id
        and user_id = p_user_id
        and role = 'admin'
    );
$$;

-- Unused helper: revoke from authenticated so it cannot act as an oracle
revoke all on function public.can_view_user_content(uuid, uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. CRITICAL: Harden conversation_members UPDATE trigger (prevent conversation hijacking & alias-lock bypass)
-- ----------------------------------------------------------------------------
create or replace function public.prevent_non_admin_role_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_conv record;
begin
  -- Allow trusted server/service_role operations (where auth.uid() is null)
  if v_caller is null then
    return new;
  end if;

  -- Structural keys are strictly immutable
  if new.conversation_id is distinct from old.conversation_id then
    raise exception 'Cannot move a membership row to another conversation';
  end if;

  if new.user_id is distinct from old.user_id then
    raise exception 'Cannot reassign membership to another user';
  end if;

  -- Only conversation admins may change roles
  if new.role is distinct from old.role
     and not public.is_conversation_admin(old.conversation_id, v_caller) then
    raise exception 'Only group admins can change member roles';
  end if;

  -- Admins updating another member's row may only change role, not that member's private flags
  if old.user_id <> v_caller then
    if new.is_muted is distinct from old.is_muted
       or new.is_archived is distinct from old.is_archived
       or new.is_pinned is distinct from old.is_pinned
       or new.is_locked is distinct from old.is_locked
       or new.is_favorite is distinct from old.is_favorite
       or new.last_read_at is distinct from old.last_read_at
       or new.cleared_at is distinct from old.cleared_at
       or new.deleted_at is distinct from old.deleted_at
       or new.anonymous_alias is distinct from old.anonymous_alias
       or new.anonymous_avatar is distinct from old.anonymous_avatar then
      raise exception 'Cannot modify another member''s personal preferences';
    end if;
  end if;

  -- Enforce anonymous alias lock if set on the conversation
  if (new.anonymous_alias is distinct from old.anonymous_alias
      or new.anonymous_avatar is distinct from old.anonymous_avatar) then
    select group_kind, lock_anonymous_aliases
    into v_conv
    from public.conversations
    where id = old.conversation_id;

    if v_conv.group_kind = 'anonymous'
       and coalesce(v_conv.lock_anonymous_aliases, false) = true
       and old.anonymous_alias is not null then
      raise exception 'Anonymous aliases are locked by the group admin';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_member_role_guard on public.conversation_members;
create trigger on_member_role_guard
  before update on public.conversation_members
  for each row execute procedure public.prevent_non_admin_role_change();

-- Tighten members_insert_admin: only group chats, and respect blocks
drop policy if exists "members_insert_admin" on public.conversation_members;
create policy "members_insert_admin"
  on public.conversation_members for insert
  to authenticated
  with check (
    public.is_conversation_admin(conversation_id, auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and c.type = 'group'
    )
    and not public.is_blocked_between(auth.uid(), user_id)
  );

-- ----------------------------------------------------------------------------
-- 3. CRITICAL: Harden messages UPDATE policy & immutability trigger
-- ----------------------------------------------------------------------------
create or replace function public.guard_message_update()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.conversation_id is distinct from old.conversation_id then
    raise exception 'Cannot move a message to another conversation';
  end if;

  if new.sender_id is distinct from old.sender_id then
    raise exception 'Cannot change message sender';
  end if;

  if new.created_at is distinct from old.created_at then
    raise exception 'Cannot modify message creation timestamp';
  end if;

  return new;
end;
$$;

drop trigger if exists on_message_update_guard on public.messages;
create trigger on_message_update_guard
  before update on public.messages
  for each row execute procedure public.guard_message_update();

drop policy if exists "messages_update_sender" on public.messages;
create policy "messages_update_sender"
  on public.messages for update
  to authenticated
  using (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
  )
  with check (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
  );

-- Also ensure reply_to_id (when set) belongs to the same conversation
create or replace function public.guard_message_insert()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.reply_to_id is not null then
    if not exists (
      select 1
      from public.messages m
      where m.id = new.reply_to_id
        and m.conversation_id = new.conversation_id
    ) then
      raise exception 'Replied message does not belong to this conversation';
    end if;
  end if;

  -- Enforce trusted server timestamp on insert
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists on_message_insert_guard on public.messages;
create trigger on_message_insert_guard
  before insert on public.messages
  for each row execute procedure public.guard_message_insert();

-- ----------------------------------------------------------------------------
-- 4. CRITICAL: Harden conversations UPDATE guard (prevent requested_by bypass & metadata spoofing)
-- ----------------------------------------------------------------------------
create or replace function public.guard_conversation_request_status()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
begin
  -- Allow server/trigger/service_role updates
  if v_caller is null then
    return new;
  end if;

  -- Immutable structural columns
  if new.type is distinct from old.type then
    raise exception 'Conversation type cannot be changed';
  end if;

  if new.created_by is distinct from old.created_by then
    raise exception 'Conversation creator cannot be changed';
  end if;

  if new.requested_by is distinct from old.requested_by then
    raise exception 'Conversation requester cannot be changed';
  end if;

  if new.group_kind is distinct from old.group_kind then
    raise exception 'Group kind cannot be changed';
  end if;

  -- Prevent requester from accepting their own pending request or reverting accepted -> pending
  if new.request_status is distinct from old.request_status then
    if old.request_status = 'accepted' then
      raise exception 'Accepted conversations cannot be reverted to pending';
    end if;
    if old.request_status = 'pending' and old.requested_by = v_caller then
      raise exception 'Only the recipient can accept a message request';
    end if;
  end if;

  -- Attaching a conversation to a community requires being an admin of that community
  if new.community_id is distinct from old.community_id and new.community_id is not null then
    if not public.is_community_admin(new.community_id, v_caller) then
      raise exception 'Only community admins can attach spaces to a community';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_conversation_request_guard on public.conversations;
create trigger on_conversation_request_guard
  before update on public.conversations
  for each row execute procedure public.guard_conversation_request_status();

drop policy if exists "conversations_insert_creator" on public.conversations;
create policy "conversations_insert_creator"
  on public.conversations for insert
  to authenticated
  with check (
    auth.uid() = created_by
    and (
      community_id is null
      or public.is_community_admin(community_id, auth.uid())
    )
  );

drop policy if exists "conversations_update_admin_or_dm" on public.conversations;
create policy "conversations_update_admin_or_dm"
  on public.conversations for update
  to authenticated
  using (
    (type = 'group' and public.is_conversation_admin(id, auth.uid()))
    or (type = 'direct' and public.is_conversation_member(id, auth.uid()))
  )
  with check (
    (type = 'group' and public.is_conversation_admin(id, auth.uid()))
    or (type = 'direct' and public.is_conversation_member(id, auth.uid()))
  );

-- ----------------------------------------------------------------------------
-- 5. HIGH: Fix record_status_view() concurrent insert race (ROW_COUNT check)
-- ----------------------------------------------------------------------------
create or replace function public.record_status_view(
  p_status_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_status record;
  v_owner_allows_anon boolean := true;
  v_viewer_wants_anon boolean := false;
  v_secret_name text;
  v_secret_avatar text;
  v_use_anon boolean := false;
  v_inserted int := 0;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  select s.id, s.user_id, s.expires_at
  into v_status
  from public.user_statuses s
  where s.id = p_status_id;

  if v_status.id is null or v_status.expires_at <= now() then
    return jsonb_build_object('status', 'not_found');
  end if;

  if v_status.user_id = v_caller then
    return jsonb_build_object('status', 'own_status');
  end if;

  if public.is_blocked_between(v_status.user_id, v_caller) then
    return jsonb_build_object('status', 'forbidden');
  end if;

  if public.is_account_private(v_status.user_id)
     and not exists (
       select 1
       from public.conversation_members m1
       join public.conversation_members m2 on m2.conversation_id = m1.conversation_id
       join public.conversations c on c.id = m1.conversation_id
       where m1.user_id = v_caller
         and m2.user_id = v_status.user_id
         and c.type = 'direct'
         and c.request_status = 'accepted'
     ) then
    return jsonb_build_object('status', 'forbidden');
  end if;

  if exists (
    select 1 from public.status_views
    where status_id = p_status_id and viewer_id = v_caller
  ) then
    return jsonb_build_object('status', 'already_viewed');
  end if;

  select coalesce(allow_anonymous_status_views, true)
  into v_owner_allows_anon
  from public.user_settings
  where user_id = v_status.user_id;

  select
    coalesce(anonymous_status_viewing, false),
    nullif(trim(coalesce(anonymous_status_name, '')), ''),
    nullif(trim(coalesce(anonymous_status_avatar, '')), '')
  into v_viewer_wants_anon, v_secret_name, v_secret_avatar
  from public.user_settings
  where user_id = v_caller;

  v_use_anon := coalesce(v_viewer_wants_anon, false);

  if v_use_anon and not coalesce(v_owner_allows_anon, true) then
    return jsonb_build_object('status', 'blocked_anonymous_disallowed');
  end if;

  insert into public.status_views (
    status_id,
    viewer_id,
    is_anonymous,
    anonymous_display_name,
    anonymous_avatar,
    viewed_at
  )
  values (
    p_status_id,
    v_caller,
    v_use_anon,
    case when v_use_anon then coalesce(v_secret_name, 'Silent Fox') else null end,
    case when v_use_anon then coalesce(v_secret_avatar, '🦊|#6366F1') else null end,
    now()
  )
  on conflict (status_id, viewer_id) do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted = 0 then
    return jsonb_build_object('status', 'already_viewed');
  end if;

  return jsonb_build_object(
    'status', 'recorded',
    'is_anonymous', v_use_anon
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. HIGH: Tighten receipts, reactions, attachments, polls, poll_votes, buzz_likes & DM/Group creation
-- ----------------------------------------------------------------------------
drop policy if exists "receipts_update_own" on public.message_receipts;
create policy "receipts_update_own"
  on public.message_receipts for update
  to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id
        and public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

drop policy if exists "reactions_update_own" on public.message_reactions;
create policy "reactions_update_own"
  on public.message_reactions for update
  to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id
        and public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

drop policy if exists "attachments_insert_member" on public.attachments;
create policy "attachments_insert_member"
  on public.attachments for insert
  to authenticated
  with check (
    uploader_id = auth.uid()
    and public.can_send_message_in_conversation(conversation_id, auth.uid(), 'document')
    and exists (
      select 1 from public.messages m
      where m.id = message_id
        and m.conversation_id = attachments.conversation_id
        and m.sender_id = auth.uid()
    )
  );

drop policy if exists "polls_insert_member" on public.polls;
create policy "polls_insert_member"
  on public.polls for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and public.can_send_message_in_conversation(conversation_id, auth.uid(), 'text')
    and exists (
      select 1 from public.messages m
      where m.id = message_id
        and m.conversation_id = polls.conversation_id
        and m.sender_id = auth.uid()
    )
  );

drop policy if exists "poll_votes_insert_member" on public.poll_votes;
create policy "poll_votes_insert_member"
  on public.poll_votes for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.polls p
      join public.poll_options po on po.poll_id = p.id and po.id = option_id
      where p.id = poll_votes.poll_id
        and p.is_closed = false
        and public.is_conversation_member(p.conversation_id, auth.uid())
    )
  );

drop policy if exists "buzz_likes_insert_own" on public.buzz_likes;
create policy "buzz_likes_insert_own"
  on public.buzz_likes for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.buzz_posts bp
      where bp.id = post_id
        and public.can_view_buzz_post(bp.author_id, bp.visibility, bp.allowed_user_ids, auth.uid())
    )
  );

-- Enforce block check in create_direct_conversation + standardize search_path
create or replace function public.create_direct_conversation(target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_existing_id uuid;
  v_new_id uuid;
  v_target_private boolean := false;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  if target_user_id is null or target_user_id = v_caller then
    raise exception 'Invalid target user';
  end if;

  if public.is_blocked_between(v_caller, target_user_id) then
    raise exception 'Cannot start a conversation with this user';
  end if;

  select c.id
  into v_existing_id
  from public.conversations c
  join public.conversation_members m1 on m1.conversation_id = c.id and m1.user_id = v_caller
  join public.conversation_members m2 on m2.conversation_id = c.id and m2.user_id = target_user_id
  where c.type = 'direct'
  limit 1;

  if v_existing_id is not null then
    update public.conversation_members
    set deleted_at = null,
        is_archived = false
    where conversation_id = v_existing_id
      and user_id = v_caller;
    return v_existing_id;
  end if;

  v_target_private := public.is_account_private(target_user_id);

  insert into public.conversations (
    type,
    created_by,
    request_status,
    requested_by
  )
  values (
    'direct',
    v_caller,
    case when v_target_private then 'pending' else 'accepted' end,
    case when v_target_private then v_caller else null end
  )
  returning id into v_new_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  values
    (v_new_id, v_caller, 'member'),
    (v_new_id, target_user_id, 'member');

  return v_new_id;
end;
$$;

-- Bind can_send_message_in_conversation & can_view_buzz_post to auth.uid() + pg_catalog search_path
create or replace function public.can_send_message_in_conversation(
  p_conversation_id uuid,
  p_user_id uuid,
  p_message_type text default 'text'
)
returns boolean
language plpgsql
security definer
stable
set search_path = pg_catalog, public
as $$
declare
  v_conv_type text;
  v_group_kind text;
  v_status text;
  v_requested_by uuid;
  v_other_user_id uuid;
  v_existing_count int;
begin
  if auth.uid() is not null and p_user_id <> auth.uid() then
    return false;
  end if;

  if not public.is_conversation_member(p_conversation_id, p_user_id) then
    return false;
  end if;

  select type, group_kind, request_status, requested_by
  into v_conv_type, v_group_kind, v_status, v_requested_by
  from public.conversations
  where id = p_conversation_id;

  if v_conv_type = 'group' and v_group_kind = 'channel' then
    return public.is_conversation_admin(p_conversation_id, p_user_id);
  end if;

  if v_conv_type = 'direct' then
    select user_id
    into v_other_user_id
    from public.conversation_members
    where conversation_id = p_conversation_id
      and user_id <> p_user_id
    limit 1;

    if v_other_user_id is not null and public.is_blocked_between(p_user_id, v_other_user_id) then
      return false;
    end if;
  end if;

  if v_status is null or v_status = 'accepted' then
    return true;
  end if;

  if v_requested_by = p_user_id then
    if coalesce(p_message_type, 'text') <> 'text' then
      return false;
    end if;
    select count(*)
    into v_existing_count
    from public.messages
    where conversation_id = p_conversation_id
      and sender_id = p_user_id;
    return v_existing_count < 1;
  end if;

  return false;
end;
$$;

create or replace function public.can_view_buzz_post(
  p_author_id uuid,
  p_visibility text,
  p_allowed_user_ids uuid[],
  p_viewer_id uuid
)
returns boolean
language plpgsql
security definer
stable
set search_path = pg_catalog, public
as $$
declare
  v_vis text := coalesce(p_visibility, 'public');
begin
  if p_viewer_id is null then
    return false;
  end if;
  if auth.uid() is not null and p_viewer_id <> auth.uid() then
    return false;
  end if;
  if p_author_id = p_viewer_id then
    return true;
  end if;
  if public.is_blocked_between(p_author_id, p_viewer_id) then
    return false;
  end if;
  if v_vis = 'public' then
    if not public.is_account_private(p_author_id) then
      return true;
    end if;
    -- Private accounts' public posts are visible only to accepted direct connections
    return exists (
      select 1
      from public.conversation_members m1
      join public.conversation_members m2 on m2.conversation_id = m1.conversation_id
      join public.conversations c on c.id = m1.conversation_id
      where m1.user_id = p_viewer_id
        and m2.user_id = p_author_id
        and c.type = 'direct'
        and c.request_status = 'accepted'
    );
  end if;
  if v_vis = 'custom' then
    return p_viewer_id = any(coalesce(p_allowed_user_ids, '{}'));
  end if;
  if v_vis = 'favorites' then
    return exists (
      select 1
      from public.conversation_members m_author
      join public.conversation_members m_viewer
        on m_viewer.conversation_id = m_author.conversation_id
      join public.conversations c
        on c.id = m_author.conversation_id
      where m_author.user_id = p_author_id
        and m_author.is_favorite = true
        and m_viewer.user_id = p_viewer_id
        and c.type = 'direct'
        and c.request_status = 'accepted'
    );
  end if;
  return exists (
    select 1
    from public.conversation_members m1
    join public.conversation_members m2 on m2.conversation_id = m1.conversation_id
    join public.conversations c on c.id = m1.conversation_id
    where m1.user_id = p_viewer_id
      and m2.user_id = p_author_id
      and c.type = 'direct'
      and c.request_status = 'accepted'
  );
end;
$$;

-- Standardize search_path on all remaining SECURITY DEFINER functions
alter function public.sync_account_privacy_from_settings() set search_path = pg_catalog, public;
alter function public.accept_conversation_request(uuid) set search_path = pg_catalog, public;
alter function public.decline_conversation_request(uuid) set search_path = pg_catalog, public;
alter function public.create_group_conversation(text, text, uuid[]) set search_path = pg_catalog, public;
alter function public.sync_conversation_last_message() set search_path = pg_catalog, public;
alter function public.resync_conversation_after_message_delete() set search_path = pg_catalog, public;
alter function public.mark_pending_messages_delivered() set search_path = pg_catalog, public;
alter function public.create_space_conversation(text, text, uuid[], text, boolean, uuid, text, text) set search_path = pg_catalog, public;
alter function public.update_my_anonymous_identity(uuid, text, text) set search_path = pg_catalog, public;
alter function public.create_community(text, text, uuid[], uuid[]) set search_path = pg_catalog, public;

-- ----------------------------------------------------------------------------
-- 7. HIGH: Prevent destructive ON DELETE CASCADE when deleting group/community creators
-- ----------------------------------------------------------------------------
alter table public.conversations alter column created_by drop not null;
alter table public.conversations drop constraint if exists conversations_created_by_fkey;
alter table public.conversations
  add constraint conversations_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

alter table public.communities alter column created_by drop not null;
alter table public.communities drop constraint if exists communities_created_by_fkey;
alter table public.communities
  add constraint communities_created_by_fkey
  foreign key (created_by) references public.profiles(id) on delete set null;

-- ----------------------------------------------------------------------------
-- 8. HIGH: Storage bucket limits, MIME restrictions, UUID-safe policies & DELETE policies
-- ----------------------------------------------------------------------------
update storage.buckets
set file_size_limit = 5242880, -- 5 MB for avatars/wallpapers
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
where id = 'avatars';

update storage.buckets
set file_size_limit = 15728640, -- 15 MB for chat attachments
    allowed_mime_types = array[
      'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
      'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav',
      'video/mp4', 'video/webm',
      'application/pdf', 'text/plain', 'text/csv',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/zip'
    ]
where id = 'chat-attachments';

-- Regex-guarded storage policies for chat-attachments (prevents invalid ::uuid cast errors)
drop policy if exists "attachments_member_read" on storage.objects;
create policy "attachments_member_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'chat-attachments'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and public.is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

drop policy if exists "attachments_member_upload" on storage.objects;
create policy "attachments_member_upload"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-attachments'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and public.can_send_message_in_conversation(((storage.foldername(name))[1])::uuid, auth.uid(), 'document')
  );

drop policy if exists "attachments_owner_delete" on storage.objects;
create policy "attachments_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'chat-attachments'
    and owner = auth.uid()
  );

drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (
        (storage.foldername(name))[1] ~ '^group_[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        and public.is_conversation_admin(substring((storage.foldername(name))[1] from 7)::uuid, auth.uid())
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 9. Missing performance & integrity indexes
-- ----------------------------------------------------------------------------
create unique index if not exists idx_profiles_username_lower_unique
  on public.profiles (lower(username));

create unique index if not exists idx_status_views_id_unique
  on public.status_views (id);

create index if not exists idx_status_views_status_viewed
  on public.status_views (status_id, viewed_at desc);

create index if not exists idx_status_views_viewer
  on public.status_views (viewer_id);

create index if not exists idx_statuses_expires_at
  on public.user_statuses (expires_at desc);

create index if not exists idx_members_user_conv
  on public.conversation_members (user_id, conversation_id);

create index if not exists idx_messages_sender
  on public.messages (sender_id);

create index if not exists idx_messages_reply_to
  on public.messages (reply_to_id)
  where reply_to_id is not null;

-- Revoke PUBLIC on newly added trigger functions
revoke all on function public.guard_message_update() from public, anon, authenticated;
revoke all on function public.guard_message_insert() from public, anon, authenticated;
