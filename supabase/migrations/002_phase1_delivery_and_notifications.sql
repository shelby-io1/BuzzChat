-- ============================================================================
-- Migration 002: Phase 1 Message Delivery Reliability & Notifications
-- ============================================================================
-- Non-destructive, idempotent migration.
-- Adds:
--   1. messages.client_id (idempotent client retry deduplication)
--   2. conversation_members.muted_until (timed mute duration)
--   3. Server-side mark_messages_read() RPC using server now() & preserving delivered_at
--   4. Granular notification preferences + DND + preview privacy on user_settings
--   5. Persistent public.notifications table with strict RLS & auto-creation triggers
--
-- Rollback guidance:
--   Drop triggers on_message_create_notifications / on_reaction_create_notification,
--   drop table public.notifications, drop function public.mark_messages_read(uuid, uuid[]).
-- ============================================================================

-- 1. Client deduplication ID on messages (prevents duplicates on retry)
alter table public.messages
  add column if not exists client_id uuid;

create unique index if not exists idx_messages_client_dedup
  on public.messages (conversation_id, sender_id, client_id)
  where client_id is not null;

-- 2. Timed mute support on conversation_members
alter table public.conversation_members
  add column if not exists muted_until timestamptz;

-- 3. Server-authoritative mark_messages_read RPC (avoids client clock skew & preserves delivered_at)
create or replace function public.mark_messages_read(
  p_conversation_id uuid,
  p_message_ids uuid[] default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_show_receipts boolean := true;
  v_now timestamptz := now();
begin
  if v_caller is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_conversation_member(p_conversation_id, v_caller) then
    raise exception 'Not a member of this conversation';
  end if;

  update public.conversation_members
  set last_read_at = v_now
  where conversation_id = p_conversation_id
    and user_id = v_caller;

  select coalesce(show_read_receipts, true)
  into v_show_receipts
  from public.user_settings
  where user_id = v_caller;

  if p_message_ids is not null and array_length(p_message_ids, 1) > 0 then
    insert into public.message_receipts (message_id, user_id, delivered_at, read_at)
    select
      m.id,
      v_caller,
      v_now,
      case when coalesce(v_show_receipts, true) then v_now else null end
    from public.messages m
    where m.conversation_id = p_conversation_id
      and m.id = any(p_message_ids)
      and m.sender_id <> v_caller
    on conflict (message_id, user_id) do update
    set delivered_at = coalesce(public.message_receipts.delivered_at, excluded.delivered_at),
        read_at = case
          when coalesce(v_show_receipts, true)
            then coalesce(public.message_receipts.read_at, excluded.read_at)
          else public.message_receipts.read_at
        end;
  end if;
end;
$$;

revoke all on function public.mark_messages_read(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.mark_messages_read(uuid, uuid[]) to authenticated;

-- 4. Granular notification preferences on user_settings
alter table public.user_settings
  add column if not exists notify_direct_messages boolean not null default true,
  add column if not exists notify_group_messages boolean not null default true,
  add column if not exists notify_community_updates boolean not null default true,
  add column if not exists notify_mentions boolean not null default true,
  add column if not exists notify_reactions boolean not null default true,
  add column if not exists notify_status_updates boolean not null default true,
  add column if not exists notify_events boolean not null default true,
  add column if not exists show_message_previews boolean not null default true,
  add column if not exists dnd_enabled boolean not null default false,
  add column if not exists dnd_start_time text default '22:00',
  add column if not exists dnd_end_time text default '07:00';

-- 5. Persistent notifications table
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  type text not null check (type in (
    'direct_message',
    'group_message',
    'mention',
    'reply',
    'reaction',
    'contact_request',
    'group_invite',
    'community_invite',
    'community_announcement',
    'status_interaction',
    'event_invite',
    'moderation_warning',
    'security_alert'
  )),
  title text not null,
  body text not null default '',
  entity_type text,
  entity_id uuid,
  conversation_id uuid references public.conversations(id) on delete cascade,
  metadata jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

create index if not exists idx_notifications_user_unread
  on public.notifications (user_id)
  where is_read = false;

alter table public.notifications enable row level security;

-- Users can only read, mark-read, or delete their own notifications.
-- Direct INSERT is intentionally forbidden; notifications are created by trusted triggers/RPCs.
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own"
  on public.notifications for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "notifications_delete_own" on public.notifications;
create policy "notifications_delete_own"
  on public.notifications for delete
  to authenticated
  using (user_id = auth.uid());

revoke all on table public.notifications from public, anon, authenticated;
grant select, update, delete on table public.notifications to authenticated;
grant all on table public.notifications to service_role;

do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null;
end $$;

-- 6. Safe notification triggers (never notify self, respect blocks, mutes, and preferences)
create or replace function public.notify_on_new_message()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_conv record;
  v_sender_name text;
  v_recipient record;
  v_is_mention boolean;
  v_is_reply_target boolean;
  v_notif_type text;
  v_preview text;
begin
  -- Ignore system call logs or empty deleted messages
  if new.deleted_at is not null then
    return new;
  end if;

  select id, type, group_kind, title, community_id
  into v_conv
  from public.conversations
  where id = new.conversation_id;

  if v_conv.id is null then
    return new;
  end if;

  select coalesce(full_name, username, 'Someone')
  into v_sender_name
  from public.profiles
  where id = new.sender_id;

  v_preview := case
    when new.message_type = 'image' then 'Sent a photo'
    when new.message_type = 'document' then 'Sent an attachment'
    when coalesce(new.content, '') like '[voice:%' then 'Sent a voice message'
    when coalesce(new.content, '') like '[poll:%' then 'Created a poll'
    when coalesce(new.content, '') like '[event:%' then 'Shared an event'
    else left(coalesce(new.content, ''), 140)
  end;

  for v_recipient in
    select
      cm.user_id,
      cm.is_muted,
      cm.muted_until,
      p.username as recipient_username,
      coalesce(us.notify_direct_messages, true) as notify_dm,
      coalesce(us.notify_group_messages, true) as notify_group,
      coalesce(us.notify_community_updates, true) as notify_community,
      coalesce(us.notify_mentions, true) as notify_mentions,
      coalesce(us.show_message_previews, true) as show_previews
    from public.conversation_members cm
    join public.profiles p on p.id = cm.user_id
    left join public.user_settings us on us.user_id = cm.user_id
    where cm.conversation_id = new.conversation_id
      and cm.user_id <> new.sender_id
      and cm.deleted_at is null
  loop
    -- Respect blocks
    if public.is_blocked_between(v_recipient.user_id, new.sender_id) then
      continue;
    end if;

    -- Respect permanent or timed mute
    if v_recipient.is_muted = true
       or (v_recipient.muted_until is not null and v_recipient.muted_until > now()) then
      continue;
    end if;

    v_is_mention := coalesce(new.content, '') ilike ('%@' || v_recipient.recipient_username || '%');
    v_is_reply_target := false;
    if new.reply_to_id is not null then
      select exists (
        select 1 from public.messages rm
        where rm.id = new.reply_to_id and rm.sender_id = v_recipient.user_id
      ) into v_is_reply_target;
    end if;

    if v_is_mention and v_recipient.notify_mentions then
      v_notif_type := 'mention';
    elsif v_is_reply_target then
      v_notif_type := 'reply';
    elsif v_conv.community_id is not null and v_conv.group_kind = 'channel' then
      if not v_recipient.notify_community then continue; end if;
      v_notif_type := 'community_announcement';
    elsif v_conv.type = 'direct' then
      if not v_recipient.notify_dm then continue; end if;
      v_notif_type := 'direct_message';
    else
      if not v_recipient.notify_group then continue; end if;
      v_notif_type := 'group_message';
    end if;

    insert into public.notifications (
      user_id,
      actor_id,
      type,
      title,
      body,
      entity_type,
      entity_id,
      conversation_id,
      metadata
    )
    values (
      v_recipient.user_id,
      case when v_conv.group_kind = 'anonymous' then null else new.sender_id end,
      v_notif_type,
      case
        when v_conv.group_kind = 'anonymous' then coalesce(v_conv.title, 'Anonymous Group')
        when v_conv.type = 'group' then coalesce(v_conv.title, 'Group') || ' · ' || v_sender_name
        else v_sender_name
      end,
      case when v_recipient.show_previews then v_preview else 'New message' end,
      'message',
      new.id,
      new.conversation_id,
      jsonb_build_object('conversation_type', v_conv.type)
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists on_message_create_notifications on public.messages;
create trigger on_message_create_notifications
  after insert on public.messages
  for each row execute procedure public.notify_on_new_message();

create or replace function public.notify_on_message_reaction()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_msg record;
  v_actor_name text;
  v_notify boolean := true;
begin
  select m.id, m.sender_id, m.conversation_id
  into v_msg
  from public.messages m
  where m.id = new.message_id;

  if v_msg.id is null or v_msg.sender_id = new.user_id then
    return new;
  end if;

  if public.is_blocked_between(v_msg.sender_id, new.user_id) then
    return new;
  end if;

  select coalesce(notify_reactions, true)
  into v_notify
  from public.user_settings
  where user_id = v_msg.sender_id;

  if not coalesce(v_notify, true) then
    return new;
  end if;

  select coalesce(full_name, username, 'Someone')
  into v_actor_name
  from public.profiles
  where id = new.user_id;

  insert into public.notifications (
    user_id,
    actor_id,
    type,
    title,
    body,
    entity_type,
    entity_id,
    conversation_id
  )
  values (
    v_msg.sender_id,
    new.user_id,
    'reaction',
    v_actor_name || ' reacted ' || new.emoji,
    'Reacted to your message',
    'message',
    v_msg.id,
    v_msg.conversation_id
  );

  return new;
end;
$$;

drop trigger if exists on_reaction_create_notification on public.message_reactions;
create trigger on_reaction_create_notification
  after insert on public.message_reactions
  for each row execute procedure public.notify_on_message_reaction();

revoke all on function public.notify_on_new_message() from public, anon, authenticated;
revoke all on function public.notify_on_message_reaction() from public, anon, authenticated;
