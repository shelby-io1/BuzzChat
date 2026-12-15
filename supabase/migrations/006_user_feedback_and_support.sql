-- =============================================================================
-- Migration 006: User Feedback & Support Inbox (Admin Moderation Integration)
-- =============================================================================
-- Creates:
--   1. public.user_feedback table with strict RLS (users read own tickets;
--      platform admins/moderators read all tickets; direct client writes blocked).
--   2. Expands public.notifications.type check constraint to allow
--      'support_feedback' and 'support_reply'.
--   3. Hardened SECURITY DEFINER RPCs:
--      - public.submit_user_feedback(p_category, p_subject, p_message)
--      - public.respond_to_user_feedback(p_feedback_id, p_status, p_admin_reply)
--   4. Least-privilege table & execute grants.
-- =============================================================================

begin;

-- 1. Create public.user_feedback table
create table if not exists public.user_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('feedback', 'bug', 'feature', 'help')),
  subject text not null default '',
  message text not null check (char_length(btrim(message)) between 4 and 4000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  admin_reply text,
  replied_by uuid references public.profiles(id) on delete set null,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_feedback_user_created
  on public.user_feedback (user_id, created_at desc);

create index if not exists idx_user_feedback_status_created
  on public.user_feedback (status, created_at desc);

alter table public.user_feedback enable row level security;

-- Users can read only their own feedback/support tickets; platform admins & moderators can read all.
drop policy if exists "user_feedback_select_own_or_admin" on public.user_feedback;
create policy "user_feedback_select_own_or_admin"
  on public.user_feedback for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_platform_moderator(auth.uid())
  );

-- Direct client INSERT/UPDATE/DELETE intentionally blocked; mutations go through validated RPCs.
revoke all on table public.user_feedback from public, anon, authenticated;
grant select on table public.user_feedback to authenticated;
grant all on table public.user_feedback to service_role;

-- 2. Allow support notification types on public.notifications
alter table public.notifications
  drop constraint if exists notifications_type_check;

alter table public.notifications
  add constraint notifications_type_check check (type in (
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
    'security_alert',
    'support_feedback',
    'support_reply'
  ));

-- 3. RPC: Submit user feedback / help request (rate-limited, notifies platform admins)
create or replace function public.submit_user_feedback(
  p_category text,
  p_subject text default '',
  p_message text default ''
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_clean_category text := lower(btrim(coalesce(p_category, 'feedback')));
  v_clean_subject text := left(btrim(coalesce(p_subject, '')), 140);
  v_clean_message text := btrim(coalesce(p_message, ''));
  v_recent_count int := 0;
  v_sender_label text;
  v_feedback_id uuid;
  v_admin record;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if v_clean_category not in ('feedback', 'bug', 'feature', 'help') then
    raise exception 'Invalid feedback category.';
  end if;

  if char_length(v_clean_message) < 4 or char_length(v_clean_message) > 4000 then
    raise exception 'Message must be between 4 and 4000 characters.';
  end if;

  select count(*)
  into v_recent_count
  from public.user_feedback
  where user_id = v_caller
    and created_at > now() - interval '1 hour';

  if v_recent_count >= 10 then
    raise exception 'Rate limit reached. Please wait before submitting more feedback.';
  end if;

  insert into public.user_feedback (
    user_id,
    category,
    subject,
    message,
    status
  )
  values (
    v_caller,
    v_clean_category,
    v_clean_subject,
    v_clean_message,
    'open'
  )
  returning id into v_feedback_id;

  select coalesce(nullif(btrim(full_name), ''), '@' || username, 'A user')
  into v_sender_label
  from public.profiles
  where id = v_caller;

  -- Notify platform admins and moderators in-app
  for v_admin in
    select id
    from public.profiles
    where app_role in ('admin', 'moderator')
      and id <> v_caller
  loop
    insert into public.notifications (
      user_id,
      actor_id,
      type,
      title,
      body,
      entity_type,
      entity_id,
      metadata
    )
    values (
      v_admin.id,
      v_caller,
      'support_feedback',
      case v_clean_category
        when 'help' then 'New Help Request from ' || v_sender_label
        when 'bug' then 'New Bug Report from ' || v_sender_label
        when 'feature' then 'New Feature Idea from ' || v_sender_label
        else 'New Feedback from ' || v_sender_label
      end,
      left(
        case
          when v_clean_subject <> '' then v_clean_subject || ' — ' || v_clean_message
          else v_clean_message
        end,
        180
      ),
      'user_feedback',
      v_feedback_id,
      jsonb_build_object('category', v_clean_category)
    );
  end loop;

  return v_feedback_id;
end;
$$;

revoke all on function public.submit_user_feedback(text, text, text) from public, anon;
grant execute on function public.submit_user_feedback(text, text, text) to authenticated;

-- 4. RPC: Platform Admin / Moderator responds to or updates a feedback/help ticket
create or replace function public.respond_to_user_feedback(
  p_feedback_id uuid,
  p_status text,
  p_admin_reply text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_caller uuid := auth.uid();
  v_clean_status text := lower(btrim(coalesce(p_status, 'resolved')));
  v_clean_reply text := nullif(btrim(coalesce(p_admin_reply, '')), '');
  v_ticket record;
begin
  if v_caller is null then
    raise exception 'Authentication required.';
  end if;

  if not public.is_platform_moderator(v_caller) then
    raise exception 'Platform moderator or admin access required.';
  end if;

  if v_clean_status not in ('open', 'in_progress', 'resolved', 'closed') then
    raise exception 'Invalid status value.';
  end if;

  select id, user_id, category, subject, admin_reply
  into v_ticket
  from public.user_feedback
  where id = p_feedback_id;

  if v_ticket.id is null then
    raise exception 'Feedback entry not found.';
  end if;

  update public.user_feedback
  set
    status = v_clean_status,
    admin_reply = coalesce(v_clean_reply, admin_reply),
    replied_by = case when v_clean_reply is not null then v_caller else replied_by end,
    replied_at = case when v_clean_reply is not null then now() else replied_at end,
    updated_at = now()
  where id = p_feedback_id;

  -- Notify the ticket author when an admin replies or marks resolved
  if v_ticket.user_id <> v_caller and (v_clean_reply is not null or v_clean_status in ('resolved', 'closed')) then
    insert into public.notifications (
      user_id,
      actor_id,
      type,
      title,
      body,
      entity_type,
      entity_id,
      metadata
    )
    values (
      v_ticket.user_id,
      v_caller,
      'support_reply',
      case
        when v_clean_reply is not null then 'BuzzChat Support replied to your message'
        else 'Your BuzzChat support request was marked ' || replace(v_clean_status, '_', ' ')
      end,
      left(
        coalesce(
          v_clean_reply,
          'Open Settings → Help and Feedback to view the status update.'
        ),
        180
      ),
      'user_feedback',
      v_ticket.id,
      jsonb_build_object('status', v_clean_status, 'category', v_ticket.category)
    );
  end if;
end;
$$;

revoke all on function public.respond_to_user_feedback(uuid, text, text) from public, anon;
grant execute on function public.respond_to_user_feedback(uuid, text, text) to authenticated;

commit;
