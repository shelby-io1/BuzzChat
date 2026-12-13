-- ============================================================================
-- Migration 003: Phase 1 Granular Privacy Controls & Global Search
-- ============================================================================
-- Non-destructive, idempotent migration.
-- Adds:
--   1. Granular privacy columns on user_settings (show_last_seen, show_typing_indicators,
--      who_can_message, who_can_add_to_groups, status_audience, status_excluded_user_ids)
--   2. Server-side enforcement of status_audience/excluded contacts in BOTH
--      statuses_select_connected AND record_status_view()
--   3. Server-side enforcement of who_can_message in create_direct_conversation()
--   4. Masked last_seen_at in search_directory_users() when show_last_seen/show_online_status is OFF
--   5. RLS-safe Global Search RPC public.search_global() across people, conversations,
--      messages, groups, communities, channels, buzz posts, and shared files + trigram indexes
--
-- Rollback guidance:
--   Drop function public.search_global(...) and drop trigram indexes if needed.
-- ============================================================================

-- 1. Granular privacy columns on user_settings
alter table public.user_settings
  add column if not exists show_last_seen boolean not null default true,
  add column if not exists show_typing_indicators boolean not null default true,
  add column if not exists who_can_message text not null default 'everyone'
    check (who_can_message in ('everyone', 'contacts', 'nobody')),
  add column if not exists who_can_add_to_groups text not null default 'everyone'
    check (who_can_add_to_groups in ('everyone', 'contacts', 'nobody')),
  add column if not exists status_audience text not null default 'public'
    check (status_audience in ('public', 'contacts', 'excluded')),
  add column if not exists status_excluded_user_ids uuid[] not null default '{}';

-- 2. Shared helper for status audience authorization (used by BOTH RLS and record_status_view!)
create or replace function public.can_view_status(p_author_id uuid, p_viewer_id uuid)
returns boolean
language plpgsql
security definer
stable
set search_path = pg_catalog, public
as $$
declare
  v_settings record;
  v_has_direct boolean := false;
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

  select
    coalesce(is_private_account, false) as is_private,
    coalesce(status_audience, 'public') as status_audience,
    coalesce(status_excluded_user_ids, '{}') as excluded_ids
  into v_settings
  from public.user_settings
  where user_id = p_author_id;

  -- Excluded contacts cannot view status
  if v_settings.status_audience = 'excluded'
     and p_viewer_id = any(v_settings.excluded_ids) then
    return false;
  end if;

  -- Check accepted direct connection or mutual contact when restricted
  if coalesce(v_settings.is_private, false) or v_settings.status_audience = 'contacts' then
    select exists (
      select 1
      from public.conversation_members m1
      join public.conversation_members m2 on m2.conversation_id = m1.conversation_id
      join public.conversations c on c.id = m1.conversation_id
      where m1.user_id = p_viewer_id
        and m2.user_id = p_author_id
        and c.type = 'direct'
        and c.request_status = 'accepted'
    ) or exists (
      select 1
      from public.contacts ct
      where ct.owner_id = p_author_id
        and ct.contact_user_id = p_viewer_id
    ) into v_has_direct;

    return v_has_direct;
  end if;

  return true;
end;
$$;

revoke all on function public.can_view_status(uuid, uuid) from public, anon, authenticated;
grant execute on function public.can_view_status(uuid, uuid) to authenticated;

-- Align user_statuses SELECT RLS with can_view_status()
drop policy if exists "statuses_select_connected" on public.user_statuses;
create policy "statuses_select_connected"
  on public.user_statuses for select
  to authenticated
  using (
    expires_at > now()
    and public.can_view_status(user_statuses.user_id, auth.uid())
  );

-- Align record_status_view() with can_view_status() + ROW_COUNT concurrency check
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

  if not public.can_view_status(v_status.user_id, v_caller) then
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

-- 3. Enforce who_can_message in create_direct_conversation()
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
  v_who_can_message text := 'everyone';
  v_is_contact boolean := false;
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

  select
    coalesce(is_private_account, false),
    coalesce(who_can_message, 'everyone')
  into v_target_private, v_who_can_message
  from public.user_settings
  where user_id = target_user_id;

  if v_who_can_message = 'nobody' then
    raise exception 'This user is not accepting new direct messages';
  end if;

  if v_who_can_message = 'contacts' then
    select exists (
      select 1 from public.contacts
      where owner_id = target_user_id and contact_user_id = v_caller
    ) into v_is_contact;

    if not v_is_contact then
      raise exception 'This user only accepts messages from their contacts';
    end if;
  end if;

  insert into public.conversations (
    type,
    created_by,
    request_status,
    requested_by
  )
  values (
    'direct',
    v_caller,
    case when coalesce(v_target_private, false) then 'pending' else 'accepted' end,
    case when coalesce(v_target_private, false) then v_caller else null end
  )
  returning id into v_new_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  values
    (v_new_id, v_caller, 'member'),
    (v_new_id, target_user_id, 'member');

  return v_new_id;
end;
$$;

-- 4. Mask last_seen_at in search_directory_users() when show_last_seen/show_online_status is OFF
create or replace function public.search_directory_users(p_query text)
returns table (
  id uuid,
  username text,
  full_name text,
  avatar_url text,
  bio text,
  last_seen_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  is_private_account boolean
)
language plpgsql
security definer
stable
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_clean text := trim(regexp_replace(coalesce(p_query, ''), '^@+', ''));
  v_escaped text;
begin
  if v_caller is null or v_clean = '' then
    return;
  end if;

  v_escaped := replace(replace(replace(v_clean, '\', '\\'), '%', '\%'), '_', '\_');

  return query
  select
    p.id,
    p.username,
    p.full_name,
    p.avatar_url,
    case
      when coalesce(s.is_private_account, false)
        and not exists (
          select 1
          from public.conversation_members m1
          join public.conversation_members m2 on m2.conversation_id = m1.conversation_id
          join public.conversations c on c.id = m1.conversation_id
          where m1.user_id = v_caller
            and m2.user_id = p.id
            and c.type = 'direct'
            and c.request_status = 'accepted'
        )
      then ''::text
      else p.bio
    end as bio,
    case
      when coalesce(s.show_last_seen, true) and coalesce(s.show_online_status, true)
        then p.last_seen_at
      else null::timestamptz
    end as last_seen_at,
    p.created_at,
    p.updated_at,
    coalesce(s.is_private_account, false) as is_private_account
  from public.profiles p
  left join public.user_settings s on s.user_id = p.id
  where p.id <> v_caller
    and not public.is_blocked_between(p.id, v_caller)
    and (
      lower(p.username) = lower(v_clean)
      or (
        coalesce(s.allow_search_by_name, false) = true
        and p.full_name ilike '%' || v_escaped || '%' escape '\'
      )
    )
  order by
    case when lower(p.username) = lower(v_clean) then 0 else 1 end,
    p.full_name asc
  limit 25;
end;
$$;

-- 5. Trigram indexes for fast global search
create index if not exists idx_messages_content_trgm
  on public.messages using gin (content gin_trgm_ops)
  where deleted_at is null;

create index if not exists idx_buzz_posts_content_trgm
  on public.buzz_posts using gin (content gin_trgm_ops);

create index if not exists idx_conversations_title_trgm
  on public.conversations using gin (title gin_trgm_ops)
  where title is not null;

create index if not exists idx_communities_name_trgm
  on public.communities using gin (name gin_trgm_ops);

create index if not exists idx_attachments_filename_trgm
  on public.attachments using gin (file_name gin_trgm_ops);

-- 6. RLS-Safe Global Search RPC (strictly scoped to caller's authorized visibility)
create or replace function public.search_global(
  p_query text,
  p_category text default 'all',
  p_date_from timestamptz default null,
  p_sender_id uuid default null,
  p_conversation_id uuid default null,
  p_file_type text default null,
  p_limit int default 20,
  p_offset int default 0
)
returns table (
  category text,
  item_id uuid,
  title text,
  subtitle text,
  snippet text,
  avatar_url text,
  conversation_id uuid,
  created_at timestamptz,
  metadata jsonb
)
language plpgsql
security definer
stable
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_clean text := trim(regexp_replace(coalesce(p_query, ''), '^@+', ''));
  v_escaped text;
  v_cat text := lower(coalesce(p_category, 'all'));
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 50));
  v_offset int := greatest(0, coalesce(p_offset, 0));
begin
  if v_caller is null or char_length(v_clean) < 1 then
    return;
  end if;

  v_escaped := replace(replace(replace(v_clean, '\', '\\'), '%', '\%'), '_', '\_');

  return query
  with combined as (
    -- PEOPLE (uses same privacy rules as search_directory_users — never exposes email)
    select
      'people'::text as category,
      d.id as item_id,
      d.full_name as title,
      '@' || d.username as subtitle,
      coalesce(d.bio, '') as snippet,
      d.avatar_url,
      null::uuid as conversation_id,
      d.created_at,
      jsonb_build_object('username', d.username, 'is_private_account', d.is_private_account) as metadata
    from public.search_directory_users(v_clean) d
    where v_cat in ('all', 'people')

    union all

    -- CONVERSATIONS & GROUPS & CHANNELS (only conversations where caller is a member & not deleted)
    select
      case
        when c.type = 'direct' then 'conversations'
        when c.group_kind = 'channel' then 'channels'
        else 'groups'
      end::text as category,
      c.id as item_id,
      coalesce(
        c.title,
        (
          select p.full_name
          from public.conversation_members om
          join public.profiles p on p.id = om.user_id
          where om.conversation_id = c.id and om.user_id <> v_caller
          limit 1
        ),
        'Conversation'
      ) as title,
      case
        when c.type = 'direct' then 'Direct Chat'
        when c.group_kind = 'channel' then 'Channel'
        when c.group_kind = 'anonymous' then 'Anonymous Group'
        else 'Group Chat'
      end as subtitle,
      coalesce(c.last_message_preview, c.description, '') as snippet,
      c.avatar_url,
      c.id as conversation_id,
      coalesce(c.last_message_at, c.created_at) as created_at,
      jsonb_build_object('type', c.type, 'group_kind', c.group_kind, 'is_locked', cm.is_locked) as metadata
    from public.conversations c
    join public.conversation_members cm
      on cm.conversation_id = c.id and cm.user_id = v_caller
    where cm.deleted_at is null
      and cm.is_locked = false
      and (
        v_cat = 'all'
        or (v_cat = 'conversations' and c.type = 'direct')
        or (v_cat = 'groups' and c.type = 'group' and coalesce(c.group_kind, 'standard') <> 'channel')
        or (v_cat = 'channels' and c.type = 'group' and c.group_kind = 'channel')
      )
      and (
        coalesce(c.title, '') ilike '%' || v_escaped || '%' escape '\'
        or coalesce(c.description, '') ilike '%' || v_escaped || '%' escape '\'
        or (
          c.type = 'direct'
          and exists (
            select 1
            from public.conversation_members om
            join public.profiles p on p.id = om.user_id
            where om.conversation_id = c.id
              and om.user_id <> v_caller
              and (
                p.full_name ilike '%' || v_escaped || '%' escape '\'
                or p.username ilike '%' || v_escaped || '%' escape '\'
              )
          )
        )
      )

    union all

    -- MESSAGES (only non-deleted, non-locked conversations the caller belongs to)
    select
      'messages'::text as category,
      m.id as item_id,
      coalesce(c.title, sender_p.full_name, 'Message') as title,
      coalesce(sender_p.full_name, 'Member') as subtitle,
      left(m.content, 200) as snippet,
      sender_p.avatar_url,
      m.conversation_id,
      m.created_at,
      jsonb_build_object('sender_id', m.sender_id, 'message_type', m.message_type) as metadata
    from public.messages m
    join public.conversations c on c.id = m.conversation_id
    join public.conversation_members cm
      on cm.conversation_id = m.conversation_id and cm.user_id = v_caller
    left join public.profiles sender_p on sender_p.id = m.sender_id
    where v_cat in ('all', 'messages')
      and m.deleted_at is null
      and cm.deleted_at is null
      and cm.is_locked = false
      and (cm.cleared_at is null or m.created_at > cm.cleared_at)
      and not exists (
        select 1 from public.message_deletions md
        where md.message_id = m.id and md.user_id = v_caller
      )
      and not public.is_blocked_between(v_caller, m.sender_id)
      and (p_conversation_id is null or m.conversation_id = p_conversation_id)
      and (p_sender_id is null or m.sender_id = p_sender_id)
      and (p_date_from is null or m.created_at >= p_date_from)
      and m.content ilike '%' || v_escaped || '%' escape '\'

    union all

    -- COMMUNITIES (only communities the caller belongs to)
    select
      'communities'::text as category,
      com.id as item_id,
      com.name as title,
      'Community' as subtitle,
      coalesce(com.description, '') as snippet,
      com.avatar_url,
      null::uuid as conversation_id,
      com.created_at,
      jsonb_build_object('role', cmem.role) as metadata
    from public.communities com
    join public.community_members cmem
      on cmem.community_id = com.id and cmem.user_id = v_caller
    where v_cat in ('all', 'communities')
      and (
        com.name ilike '%' || v_escaped || '%' escape '\'
        or coalesce(com.description, '') ilike '%' || v_escaped || '%' escape '\'
      )

    union all

    -- BUZZ POSTS (strictly enforces can_view_buzz_post!)
    select
      'buzz'::text as category,
      bp.id as item_id,
      coalesce(ap.full_name, 'Buzz') as title,
      '@' || coalesce(ap.username, 'member') as subtitle,
      left(bp.content, 200) as snippet,
      ap.avatar_url,
      null::uuid as conversation_id,
      bp.created_at,
      jsonb_build_object('author_id', bp.author_id, 'visibility', bp.visibility) as metadata
    from public.buzz_posts bp
    join public.profiles ap on ap.id = bp.author_id
    where v_cat in ('all', 'buzz')
      and bp.parent_id is null
      and public.can_view_buzz_post(bp.author_id, bp.visibility, bp.allowed_user_ids, v_caller)
      and (p_sender_id is null or bp.author_id = p_sender_id)
      and (p_date_from is null or bp.created_at >= p_date_from)
      and bp.content ilike '%' || v_escaped || '%' escape '\'

    union all

    -- SHARED FILES & ATTACHMENTS (only unlocked conversations caller belongs to)
    select
      'files'::text as category,
      a.id as item_id,
      a.file_name as title,
      coalesce(c.title, 'Shared File') || ' · ' || a.mime_type as subtitle,
      coalesce(m.content, '') as snippet,
      null::text as avatar_url,
      a.conversation_id,
      a.created_at,
      jsonb_build_object('mime_type', a.mime_type, 'file_size', a.file_size, 'message_id', a.message_id) as metadata
    from public.attachments a
    join public.messages m on m.id = a.message_id
    join public.conversations c on c.id = a.conversation_id
    join public.conversation_members cm
      on cm.conversation_id = a.conversation_id and cm.user_id = v_caller
    where v_cat in ('all', 'files')
      and m.deleted_at is null
      and cm.deleted_at is null
      and cm.is_locked = false
      and (cm.cleared_at is null or m.created_at > cm.cleared_at)
      and (p_conversation_id is null or a.conversation_id = p_conversation_id)
      and (p_sender_id is null or a.uploader_id = p_sender_id)
      and (p_date_from is null or a.created_at >= p_date_from)
      and (
        p_file_type is null
        or p_file_type = 'all'
        or (p_file_type = 'image' and a.mime_type like 'image/%')
        or (p_file_type = 'audio' and a.mime_type like 'audio/%')
        or (p_file_type = 'video' and a.mime_type like 'video/%')
        or (p_file_type = 'document' and a.mime_type not like 'image/%' and a.mime_type not like 'audio/%' and a.mime_type not like 'video/%')
      )
      and a.file_name ilike '%' || v_escaped || '%' escape '\'
  )
  select *
  from combined
  order by created_at desc
  limit v_limit
  offset v_offset;
end;
$$;

revoke all on function public.search_global(text, text, timestamptz, uuid, uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.search_global(text, text, timestamptz, uuid, uuid, text, int, int) to authenticated;
