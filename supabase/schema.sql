-- ChatFlow PostgreSQL Schema, Indexes, Triggers, Storage & Row Level Security
-- Run this complete script in your Supabase Project SQL Editor.

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- 1. PROFILES (Public-safe profile fields only; private emails stay in auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  full_name text not null,
  avatar_url text,
  bio text not null default '',
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_private_account boolean not null default false,
  constraint username_length check (char_length(username) >= 2 and char_length(username) <= 32)
);

alter table public.profiles
  add column if not exists is_private_account boolean not null default false;
alter table public.profiles
  drop column if exists email;

create index if not exists idx_profiles_username_trgm on public.profiles using gin (username gin_trgm_ops);
create index if not exists idx_profiles_full_name_trgm on public.profiles using gin (full_name gin_trgm_ops);

-- 2. USER SETTINGS
create table if not exists public.user_settings (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  theme text not null default 'light' check (theme in ('light', 'dark', 'system', 'custom')),
  custom_theme jsonb,
  desktop_notifications boolean not null default true,
  sound_enabled boolean not null default true,
  show_online_status boolean not null default true,
  show_read_receipts boolean not null default true,
  allow_search_by_name boolean not null default false,
  show_deleted_notice boolean not null default true,
  show_forwarded_label boolean not null default true,
  anonymous_status_viewing boolean not null default false,
  allow_anonymous_status_views boolean not null default true,
  anonymous_status_name text,
  anonymous_status_avatar text,
  is_private_account boolean not null default false,
  chat_lock_pin_hash text,
  enter_to_send boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.user_settings
  add column if not exists allow_search_by_name boolean not null default false;
alter table public.user_settings
  add column if not exists show_deleted_notice boolean not null default true;
alter table public.user_settings
  add column if not exists show_forwarded_label boolean not null default true;
alter table public.user_settings
  add column if not exists anonymous_status_viewing boolean not null default false;
alter table public.user_settings
  add column if not exists allow_anonymous_status_views boolean not null default true;
alter table public.user_settings
  add column if not exists anonymous_status_name text;
alter table public.user_settings
  add column if not exists anonymous_status_avatar text;
alter table public.user_settings
  add column if not exists is_private_account boolean not null default false;
alter table public.user_settings
  add column if not exists chat_lock_pin_hash text;
alter table public.user_settings
  add column if not exists custom_theme jsonb;
alter table public.user_settings
  drop constraint if exists user_settings_theme_check;
alter table public.user_settings
  add constraint user_settings_theme_check check (theme in ('light', 'dark', 'system', 'custom'));

update public.profiles p
set is_private_account = coalesce(s.is_private_account, false)
from public.user_settings s
where s.user_id = p.id
  and p.is_private_account is distinct from coalesce(s.is_private_account, false);

-- 3. CONTACTS
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  contact_user_id uuid not null references public.profiles(id) on delete cascade,
  nickname text,
  created_at timestamptz not null default now(),
  constraint unique_owner_contact unique (owner_id, contact_user_id),
  constraint no_self_contact check (owner_id <> contact_user_id)
);

create index if not exists idx_contacts_owner on public.contacts (owner_id);

-- 4. CONVERSATIONS
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('direct', 'group')),
  title text,
  description text not null default '',
  avatar_url text,
  created_by uuid not null references public.profiles(id) on delete cascade,
  request_status text not null default 'accepted' check (request_status in ('pending', 'accepted')),
  requested_by uuid references public.profiles(id) on delete set null,
  last_message_at timestamptz not null default now(),
  last_message_preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.conversations
  add column if not exists request_status text not null default 'accepted';
alter table public.conversations
  add column if not exists requested_by uuid references public.profiles(id) on delete set null;
alter table public.conversations
  add column if not exists group_kind text not null default 'standard';
alter table public.conversations
  add column if not exists lock_anonymous_aliases boolean not null default false;
alter table public.conversations
  add column if not exists community_id uuid;
alter table public.conversations
  drop constraint if exists conversations_group_kind_check;
alter table public.conversations
  add constraint conversations_group_kind_check check (group_kind in ('standard', 'anonymous', 'channel'));

create index if not exists idx_conversations_last_msg on public.conversations (last_message_at desc);

-- 5. CONVERSATION MEMBERS
create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  is_pinned boolean not null default false,
  is_archived boolean not null default false,
  is_muted boolean not null default false,
  is_favorite boolean not null default false,
  is_locked boolean not null default false,
  cleared_at timestamptz,
  deleted_at timestamptz,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

alter table public.conversation_members
  add column if not exists is_favorite boolean not null default false;
alter table public.conversation_members
  add column if not exists is_locked boolean not null default false;
alter table public.conversation_members
  add column if not exists cleared_at timestamptz;
alter table public.conversation_members
  add column if not exists deleted_at timestamptz;
alter table public.conversation_members
  add column if not exists anonymous_alias text;
alter table public.conversation_members
  add column if not exists anonymous_avatar text;

create unique index if not exists idx_conv_members_unique_anon_alias
  on public.conversation_members (conversation_id, lower(anonymous_alias))
  where anonymous_alias is not null;

create index if not exists idx_conv_members_user on public.conversation_members (user_id);

-- 6. MESSAGES
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  reply_to_id uuid references public.messages(id) on delete set null,
  content text not null default '',
  message_type text not null default 'text' check (message_type in ('text', 'image', 'document')),
  is_forwarded boolean not null default false,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.messages
  add column if not exists is_forwarded boolean not null default false;

create index if not exists idx_messages_conv_created on public.messages (conversation_id, created_at desc);
create index if not exists idx_messages_content_trgm on public.messages using gin (content gin_trgm_ops);

-- 7. MESSAGE RECEIPTS
create table if not exists public.message_receipts (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  delivered_at timestamptz not null default now(),
  read_at timestamptz,
  primary key (message_id, user_id)
);

create index if not exists idx_receipts_message on public.message_receipts (message_id);

-- 8. MESSAGE REACTIONS (one reaction per user per message)
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  constraint unique_one_reaction_per_user unique (message_id, user_id)
);

create index if not exists idx_reactions_message on public.message_reactions (message_id);
alter table public.message_reactions replica identity full;

-- 9. ATTACHMENTS
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  file_size bigint not null check (file_size >= 0),
  mime_type text not null,
  kind text not null check (kind in ('image', 'document')),
  created_at timestamptz not null default now()
);

create index if not exists idx_attachments_conv on public.attachments (conversation_id, created_at desc);
create index if not exists idx_attachments_msg on public.attachments (message_id);

-- 10. MESSAGE DELETIONS (Delete for me)
create table if not exists public.message_deletions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  deleted_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists idx_message_deletions_user on public.message_deletions (user_id);

-- 11. USER STATUSES (24-hour WhatsApp-style status updates)
create table if not exists public.user_statuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_type text not null default 'text' check (media_type in ('text', 'image')),
  content text not null default '',
  media_url text,
  bg_color text not null default '#303D32',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index if not exists idx_user_statuses_user_expires
  on public.user_statuses (user_id, expires_at desc);

-- 12. STATUS VIEWS
create table if not exists public.status_views (
  id uuid not null default gen_random_uuid(),
  status_id uuid not null references public.user_statuses(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  is_anonymous boolean not null default false,
  anonymous_display_name text,
  anonymous_avatar text,
  viewed_at timestamptz not null default now(),
  primary key (status_id, viewer_id)
);

alter table public.status_views
  add column if not exists id uuid not null default gen_random_uuid();
alter table public.status_views
  add column if not exists is_anonymous boolean not null default false;
alter table public.status_views
  add column if not exists anonymous_display_name text;
alter table public.status_views
  add column if not exists anonymous_avatar text;

create index if not exists idx_status_views_status on public.status_views (status_id);

-- 13. BUZZ POSTS (X-style short text feed, replies & reposts)
create table if not exists public.buzz_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.buzz_posts(id) on delete cascade,
  repost_of_id uuid references public.buzz_posts(id) on delete cascade,
  content text not null default '',
  visibility text not null default 'public' check (visibility in ('public', 'connections', 'favorites', 'custom')),
  allowed_user_ids uuid[],
  audience_label text,
  created_at timestamptz not null default now(),
  constraint buzz_content_length check (char_length(content) <= 280),
  constraint buzz_content_or_repost check (
    char_length(trim(content)) > 0 or repost_of_id is not null
  )
);

alter table public.buzz_posts
  add column if not exists visibility text not null default 'public';
alter table public.buzz_posts
  add column if not exists allowed_user_ids uuid[];
alter table public.buzz_posts
  add column if not exists audience_label text;
alter table public.buzz_posts
  drop constraint if exists buzz_posts_visibility_check;
alter table public.buzz_posts
  add constraint buzz_posts_visibility_check
  check (visibility in ('public', 'connections', 'favorites', 'custom'));

create index if not exists idx_buzz_posts_feed
  on public.buzz_posts (created_at desc)
  where parent_id is null;
create index if not exists idx_buzz_posts_parent
  on public.buzz_posts (parent_id, created_at asc)
  where parent_id is not null;
create index if not exists idx_buzz_posts_author
  on public.buzz_posts (author_id, created_at desc);
create unique index if not exists idx_buzz_unique_repost
  on public.buzz_posts (author_id, repost_of_id)
  where repost_of_id is not null and content = '';

-- 14. BUZZ LIKES
create table if not exists public.buzz_likes (
  post_id uuid not null references public.buzz_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists idx_buzz_likes_post on public.buzz_likes (post_id);

-- 15. CUSTOM CHAT LISTS (WhatsApp-style lists like Work, Family, Friends)
create table if not exists public.chat_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  constraint chat_list_name_length check (char_length(trim(name)) >= 1 and char_length(trim(name)) <= 32),
  constraint unique_user_chat_list unique (user_id, name)
);

create index if not exists idx_chat_lists_user on public.chat_lists (user_id, created_at asc);

-- 16. CHAT LIST ITEMS
create table if not exists public.chat_list_items (
  list_id uuid not null references public.chat_lists(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (list_id, conversation_id)
);

create index if not exists idx_chat_list_items_conv on public.chat_list_items (conversation_id);

-- 17. USER BLOCKS
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint no_self_block check (blocker_id <> blocked_id)
);

create index if not exists idx_user_blocks_blocked on public.user_blocks (blocked_id);

-- Ensure Realtime DELETE events include conversation_id for filtered listeners
alter table public.messages replica identity full;

-- SECURITY DEFINER HELPERS (Prevent recursive RLS)
create or replace function public.is_conversation_member(p_conversation_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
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
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_members
    where conversation_id = p_conversation_id
      and user_id = p_user_id
      and role = 'admin'
  );
$$;

-- ACCOUNT PRIVACY HELPER & SYNC TRIGGER
create or replace function public.is_account_private(p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select coalesce(
    (select s.is_private_account from public.user_settings s where s.user_id = p_user_id),
    false
  );
$$;

create or replace function public.is_blocked_between(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.user_blocks
    where (blocker_id = p_user_a and blocked_id = p_user_b)
       or (blocker_id = p_user_b and blocked_id = p_user_a)
  );
$$;

create or replace function public.can_view_user_content(p_author_id uuid, p_viewer_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select
    p_author_id = p_viewer_id
    or (
      not public.is_blocked_between(p_author_id, p_viewer_id)
      and (
        not public.is_account_private(p_author_id)
        or exists (
          select 1
          from public.conversation_members m1
          join public.conversation_members m2 on m2.conversation_id = m1.conversation_id
          join public.conversations c on c.id = m1.conversation_id
          where m1.user_id = p_viewer_id
            and m2.user_id = p_author_id
            and c.request_status = 'accepted'
        )
      )
    );
$$;

create or replace function public.sync_account_privacy_from_settings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set is_private_account = coalesce(new.is_private_account, false),
      updated_at = now()
  where id = new.user_id
    and is_private_account is distinct from coalesce(new.is_private_account, false);

  -- Switching from Private -> Public auto-accepts all pending incoming chat requests
  if tg_op = 'UPDATE'
     and coalesce(old.is_private_account, false) = true
     and coalesce(new.is_private_account, false) = false then
    update public.conversations c
    set request_status = 'accepted',
        updated_at = now()
    where c.type = 'direct'
      and c.request_status = 'pending'
      and c.requested_by is distinct from new.user_id
      and exists (
        select 1
        from public.conversation_members cm
        where cm.conversation_id = c.id
          and cm.user_id = new.user_id
      );
  end if;

  return new;
end;
$$;

drop trigger if exists on_user_settings_privacy_sync on public.user_settings;
create trigger on_user_settings_privacy_sync
  after insert or update of is_private_account on public.user_settings
  for each row execute procedure public.sync_account_privacy_from_settings();

-- ATOMIC CONVERSATION CREATION RPCS
create or replace function public.create_direct_conversation(target_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_existing_id uuid;
  v_new_id uuid;
  v_is_trusted boolean;
  v_target_is_private boolean;
  v_status text;
  v_requested_by uuid;
  v_preview text;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;
  if target_user_id is null or target_user_id = v_caller then
    raise exception 'Invalid target user';
  end if;

  select c.id into v_existing_id
  from public.conversations c
  join public.conversation_members m1 on m1.conversation_id = c.id and m1.user_id = v_caller
  join public.conversation_members m2 on m2.conversation_id = c.id and m2.user_id = target_user_id
  where c.type = 'direct'
  limit 1;

  if v_existing_id is not null then
    -- Restore thread for caller if they previously deleted it for themselves
    update public.conversation_members
    set deleted_at = null
    where conversation_id = v_existing_id
      and user_id = v_caller
      and deleted_at is not null;
    return v_existing_id;
  end if;

  -- Check if target account is Private (default false = Public)
  v_target_is_private := public.is_account_private(target_user_id);

  -- Auto-accept if target account is Public, OR target already saved caller in their contacts
  select exists (
    select 1
    from public.contacts
    where owner_id = target_user_id
      and contact_user_id = v_caller
  ) into v_is_trusted;

  if (not v_target_is_private) or v_is_trusted then
    v_status := 'accepted';
    v_requested_by := null;
    v_preview := null;
  else
    v_status := 'pending';
    v_requested_by := v_caller;
    v_preview := 'Sent a chat request';
  end if;

  insert into public.conversations (type, created_by, request_status, requested_by, last_message_preview)
  values ('direct', v_caller, v_status, v_requested_by, v_preview)
  returning id into v_new_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  values
    (v_new_id, v_caller, 'member'),
    (v_new_id, target_user_id, 'member');

  return v_new_id;
end;
$$;

-- MESSAGE REQUEST HELPERS & RPCS
create or replace function public.can_send_message_in_conversation(
  p_conversation_id uuid,
  p_user_id uuid,
  p_message_type text
)
returns boolean
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_status text;
  v_type text;
  v_group_kind text;
  v_requested_by uuid;
  v_other_user_id uuid;
  v_existing_count integer;
begin
  if not public.is_conversation_member(p_conversation_id, p_user_id) then
    return false;
  end if;

  select c.request_status, c.requested_by, c.type, coalesce(c.group_kind, 'standard')
  into v_status, v_requested_by, v_type, v_group_kind
  from public.conversations c
  where c.id = p_conversation_id;

  -- Channel enforcement: only admins can broadcast messages in channels
  if v_type = 'group' and v_group_kind = 'channel' then
    return public.is_conversation_admin(p_conversation_id, p_user_id);
  end if;

  -- Block enforcement for direct conversations
  if v_type = 'direct' then
    select cm.user_id
    into v_other_user_id
    from public.conversation_members cm
    where cm.conversation_id = p_conversation_id
      and cm.user_id <> p_user_id
    limit 1;

    if v_other_user_id is not null and public.is_blocked_between(p_user_id, v_other_user_id) then
      return false;
    end if;
  end if;

  if v_status is null or v_status = 'accepted' then
    return true;
  end if;

  -- While pending, only the requester can send 1 initial text invite message
  if v_status = 'pending'
     and v_requested_by = p_user_id
     and coalesce(p_message_type, 'text') = 'text' then
    select count(*)
    into v_existing_count
    from public.messages m
    where m.conversation_id = p_conversation_id
      and m.deleted_at is null;
    return v_existing_count = 0;
  end if;

  return false;
end;
$$;

create or replace function public.accept_conversation_request(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_conv record;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  select id, request_status, requested_by
  into v_conv
  from public.conversations
  where id = p_conversation_id;

  if v_conv.id is null or not public.is_conversation_member(p_conversation_id, v_caller) then
    raise exception 'Conversation not found';
  end if;

  if v_conv.request_status <> 'pending' then
    return;
  end if;

  if v_conv.requested_by = v_caller then
    raise exception 'Only the recipient can accept a message request';
  end if;

  update public.conversations
  set request_status = 'accepted',
      updated_at = now()
  where id = p_conversation_id;
end;
$$;

create or replace function public.decline_conversation_request(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_conv record;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  select id, request_status
  into v_conv
  from public.conversations
  where id = p_conversation_id;

  if v_conv.id is null or not public.is_conversation_member(p_conversation_id, v_caller) then
    raise exception 'Conversation not found';
  end if;

  if v_conv.request_status <> 'pending' then
    raise exception 'Only pending requests can be declined or cancelled';
  end if;

  delete from public.conversations
  where id = p_conversation_id;
end;
$$;

create or replace function public.guard_conversation_request_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.request_status = 'pending' and new.request_status is distinct from old.request_status then
    if auth.uid() is not null and old.requested_by = auth.uid() then
      raise exception 'Only the recipient can accept a message request';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists on_conversation_request_guard on public.conversations;
create trigger on_conversation_request_guard
  before update on public.conversations
  for each row execute procedure public.guard_conversation_request_status();

create or replace function public.create_group_conversation(
  p_title text,
  p_description text default '',
  p_member_ids uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_conv_id uuid;
  v_uid uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;
  if p_title is null or char_length(trim(p_title)) < 1 then
    raise exception 'Group title is required';
  end if;

  insert into public.conversations (type, title, description, created_by)
  values ('group', trim(p_title), coalesce(trim(p_description), ''), v_caller)
  returning id into v_conv_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_conv_id, v_caller, 'admin');

  foreach v_uid in array coalesce(p_member_ids, '{}')
  loop
    if v_uid is not null and v_uid <> v_caller then
      insert into public.conversation_members (conversation_id, user_id, role)
      values (v_conv_id, v_uid, 'member')
      on conflict (conversation_id, user_id) do nothing;
    end if;
  end loop;

  return v_conv_id;
end;
$$;

-- AUTH USER BOOTSTRAP TRIGGER
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_base_username text;
  v_username text;
  v_full_name text;
begin
  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1));
  v_base_username := lower(regexp_replace(coalesce(nullif(trim(new.raw_user_meta_data ->> 'username'), ''), split_part(new.email, '@', 1)), '[^a-zA-Z0-9_]', '', 'g'));
  if char_length(v_base_username) < 2 then
    v_base_username := 'user_' || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;
  v_username := v_base_username;

  if exists (select 1 from public.profiles where username = v_username) then
    v_username := substr(v_base_username, 1, 24) || '_' || substr(replace(new.id::text, '-', ''), 1, 5);
  end if;

  insert into public.profiles (id, username, full_name)
  values (new.id, v_username, v_full_name)
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- CONVERSATION LAST MESSAGE TRIGGER
create or replace function public.sync_conversation_last_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_preview text;
begin
  if new.deleted_at is not null then
    v_preview := 'Message deleted';
  elsif new.message_type = 'image' then
    v_preview := coalesce(nullif(trim(new.content), ''), 'Shared an image');
  elsif new.message_type = 'document' then
    v_preview := coalesce(nullif(trim(new.content), ''), 'Shared a document');
  else
    v_preview := left(new.content, 120);
  end if;

  update public.conversations
  set last_message_at = greatest(last_message_at, new.created_at),
      last_message_preview = v_preview,
      updated_at = now()
  where id = new.conversation_id;

  -- Revive a direct chat that a member previously deleted for themselves when a new message arrives
  if tg_op = 'INSERT' then
    update public.conversation_members
    set deleted_at = null
    where conversation_id = new.conversation_id
      and deleted_at is not null;
  end if;

  return new;
end;
$$;

drop trigger if exists on_message_sync_conversation on public.messages;
create trigger on_message_sync_conversation
  after insert or update of content, deleted_at on public.messages
  for each row execute procedure public.sync_conversation_last_message();

-- RE-SYNC CONVERSATION PREVIEW AFTER SILENT HARD DELETE
create or replace function public.resync_conversation_after_message_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_latest record;
  v_preview text;
begin
  select m.content, m.message_type, m.deleted_at, m.created_at
  into v_latest
  from public.messages m
  where m.conversation_id = old.conversation_id
  order by m.created_at desc
  limit 1;

  if v_latest is null then
    update public.conversations
    set last_message_preview = null,
        updated_at = now()
    where id = old.conversation_id;
  else
    if v_latest.deleted_at is not null then
      v_preview := 'Message deleted';
    elsif v_latest.message_type = 'image' then
      v_preview := coalesce(nullif(trim(v_latest.content), ''), 'Shared an image');
    elsif v_latest.message_type = 'document' then
      v_preview := coalesce(nullif(trim(v_latest.content), ''), 'Shared a document');
    else
      v_preview := left(v_latest.content, 120);
    end if;

    update public.conversations
    set last_message_at = v_latest.created_at,
        last_message_preview = v_preview,
        updated_at = now()
    where id = old.conversation_id;
  end if;

  return old;
end;
$$;

drop trigger if exists on_message_delete_resync_conversation on public.messages;
create trigger on_message_delete_resync_conversation
  after delete on public.messages
  for each row execute procedure public.resync_conversation_after_message_delete();

-- MARK ALL UNDELIVERED ACCEPTED CONVERSATION MESSAGES AS DELIVERED FOR CALLER
create or replace function public.mark_pending_messages_delivered()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_inserted integer := 0;
begin
  if v_caller is null then
    return 0;
  end if;

  insert into public.message_receipts (message_id, user_id, delivered_at, read_at)
  select m.id, v_caller, now(), null
  from public.messages m
  join public.conversation_members cm
    on cm.conversation_id = m.conversation_id
   and cm.user_id = v_caller
  join public.conversations c
    on c.id = m.conversation_id
  where m.sender_id <> v_caller
    and m.deleted_at is null
    and c.request_status = 'accepted'
    and not exists (
      select 1
      from public.message_receipts r
      where r.message_id = m.id
        and r.user_id = v_caller
    )
  on conflict (message_id, user_id) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

-- ENABLE ROW LEVEL SECURITY
alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.contacts enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_receipts enable row level security;
alter table public.message_reactions enable row level security;
alter table public.attachments enable row level security;
alter table public.message_deletions enable row level security;
alter table public.user_statuses enable row level security;
alter table public.status_views enable row level security;
alter table public.buzz_posts enable row level security;
alter table public.buzz_likes enable row level security;
alter table public.chat_lists enable row level security;
alter table public.chat_list_items enable row level security;
alter table public.user_blocks enable row level security;

-- PROFILES POLICIES
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- USER SETTINGS POLICIES
drop policy if exists "settings_select_own" on public.user_settings;
create policy "settings_select_own"
  on public.user_settings for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "settings_insert_own" on public.user_settings;
create policy "settings_insert_own"
  on public.user_settings for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "settings_update_own" on public.user_settings;
create policy "settings_update_own"
  on public.user_settings for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- CONTACTS POLICIES
drop policy if exists "contacts_select_own" on public.contacts;
create policy "contacts_select_own"
  on public.contacts for select
  to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "contacts_insert_own" on public.contacts;
create policy "contacts_insert_own"
  on public.contacts for insert
  to authenticated
  with check (auth.uid() = owner_id);

drop policy if exists "contacts_update_own" on public.contacts;
create policy "contacts_update_own"
  on public.contacts for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "contacts_delete_own" on public.contacts;
create policy "contacts_delete_own"
  on public.contacts for delete
  to authenticated
  using (auth.uid() = owner_id);

-- CONVERSATIONS POLICIES
drop policy if exists "conversations_select_member" on public.conversations;
create policy "conversations_select_member"
  on public.conversations for select
  to authenticated
  using (public.is_conversation_member(id, auth.uid()));

drop policy if exists "conversations_insert_creator" on public.conversations;
create policy "conversations_insert_creator"
  on public.conversations for insert
  to authenticated
  with check (auth.uid() = created_by);

drop policy if exists "conversations_update_admin_or_dm" on public.conversations;
create policy "conversations_update_admin_or_dm"
  on public.conversations for update
  to authenticated
  using (
    (type = 'group' and public.is_conversation_admin(id, auth.uid()))
    or (type = 'direct' and public.is_conversation_member(id, auth.uid()))
  );

drop policy if exists "conversations_delete_permitted" on public.conversations;
create policy "conversations_delete_permitted"
  on public.conversations for delete
  to authenticated
  using (
    (type = 'group' and public.is_conversation_admin(id, auth.uid()))
    or (type = 'direct' and public.is_conversation_member(id, auth.uid()))
  );

-- CONVERSATION MEMBERS POLICIES
drop policy if exists "members_select_member" on public.conversation_members;
create policy "members_select_member"
  on public.conversation_members for select
  to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()));

drop policy if exists "members_insert_admin" on public.conversation_members;
create policy "members_insert_admin"
  on public.conversation_members for insert
  to authenticated
  with check (public.is_conversation_admin(conversation_id, auth.uid()));

drop policy if exists "members_update_self_or_admin" on public.conversation_members;
create policy "members_update_self_or_admin"
  on public.conversation_members for update
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_conversation_admin(conversation_id, auth.uid())
  )
  with check (
    user_id = auth.uid()
    or public.is_conversation_admin(conversation_id, auth.uid())
  );

create or replace function public.prevent_non_admin_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role
     and not public.is_conversation_admin(old.conversation_id, auth.uid()) then
    raise exception 'Only group admins can change participant roles';
  end if;
  return new;
end;
$$;

drop trigger if exists on_member_role_guard on public.conversation_members;
create trigger on_member_role_guard
  before update on public.conversation_members
  for each row execute procedure public.prevent_non_admin_role_change();

drop policy if exists "members_delete_self_or_admin" on public.conversation_members;
create policy "members_delete_self_or_admin"
  on public.conversation_members for delete
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_conversation_admin(conversation_id, auth.uid())
  );

-- MESSAGES POLICIES
drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member"
  on public.messages for select
  to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()));

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and public.can_send_message_in_conversation(conversation_id, auth.uid(), message_type)
  );

drop policy if exists "messages_update_sender" on public.messages;
create policy "messages_update_sender"
  on public.messages for update
  to authenticated
  using (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
  )
  with check (sender_id = auth.uid());

drop policy if exists "messages_delete_sender" on public.messages;
create policy "messages_delete_sender"
  on public.messages for delete
  to authenticated
  using (
    sender_id = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
  );

-- MESSAGE DELETIONS POLICIES (Delete for me)
drop policy if exists "message_deletions_select_own" on public.message_deletions;
create policy "message_deletions_select_own"
  on public.message_deletions for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "message_deletions_insert_own" on public.message_deletions;
create policy "message_deletions_insert_own"
  on public.message_deletions for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id
        and public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

drop policy if exists "message_deletions_delete_own" on public.message_deletions;
create policy "message_deletions_delete_own"
  on public.message_deletions for delete
  to authenticated
  using (user_id = auth.uid());

-- USER STATUSES POLICIES (Visible to self, everyone if author is Public, or accepted DIRECT conversation partners if Private)
-- Matches record_status_view() audience enforcement exactly.
drop policy if exists "statuses_select_connected" on public.user_statuses;
create policy "statuses_select_connected"
  on public.user_statuses for select
  to authenticated
  using (
    expires_at > now()
    and (
      user_id = auth.uid()
      or (
        not public.is_blocked_between(user_statuses.user_id, auth.uid())
        and (
          not public.is_account_private(user_statuses.user_id)
          or exists (
            select 1
            from public.conversation_members m1
            join public.conversation_members m2
              on m2.conversation_id = m1.conversation_id
            join public.conversations c
              on c.id = m1.conversation_id
            where m1.user_id = auth.uid()
              and m2.user_id = user_statuses.user_id
              and c.type = 'direct'
              and c.request_status = 'accepted'
          )
        )
      )
    )
  );

drop policy if exists "statuses_insert_own" on public.user_statuses;
create policy "statuses_insert_own"
  on public.user_statuses for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "statuses_delete_own" on public.user_statuses;
create policy "statuses_delete_own"
  on public.user_statuses for delete
  to authenticated
  using (user_id = auth.uid());

-- STATUS VIEWS POLICIES (Strict identity isolation: owners read masked views via get_my_status_views RPC)
drop policy if exists "status_views_select_owner_or_self" on public.status_views;
create policy "status_views_select_owner_or_self"
  on public.status_views for select
  to authenticated
  using (viewer_id = auth.uid());

-- Direct inserts/updates/deletes on status_views are forbidden for clients.
-- All view records MUST be created through the SECURITY DEFINER RPC record_status_view()
-- so the database enforces anonymous preferences, owner permissions, snapshots, and viewed_at.
drop policy if exists "status_views_insert_own" on public.status_views;
drop policy if exists "status_views_update_own" on public.status_views;
drop policy if exists "status_views_delete_own" on public.status_views;

-- ANONYMOUS STATUS VIEWING RPCS
create or replace function public.get_status_anonymous_permissions(p_author_ids uuid[])
returns table (
  user_id uuid,
  allow_anonymous_status_views boolean
)
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select
    p.id as user_id,
    coalesce(s.allow_anonymous_status_views, true) as allow_anonymous_status_views
  from public.profiles p
  left join public.user_settings s on s.user_id = p.id
  where p.id = any(coalesce(p_author_ids, '{}'))
    and auth.uid() is not null
    and not public.is_blocked_between(p.id, auth.uid());
$$;

create or replace function public.get_my_status_views(p_status_ids uuid[])
returns table (
  view_id uuid,
  status_id uuid,
  viewed_at timestamptz,
  is_anonymous boolean,
  viewer_id uuid,
  display_name text,
  username text,
  avatar_url text,
  anonymous_avatar text
)
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select
    sv.id as view_id,
    sv.status_id,
    sv.viewed_at,
    sv.is_anonymous,
    case when sv.is_anonymous then null else sv.viewer_id end as viewer_id,
    case
      when sv.is_anonymous then coalesce(nullif(trim(sv.anonymous_display_name), ''), 'Anonymous Viewer')
      else coalesce(p.full_name, 'BuzzChat User')
    end as display_name,
    case when sv.is_anonymous then null else p.username end as username,
    case when sv.is_anonymous then null else p.avatar_url end as avatar_url,
    case when sv.is_anonymous then sv.anonymous_avatar else null end as anonymous_avatar
  from public.status_views sv
  join public.user_statuses s on s.id = sv.status_id
  left join public.profiles p on p.id = sv.viewer_id
  where s.user_id = auth.uid()
    and sv.viewer_id <> auth.uid()
    and sv.status_id = any(coalesce(p_status_ids, '{}'))
  order by sv.viewed_at desc;
$$;

drop function if exists public.record_status_view(uuid, boolean);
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

  -- Own status does not create a viewer record
  if v_status.user_id = v_caller then
    return jsonb_build_object('status', 'own_status');
  end if;

  -- Enforce block & privacy audience rules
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

  -- Preserve historical view record untouched if already viewed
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

  -- Owner disallowed anonymous viewing: block without revealing viewer identity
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

  return jsonb_build_object(
    'status', 'recorded',
    'is_anonymous', v_use_anon
  );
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
set search_path = public
as $$
declare
  v_vis text := coalesce(p_visibility, 'public');
begin
  if p_viewer_id is null then
    return false;
  end if;
  if p_author_id = p_viewer_id then
    return true;
  end if;
  if public.is_blocked_between(p_author_id, p_viewer_id) then
    return false;
  end if;
  if v_vis = 'public' then
    return true;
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
        and c.request_status = 'accepted'
    );
  end if;
  -- 'connections'
  return exists (
    select 1
    from public.conversation_members m1
    join public.conversation_members m2 on m2.conversation_id = m1.conversation_id
    join public.conversations c on c.id = m1.conversation_id
    where m1.user_id = p_viewer_id
      and m2.user_id = p_author_id
      and c.request_status = 'accepted'
  );
end;
$$;

-- BUZZ POSTS POLICIES (Per-post audience: public, connections, favorites, custom controlled list)
drop policy if exists "buzz_posts_select_visible" on public.buzz_posts;
create policy "buzz_posts_select_visible"
  on public.buzz_posts for select
  to authenticated
  using (public.can_view_buzz_post(author_id, visibility, allowed_user_ids, auth.uid()));

drop policy if exists "buzz_posts_insert_own" on public.buzz_posts;
create policy "buzz_posts_insert_own"
  on public.buzz_posts for insert
  to authenticated
  with check (author_id = auth.uid());

drop policy if exists "buzz_posts_delete_own" on public.buzz_posts;
create policy "buzz_posts_delete_own"
  on public.buzz_posts for delete
  to authenticated
  using (author_id = auth.uid());

-- BUZZ LIKES POLICIES
drop policy if exists "buzz_likes_select_visible" on public.buzz_likes;
create policy "buzz_likes_select_visible"
  on public.buzz_likes for select
  to authenticated
  using (
    exists (
      select 1 from public.buzz_posts p
      where p.id = post_id
        and public.can_view_buzz_post(p.author_id, p.visibility, p.allowed_user_ids, auth.uid())
    )
  );

drop policy if exists "buzz_likes_insert_own" on public.buzz_likes;
create policy "buzz_likes_insert_own"
  on public.buzz_likes for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "buzz_likes_delete_own" on public.buzz_likes;
create policy "buzz_likes_delete_own"
  on public.buzz_likes for delete
  to authenticated
  using (user_id = auth.uid());

-- CHAT LISTS POLICIES
drop policy if exists "chat_lists_select_own" on public.chat_lists;
create policy "chat_lists_select_own"
  on public.chat_lists for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "chat_lists_insert_own" on public.chat_lists;
create policy "chat_lists_insert_own"
  on public.chat_lists for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "chat_lists_update_own" on public.chat_lists;
create policy "chat_lists_update_own"
  on public.chat_lists for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "chat_lists_delete_own" on public.chat_lists;
create policy "chat_lists_delete_own"
  on public.chat_lists for delete
  to authenticated
  using (user_id = auth.uid());

-- CHAT LIST ITEMS POLICIES
drop policy if exists "chat_list_items_select_own" on public.chat_list_items;
create policy "chat_list_items_select_own"
  on public.chat_list_items for select
  to authenticated
  using (
    exists (
      select 1 from public.chat_lists l
      where l.id = list_id and l.user_id = auth.uid()
    )
  );

drop policy if exists "chat_list_items_insert_own" on public.chat_list_items;
create policy "chat_list_items_insert_own"
  on public.chat_list_items for insert
  to authenticated
  with check (
    public.is_conversation_member(conversation_id, auth.uid())
    and exists (
      select 1 from public.chat_lists l
      where l.id = list_id and l.user_id = auth.uid()
    )
  );

drop policy if exists "chat_list_items_delete_own" on public.chat_list_items;
create policy "chat_list_items_delete_own"
  on public.chat_list_items for delete
  to authenticated
  using (
    exists (
      select 1 from public.chat_lists l
      where l.id = list_id and l.user_id = auth.uid()
    )
  );

-- USER BLOCKS POLICIES
drop policy if exists "user_blocks_select_own" on public.user_blocks;
create policy "user_blocks_select_own"
  on public.user_blocks for select
  to authenticated
  using (blocker_id = auth.uid());

drop policy if exists "user_blocks_insert_own" on public.user_blocks;
create policy "user_blocks_insert_own"
  on public.user_blocks for insert
  to authenticated
  with check (blocker_id = auth.uid());

drop policy if exists "user_blocks_delete_own" on public.user_blocks;
create policy "user_blocks_delete_own"
  on public.user_blocks for delete
  to authenticated
  using (blocker_id = auth.uid());

-- MESSAGE RECEIPTS POLICIES
drop policy if exists "receipts_select_member" on public.message_receipts;
create policy "receipts_select_member"
  on public.message_receipts for select
  to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id
        and public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

drop policy if exists "receipts_upsert_own" on public.message_receipts;
create policy "receipts_upsert_own"
  on public.message_receipts for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id
        and public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

drop policy if exists "receipts_update_own" on public.message_receipts;
create policy "receipts_update_own"
  on public.message_receipts for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- MESSAGE REACTIONS POLICIES
drop policy if exists "reactions_select_member" on public.message_reactions;
create policy "reactions_select_member"
  on public.message_reactions for select
  to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id
        and public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

drop policy if exists "reactions_insert_member" on public.message_reactions;
create policy "reactions_insert_member"
  on public.message_reactions for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id
        and public.is_conversation_member(m.conversation_id, auth.uid())
    )
  );

drop policy if exists "reactions_delete_own" on public.message_reactions;
create policy "reactions_delete_own"
  on public.message_reactions for delete
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "reactions_update_own" on public.message_reactions;
create policy "reactions_update_own"
  on public.message_reactions for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ATTACHMENTS POLICIES
drop policy if exists "attachments_select_member" on public.attachments;
create policy "attachments_select_member"
  on public.attachments for select
  to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()));

drop policy if exists "attachments_insert_member" on public.attachments;
create policy "attachments_insert_member"
  on public.attachments for insert
  to authenticated
  with check (
    uploader_id = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and c.request_status = 'accepted'
    )
  );

-- REALTIME PUBLICATION
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
end $$;

-- PINNED MESSAGES & POLLS (Pinning + Interactive Polls & Voting)
create table if not exists public.pinned_messages (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  message_id uuid not null references public.messages(id) on delete cascade,
  pinned_by uuid not null references public.profiles(id) on delete cascade,
  pinned_at timestamptz not null default now(),
  primary key (conversation_id, message_id)
);

create index if not exists idx_pinned_messages_conv
  on public.pinned_messages (conversation_id, pinned_at desc);

alter table public.pinned_messages enable row level security;
alter table public.pinned_messages replica identity full;

drop policy if exists "pinned_messages_select_member" on public.pinned_messages;
create policy "pinned_messages_select_member"
  on public.pinned_messages for select
  to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()));

drop policy if exists "pinned_messages_insert_member" on public.pinned_messages;
create policy "pinned_messages_insert_member"
  on public.pinned_messages for insert
  to authenticated
  with check (
    pinned_by = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
  );

drop policy if exists "pinned_messages_delete_member" on public.pinned_messages;
create policy "pinned_messages_delete_member"
  on public.pinned_messages for delete
  to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()));

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  message_id uuid unique not null references public.messages(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  question text not null check (char_length(trim(question)) >= 1 and char_length(question) <= 240),
  allow_multiple boolean not null default false,
  is_closed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_polls_conversation on public.polls (conversation_id);
create index if not exists idx_polls_message on public.polls (message_id);

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  label text not null check (char_length(trim(label)) >= 1 and char_length(label) <= 120),
  position int not null default 0
);

create index if not exists idx_poll_options_poll on public.poll_options (poll_id, position asc);

create table if not exists public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  option_id uuid not null references public.poll_options(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint unique_poll_option_user unique (poll_id, option_id, user_id)
);

create index if not exists idx_poll_votes_poll on public.poll_votes (poll_id);
create index if not exists idx_poll_votes_option on public.poll_votes (option_id);

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.polls replica identity full;
alter table public.poll_votes replica identity full;

drop policy if exists "polls_select_member" on public.polls;
create policy "polls_select_member"
  on public.polls for select
  to authenticated
  using (public.is_conversation_member(conversation_id, auth.uid()));

drop policy if exists "polls_insert_member" on public.polls;
create policy "polls_insert_member"
  on public.polls for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and public.is_conversation_member(conversation_id, auth.uid())
  );

drop policy if exists "polls_update_creator" on public.polls;
create policy "polls_update_creator"
  on public.polls for update
  to authenticated
  using (
    created_by = auth.uid()
    or public.is_conversation_admin(conversation_id, auth.uid())
  )
  with check (
    created_by = auth.uid()
    or public.is_conversation_admin(conversation_id, auth.uid())
  );

drop policy if exists "poll_options_select_member" on public.poll_options;
create policy "poll_options_select_member"
  on public.poll_options for select
  to authenticated
  using (
    exists (
      select 1 from public.polls p
      where p.id = poll_id
        and public.is_conversation_member(p.conversation_id, auth.uid())
    )
  );

drop policy if exists "poll_options_insert_creator" on public.poll_options;
create policy "poll_options_insert_creator"
  on public.poll_options for insert
  to authenticated
  with check (
    exists (
      select 1 from public.polls p
      where p.id = poll_id
        and p.created_by = auth.uid()
    )
  );

drop policy if exists "poll_votes_select_member" on public.poll_votes;
create policy "poll_votes_select_member"
  on public.poll_votes for select
  to authenticated
  using (
    exists (
      select 1 from public.polls p
      where p.id = poll_id
        and public.is_conversation_member(p.conversation_id, auth.uid())
    )
  );

drop policy if exists "poll_votes_insert_member" on public.poll_votes;
create policy "poll_votes_insert_member"
  on public.poll_votes for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.polls p
      where p.id = poll_id
        and p.is_closed = false
        and public.is_conversation_member(p.conversation_id, auth.uid())
    )
  );

drop policy if exists "poll_votes_delete_own" on public.poll_votes;
create policy "poll_votes_delete_own"
  on public.poll_votes for delete
  to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.polls p
      where p.id = poll_id
        and p.is_closed = false
    )
  );

do $$
begin
  alter publication supabase_realtime add table public.pinned_messages;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.polls;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.poll_votes;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.message_receipts;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.message_reactions;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.conversations;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.conversation_members;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.user_statuses;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.status_views;
exception when duplicate_object then null;
end $$;

-- STORAGE BUCKETS & POLICIES
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('chat-attachments', 'chat-attachments', false)
on conflict (id) do nothing;

drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'avatars');

drop policy if exists "avatars_authenticated_insert" on storage.objects;
create policy "avatars_authenticated_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (
        case
          when (storage.foldername(name))[1] ~ '^group_[0-9a-fA-F-]{36}$'
          then public.is_conversation_admin(
            replace((storage.foldername(name))[1], 'group_', '')::uuid,
            auth.uid()
          )
          else false
        end
      )
    )
  );

drop policy if exists "avatars_authenticated_update" on storage.objects;
create policy "avatars_authenticated_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (
        case
          when (storage.foldername(name))[1] ~ '^group_[0-9a-fA-F-]{36}$'
          then public.is_conversation_admin(
            replace((storage.foldername(name))[1], 'group_', '')::uuid,
            auth.uid()
          )
          else false
        end
      )
    )
  );

drop policy if exists "chat_attachments_member_read" on storage.objects;
create policy "chat_attachments_member_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'chat-attachments'
    and public.is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

drop policy if exists "chat_attachments_member_insert" on storage.objects;
create policy "chat_attachments_member_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-attachments'
    and public.is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
  );

-- SAFE USERNAME AVAILABILITY CHECK FOR SIGN-UP
create or replace function public.is_username_available(p_username text)
returns boolean
language sql
security definer
stable
set search_path = pg_catalog, public
as $$
  select not exists (
    select 1
    from public.profiles
    where lower(username) = lower(trim(p_username))
  );
$$;

-- SERVER-ONLY RESOLVE LOGIN EMAIL BY USERNAME (Restricted exclusively to service_role; never callable from browser)
create or replace function public.resolve_login_email(p_identifier text)
returns text
language sql
security definer
stable
set search_path = pg_catalog, public, auth
as $$
  select u.email
  from public.profiles p
  join auth.users u on u.id = p.id
  where lower(p.username) = lower(trim(regexp_replace(coalesce(p_identifier, ''), '^@+', '')))
  limit 1;
$$;

-- PRIVACY-AWARE DIRECTORY SEARCH (Returns approved public profile fields only — never email)
-- Matches exact @username, or partial full_name only when the target user opted in via user_settings.allow_search_by_name.
drop function if exists public.search_directory_users(text);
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
    p.last_seen_at,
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

-- COMMUNITIES, CHANNELS & ANONYMOUS GROUPS
create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 1 and char_length(name) <= 100),
  description text not null default '',
  avatar_url text,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_members (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create index if not exists idx_community_members_user on public.community_members (user_id);
create index if not exists idx_conversations_community on public.conversations (community_id);

do $$
begin
  alter table public.conversations
    add constraint conversations_community_id_fkey
    foreign key (community_id) references public.communities(id) on delete set null;
exception when duplicate_object then null;
end $$;

create or replace function public.is_community_member(p_community_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.community_members
    where community_id = p_community_id and user_id = p_user_id
  );
$$;

create or replace function public.is_community_admin(p_community_id uuid, p_user_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.community_members
    where community_id = p_community_id and user_id = p_user_id and role = 'admin'
  );
$$;

alter table public.communities enable row level security;
alter table public.community_members enable row level security;

drop policy if exists "communities_select_member" on public.communities;
create policy "communities_select_member"
  on public.communities for select to authenticated
  using (public.is_community_member(id, auth.uid()));

drop policy if exists "communities_insert_authenticated" on public.communities;
create policy "communities_insert_authenticated"
  on public.communities for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "communities_update_admin" on public.communities;
create policy "communities_update_admin"
  on public.communities for update to authenticated
  using (public.is_community_admin(id, auth.uid()))
  with check (public.is_community_admin(id, auth.uid()));

drop policy if exists "communities_delete_admin" on public.communities;
create policy "communities_delete_admin"
  on public.communities for delete to authenticated
  using (public.is_community_admin(id, auth.uid()));

drop policy if exists "community_members_select_member" on public.community_members;
create policy "community_members_select_member"
  on public.community_members for select to authenticated
  using (public.is_community_member(community_id, auth.uid()));

drop policy if exists "community_members_insert_admin" on public.community_members;
create policy "community_members_insert_admin"
  on public.community_members for insert to authenticated
  with check (public.is_community_admin(community_id, auth.uid()));

drop policy if exists "community_members_delete_self_or_admin" on public.community_members;
create policy "community_members_delete_self_or_admin"
  on public.community_members for delete to authenticated
  using (user_id = auth.uid() or public.is_community_admin(community_id, auth.uid()));

create or replace function public.create_space_conversation(
  p_title text,
  p_description text default '',
  p_member_ids uuid[] default '{}',
  p_group_kind text default 'standard',
  p_lock_anonymous_aliases boolean default false,
  p_community_id uuid default null,
  p_creator_alias text default null,
  p_creator_avatar text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_conv_id uuid;
  v_uid uuid;
  v_kind text := coalesce(nullif(trim(p_group_kind), ''), 'standard');
  v_alias text := nullif(trim(coalesce(p_creator_alias, '')), '');
  v_avatar text := nullif(trim(coalesce(p_creator_avatar, '')), '');
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;
  if p_title is null or char_length(trim(p_title)) < 1 then
    raise exception 'Title is required';
  end if;
  if v_kind not in ('standard', 'anonymous', 'channel') then
    raise exception 'Invalid group kind';
  end if;
  if p_community_id is not null and not public.is_community_admin(p_community_id, v_caller) then
    raise exception 'Only community admins can add spaces to this community';
  end if;

  insert into public.conversations (
    type, title, description, created_by, group_kind, lock_anonymous_aliases, community_id
  )
  values (
    'group',
    trim(p_title),
    coalesce(trim(p_description), ''),
    v_caller,
    v_kind,
    coalesce(p_lock_anonymous_aliases, false),
    p_community_id
  )
  returning id into v_conv_id;

  insert into public.conversation_members (
    conversation_id, user_id, role, anonymous_alias, anonymous_avatar
  )
  values (
    v_conv_id,
    v_caller,
    'admin',
    case when v_kind = 'anonymous' then v_alias else null end,
    case when v_kind = 'anonymous' then v_avatar else null end
  );

  foreach v_uid in array coalesce(p_member_ids, '{}')
  loop
    if v_uid is not null and v_uid <> v_caller then
      insert into public.conversation_members (conversation_id, user_id, role)
      values (v_conv_id, v_uid, 'member')
      on conflict (conversation_id, user_id) do nothing;
    end if;
  end loop;

  return v_conv_id;
end;
$$;

create or replace function public.update_my_anonymous_identity(
  p_conversation_id uuid,
  p_alias text,
  p_avatar text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_clean_alias text := trim(coalesce(p_alias, ''));
  v_clean_avatar text := nullif(trim(coalesce(p_avatar, '')), '');
  v_conv record;
  v_existing_alias text;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;
  if char_length(v_clean_alias) < 2 or char_length(v_clean_alias) > 28 then
    raise exception 'Anonymous name must be between 2 and 28 characters';
  end if;

  select id, group_kind, lock_anonymous_aliases
  into v_conv
  from public.conversations
  where id = p_conversation_id;

  if v_conv.id is null or not public.is_conversation_member(p_conversation_id, v_caller) then
    raise exception 'Conversation not found';
  end if;
  if v_conv.group_kind <> 'anonymous' then
    raise exception 'Anonymous aliases are only for anonymous groups';
  end if;

  select anonymous_alias
  into v_existing_alias
  from public.conversation_members
  where conversation_id = p_conversation_id
    and user_id = v_caller;

  if v_conv.lock_anonymous_aliases and v_existing_alias is not null then
    raise exception 'Anonymous names are locked in this group';
  end if;

  if exists (
    select 1 from public.conversation_members
    where conversation_id = p_conversation_id
      and user_id <> v_caller
      and lower(anonymous_alias) = lower(v_clean_alias)
  ) then
    raise exception 'That anonymous name is already taken in this group';
  end if;

  update public.conversation_members
  set anonymous_alias = v_clean_alias,
      anonymous_avatar = coalesce(v_clean_avatar, anonymous_avatar)
  where conversation_id = p_conversation_id
    and user_id = v_caller;
end;
$$;

create or replace function public.create_community(
  p_name text,
  p_description text default '',
  p_member_ids uuid[] default '{}',
  p_group_ids uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_comm_id uuid;
  v_uid uuid;
  v_gid uuid;
  v_announce_id uuid;
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;
  if p_name is null or char_length(trim(p_name)) < 1 then
    raise exception 'Community name is required';
  end if;

  insert into public.communities (name, description, created_by)
  values (trim(p_name), coalesce(trim(p_description), ''), v_caller)
  returning id into v_comm_id;

  insert into public.community_members (community_id, user_id, role)
  values (v_comm_id, v_caller, 'admin');

  foreach v_uid in array coalesce(p_member_ids, '{}')
  loop
    if v_uid is not null and v_uid <> v_caller then
      insert into public.community_members (community_id, user_id, role)
      values (v_comm_id, v_uid, 'member')
      on conflict (community_id, user_id) do nothing;
    end if;
  end loop;

  -- Create a built-in Announcements channel for the community
  insert into public.conversations (
    type, title, description, created_by, group_kind, community_id
  )
  values (
    'group',
    trim(p_name) || ' · Announcements',
    'Official announcements for ' || trim(p_name),
    v_caller,
    'channel',
    v_comm_id
  )
  returning id into v_announce_id;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_announce_id, v_caller, 'admin');

  foreach v_uid in array coalesce(p_member_ids, '{}')
  loop
    if v_uid is not null and v_uid <> v_caller then
      insert into public.conversation_members (conversation_id, user_id, role)
      values (v_announce_id, v_uid, 'member')
      on conflict (conversation_id, user_id) do nothing;
    end if;
  end loop;

  -- Link any selected existing groups/channels where caller is an admin
  foreach v_gid in array coalesce(p_group_ids, '{}')
  loop
    if v_gid is not null and public.is_conversation_admin(v_gid, v_caller) then
      update public.conversations
      set community_id = v_comm_id, updated_at = now()
      where id = v_gid and type = 'group';
    end if;
  end loop;

  return v_comm_id;
end;
$$;

do $$ begin alter publication supabase_realtime add table public.communities; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.community_members; exception when duplicate_object then null; end $$;

-- TABLE, SCHEMA, SEQUENCE & FUNCTION GRANTS (RLS enforces row-level access)
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
-- Enforce RPC-only writes on status_views (no direct client insert/update/delete)
revoke insert, update, delete on table public.status_views from authenticated, anon;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Revoke PostgreSQL default PUBLIC execution privileges on BuzzChat functions before granting least-privilege access
revoke all on function public.is_community_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.is_community_admin(uuid, uuid) from public, anon, authenticated;
revoke all on function public.create_space_conversation(text, text, uuid[], text, boolean, uuid, text, text) from public, anon, authenticated;
revoke all on function public.update_my_anonymous_identity(uuid, text, text) from public, anon, authenticated;
revoke all on function public.create_community(text, text, uuid[], uuid[]) from public, anon, authenticated;
revoke all on function public.get_status_anonymous_permissions(uuid[]) from public, anon, authenticated;
revoke all on function public.get_my_status_views(uuid[]) from public, anon, authenticated;
revoke all on function public.record_status_view(uuid) from public, anon, authenticated;
revoke all on function public.is_conversation_member(uuid, uuid) from public, anon, authenticated;
revoke all on function public.is_conversation_admin(uuid, uuid) from public, anon, authenticated;
revoke all on function public.is_account_private(uuid) from public, anon, authenticated;
revoke all on function public.is_blocked_between(uuid, uuid) from public, anon, authenticated;
revoke all on function public.can_view_user_content(uuid, uuid) from public, anon, authenticated;
revoke all on function public.can_view_buzz_post(uuid, text, uuid[], uuid) from public, anon, authenticated;
revoke all on function public.create_direct_conversation(uuid) from public, anon, authenticated;
revoke all on function public.create_group_conversation(text, text, uuid[]) from public, anon, authenticated;
revoke all on function public.can_send_message_in_conversation(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.accept_conversation_request(uuid) from public, anon, authenticated;
revoke all on function public.decline_conversation_request(uuid) from public, anon, authenticated;
revoke all on function public.mark_pending_messages_delivered() from public, anon, authenticated;
revoke all on function public.is_username_available(text) from public, anon, authenticated;
revoke all on function public.resolve_login_email(text) from public, anon, authenticated;
revoke all on function public.search_directory_users(text) from public, anon, authenticated;
revoke all on function public.sync_account_privacy_from_settings() from public, anon, authenticated;
revoke all on function public.guard_conversation_request_status() from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.sync_conversation_last_message() from public, anon, authenticated;
revoke all on function public.resync_conversation_after_message_delete() from public, anon, authenticated;
revoke all on function public.prevent_non_admin_role_change() from public, anon, authenticated;

grant execute on function public.is_community_member(uuid, uuid) to authenticated;
grant execute on function public.is_community_admin(uuid, uuid) to authenticated;
grant execute on function public.create_space_conversation(text, text, uuid[], text, boolean, uuid, text, text) to authenticated;
grant execute on function public.update_my_anonymous_identity(uuid, text, text) to authenticated;
grant execute on function public.create_community(text, text, uuid[], uuid[]) to authenticated;
grant execute on function public.get_status_anonymous_permissions(uuid[]) to authenticated;
grant execute on function public.get_my_status_views(uuid[]) to authenticated;
grant execute on function public.record_status_view(uuid) to authenticated;

grant execute on function public.is_conversation_member(uuid, uuid) to authenticated;
grant execute on function public.is_conversation_admin(uuid, uuid) to authenticated;
grant execute on function public.is_account_private(uuid) to authenticated;
grant execute on function public.is_blocked_between(uuid, uuid) to authenticated;
grant execute on function public.can_view_user_content(uuid, uuid) to authenticated;
grant execute on function public.can_view_buzz_post(uuid, text, uuid[], uuid) to authenticated;
grant execute on function public.create_direct_conversation(uuid) to authenticated;
grant execute on function public.create_group_conversation(text, text, uuid[]) to authenticated;
grant execute on function public.can_send_message_in_conversation(uuid, uuid, text) to authenticated;
grant execute on function public.accept_conversation_request(uuid) to authenticated;
grant execute on function public.decline_conversation_request(uuid) to authenticated;
grant execute on function public.mark_pending_messages_delivered() to authenticated;
grant execute on function public.is_username_available(text) to anon, authenticated;
grant execute on function public.resolve_login_email(text) to service_role;
grant execute on function public.search_directory_users(text) to authenticated;

