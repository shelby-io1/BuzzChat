export type ConversationType = 'direct' | 'group';
export type GroupKind = 'standard' | 'anonymous' | 'channel';
export type RequestStatus = 'pending' | 'accepted';
export type MemberRole = 'admin' | 'member';
export type CommunityMemberRole = 'admin' | 'moderator' | 'member';
export type AppRole = 'user' | 'moderator' | 'admin';
export type AccountStatus = 'active' | 'suspended' | 'banned';
export type PrivacyScope = 'everyone' | 'contacts' | 'nobody';
export type StatusAudience = 'public' | 'contacts' | 'excluded';
export type MessageType = 'text' | 'image' | 'document';
export type ThemePreference = 'light' | 'dark' | 'system' | 'custom';
export type WallpaperPattern = 'none' | 'doodle' | 'dots' | 'grid' | 'diagonal';

export interface CustomThemeConfig {
  presetId?: string;
  canvas: string;
  surface: string;
  rail: string;
  border: string;
  accent: string;
  ink: string;
  muted: string;
  bubbleOut: string;
  bubbleOutInk: string;
  bubbleIn: string;
  bubbleInInk: string;
  wallpaperPattern: WallpaperPattern;
  wallpaperImageUrl: string | null;
  wallpaperDim: number;
}

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  avatar_url: string | null;
  bio: string;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
  is_private_account?: boolean;
  app_role?: AppRole;
  account_status?: AccountStatus;
  suspended_until?: string | null;
}

export interface UserSettings {
  user_id: string;
  theme: ThemePreference;
  custom_theme?: CustomThemeConfig | null;
  desktop_notifications: boolean;
  sound_enabled: boolean;
  notify_direct_messages?: boolean;
  notify_group_messages?: boolean;
  notify_community_updates?: boolean;
  notify_mentions?: boolean;
  notify_reactions?: boolean;
  notify_status_updates?: boolean;
  notify_events?: boolean;
  show_message_previews?: boolean;
  dnd_enabled?: boolean;
  dnd_start_time?: string | null;
  dnd_end_time?: string | null;
  show_online_status: boolean;
  show_last_seen?: boolean;
  show_read_receipts: boolean;
  show_typing_indicators?: boolean;
  allow_search_by_name: boolean;
  who_can_message?: PrivacyScope;
  who_can_add_to_groups?: PrivacyScope;
  status_audience?: StatusAudience;
  status_excluded_user_ids?: string[];
  show_deleted_notice: boolean;
  show_forwarded_label?: boolean;
  anonymous_status_viewing?: boolean;
  allow_anonymous_status_views?: boolean;
  anonymous_status_name?: string | null;
  anonymous_status_avatar?: string | null;
  is_private_account?: boolean;
  chat_lock_pin_hash?: string | null;
  enter_to_send: boolean;
  updated_at: string;
}

export interface Contact {
  id: string;
  owner_id: string;
  contact_user_id: string;
  nickname: string | null;
  created_at: string;
  profile?: Profile;
}

export interface ConversationMember {
  conversation_id: string;
  user_id: string;
  role: MemberRole;
  is_pinned: boolean;
  is_archived: boolean;
  is_muted: boolean;
  muted_until?: string | null;
  is_favorite?: boolean;
  is_locked?: boolean;
  cleared_at?: string | null;
  deleted_at?: string | null;
  anonymous_alias?: string | null;
  anonymous_avatar?: string | null;
  joined_at: string;
  last_read_at: string;
  profile?: Profile;
}

export interface Attachment {
  id: string;
  message_id: string;
  conversation_id: string;
  uploader_id: string;
  storage_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  kind: 'image' | 'document';
  created_at: string;
  signed_url?: string;
}

export interface MessageReceipt {
  message_id: string;
  user_id: string;
  delivered_at: string;
  read_at: string | null;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface PollOption {
  id: string;
  poll_id: string;
  label: string;
  position: number;
}

export interface PollVote {
  id: string;
  poll_id: string;
  option_id: string;
  user_id: string;
  created_at: string;
  voter?: Profile;
}

export interface Poll {
  id: string;
  message_id: string;
  conversation_id: string;
  created_by: string;
  question: string;
  allow_multiple: boolean;
  is_closed: boolean;
  created_at: string;
  options: PollOption[];
  votes: PollVote[];
}

export interface PinnedMessage {
  conversation_id: string;
  message_id: string;
  pinned_by: string;
  pinned_at: string;
  message?: Message;
  pinned_by_profile?: Profile;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  reply_to_id: string | null;
  content: string;
  message_type: MessageType;
  is_forwarded?: boolean;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  sender?: Profile;
  reply_to?: Message | null;
  attachments?: Attachment[];
  receipts?: MessageReceipt[];
  reactions?: MessageReaction[];
  poll?: Poll | null;
  client_id?: string | null;
  optimistic_status?: 'sending' | 'failed';
  optimistic_error?: string | null;
  failed_payload?: {
    content: string;
    file?: File | null;
    replyToId?: string | null;
  };
}

export interface Conversation {
  id: string;
  type: ConversationType;
  group_kind?: GroupKind;
  lock_anonymous_aliases?: boolean;
  community_id?: string | null;
  title: string | null;
  description: string;
  avatar_url: string | null;
  created_by: string;
  request_status: RequestStatus;
  requested_by: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  created_at: string;
  updated_at: string;
  members: ConversationMember[];
  unread_count: number;
}

export interface CommunityMember {
  community_id: string;
  user_id: string;
  role: CommunityMemberRole;
  joined_at: string;
  profile?: Profile;
}

export interface Community {
  id: string;
  name: string;
  description: string;
  avatar_url: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  members: CommunityMember[];
}

export interface StatusView {
  view_id?: string;
  status_id: string;
  viewer_id: string | null;
  viewed_at: string;
  is_anonymous?: boolean;
  display_name?: string;
  username?: string | null;
  avatar_url?: string | null;
  anonymous_avatar?: string | null;
  viewer?: Profile | null;
}

export interface UserStatus {
  id: string;
  user_id: string;
  media_type: 'text' | 'image';
  content: string;
  media_url: string | null;
  bg_color: string;
  created_at: string;
  expires_at: string;
  author?: Profile;
  views?: StatusView[];
  allow_anonymous_views?: boolean;
}

export interface BuzzLike {
  post_id: string;
  user_id: string;
  created_at: string;
}

export type BuzzVisibility = 'public' | 'connections' | 'favorites' | 'custom';

export interface BuzzPost {
  id: string;
  author_id: string;
  parent_id: string | null;
  repost_of_id: string | null;
  content: string;
  visibility?: BuzzVisibility;
  allowed_user_ids?: string[] | null;
  audience_label?: string | null;
  created_at: string;
  author?: Profile;
  likes?: BuzzLike[];
  repost_of?: BuzzPost | null;
  reply_count?: number;
  repost_count?: number;
  my_repost_id?: string | null;
}

export interface ChatList {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
  conversation_ids: string[];
}

export interface UserBlock {
  blocker_id: string;
  blocked_id: string;
  created_at: string;
  blocked_profile?: Profile;
}

export type NotificationType =
  | 'direct_message'
  | 'group_message'
  | 'mention'
  | 'reply'
  | 'reaction'
  | 'contact_request'
  | 'group_invite'
  | 'community_invite'
  | 'community_announcement'
  | 'status_interaction'
  | 'event_invite'
  | 'moderation_warning'
  | 'security_alert'
  | 'support_feedback'
  | 'support_reply';

export interface AppNotification {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: NotificationType;
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  conversation_id: string | null;
  metadata: Record<string, unknown>;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export type GlobalSearchCategory =
  | 'all'
  | 'people'
  | 'conversations'
  | 'messages'
  | 'groups'
  | 'communities'
  | 'channels'
  | 'buzz'
  | 'files';

export interface GlobalSearchResult {
  category: Exclude<GlobalSearchCategory, 'all'>;
  item_id: string;
  title: string;
  subtitle: string;
  snippet: string;
  avatar_url: string | null;
  conversation_id: string | null;
  created_at: string;
  metadata: Record<string, unknown>;
}

export interface UserSessionRecord {
  id: string;
  user_id: string;
  session_key: string;
  device_name: string;
  browser: string;
  os: string;
  is_active: boolean;
  created_at: string;
  last_active_at: string;
  revoked_at: string | null;
}

export interface SecurityEvent {
  id: string;
  user_id: string;
  event_type: string;
  summary: string;
  device_info: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type ReportTargetType =
  | 'account'
  | 'message'
  | 'post'
  | 'status'
  | 'community'
  | 'community_member'
  | 'attachment';

export type ReportReason =
  | 'spam'
  | 'harassment'
  | 'bullying'
  | 'impersonation'
  | 'hate_or_abuse'
  | 'sexual_or_inappropriate'
  | 'threats_or_violence'
  | 'scam_or_fraud'
  | 'copyright'
  | 'other';

export type ReportStatus = 'pending' | 'under_review' | 'resolved' | 'rejected';

export interface ModerationReport {
  id: string;
  reporter_id: string;
  target_type: ReportTargetType;
  target_id: string;
  target_user_id: string | null;
  community_id: string | null;
  reason: ReportReason;
  details: string;
  evidence_snapshot: Record<string, unknown>;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: ReportStatus;
  assigned_moderator_id: string | null;
  moderator_notes: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ModerationAction {
  id: string;
  moderator_id: string | null;
  scope: 'platform' | 'community';
  target_type: string;
  target_id: string;
  target_user_id: string | null;
  community_id: string | null;
  report_id: string | null;
  action_type: string;
  reason: string;
  duration_hours: number | null;
  expires_at: string | null;
  created_at: string;
}

export interface ModerationAppeal {
  id: string;
  user_id: string;
  action_id: string;
  explanation: string;
  status: 'pending' | 'under_review' | 'approved' | 'denied';
  reviewer_id: string | null;
  reviewer_response: string | null;
  decided_at: string | null;
  created_at: string;
}

export type FeedbackCategory = 'feedback' | 'bug' | 'feature' | 'help';
export type FeedbackStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface UserFeedback {
  id: string;
  user_id: string;
  category: FeedbackCategory;
  subject: string;
  message: string;
  status: FeedbackStatus;
  admin_reply: string | null;
  replied_by: string | null;
  replied_at: string | null;
  created_at: string;
  updated_at: string;
  author?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'> | null;
  responder?: Pick<Profile, 'id' | 'full_name' | 'username'> | null;
}

export type EventVisibility = 'public' | 'private' | 'community';
export type EventMode = 'online' | 'in_person';
export type EventRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';
export type EventStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';
export type EventRsvpStatus = 'going' | 'interested' | 'not_going' | 'waitlist' | 'invited';
export type EventCategory =
  | 'general'
  | 'festival'
  | 'competition'
  | 'hackathon'
  | 'gaming'
  | 'workshop'
  | 'stall'
  | 'activity'
  | 'session';

export type EventStallCategory =
  | 'food'
  | 'fun_activity'
  | 'merch'
  | 'sponsor_booth'
  | 'gaming_zone'
  | 'info'
  | 'other';

export type EventStallStatus = 'requested' | 'approved' | 'paid' | 'setup_done';

export interface EventStall {
  id: string;
  event_id: string;
  name: string;
  category: EventStallCategory;
  booth_number: string;
  owner_name: string;
  owner_contact: string;
  fee_amount: number;
  status: EventStallStatus;
  notes: string;
  created_by: string;
  created_at: string;
}

export interface EventRegistrationField {
  key: string;
  label: string;
  required: boolean;
}

export type EventTeamCategory =
  | 'registration'
  | 'security'
  | 'decor'
  | 'logistics'
  | 'media'
  | 'hospitality'
  | 'technical'
  | 'custom';

export type EventTeamRole = 'lead' | 'member';

export interface EventTeamMember {
  team_id: string;
  event_id: string;
  user_id: string;
  role: EventTeamRole;
  added_by: string | null;
  added_at: string;
  profile?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'>;
}

export interface EventTeam {
  id: string;
  event_id: string;
  name: string;
  category: EventTeamCategory;
  description: string;
  color: string;
  can_view_registrations: boolean;
  can_manage_registrations: boolean;
  can_checkin: boolean;
  chat_conversation_id?: string | null;
  created_by: string;
  created_at: string;
  members: EventTeamMember[];
}

export type EventTaskStatus = 'todo' | 'in_progress' | 'done';
export type EventTaskPriority = 'low' | 'medium' | 'high';

export interface EventTask {
  id: string;
  event_id: string;
  team_id: string;
  title: string;
  notes: string;
  assignee_id: string | null;
  status: EventTaskStatus;
  priority: EventTaskPriority;
  due_at: string | null;
  completed_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  assignee?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'> | null;
}

export type EventRegistrationStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'waitlist'
  | 'cancelled';

export type EventPassTier = 'general' | 'vip' | 'speaker' | 'sponsor' | 'staff';

export interface EventRegistration {
  id: string;
  event_id: string;
  user_id: string;
  status: EventRegistrationStatus;
  tier?: EventPassTier;
  pass_code: string;
  form_data: Record<string, string>;
  checked_in: boolean;
  checked_in_at: string | null;
  checked_in_by: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  registered_at: string;
  updated_at: string;
  profile?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'>;
  checked_in_by_profile?: Pick<Profile, 'id' | 'full_name' | 'username'> | null;
}

export type EventGuestCategory = 'vip' | 'speaker' | 'chief_guest' | 'performer' | 'host_guest';

export interface EventGuest {
  id: string;
  event_id: string;
  name: string;
  role_title: string;
  organization: string;
  category: EventGuestCategory;
  bio: string;
  contact_info: string;
  confirmed: boolean;
  created_by: string;
  created_at: string;
}

export type EventSponsorTier = 'title' | 'platinum' | 'gold' | 'silver' | 'partner' | 'community';
export type EventSponsorStatus = 'prospect' | 'pledged' | 'confirmed' | 'paid';

export interface EventSponsor {
  id: string;
  event_id: string;
  name: string;
  tier: EventSponsorTier;
  contribution_amount: number;
  contribution_notes: string;
  website_url: string;
  contact_name: string;
  contact_info: string;
  status: EventSponsorStatus;
  created_by: string;
  created_at: string;
}

export type EventScheduleStatus = 'upcoming' | 'live' | 'done' | 'delayed';

export interface EventScheduleItem {
  id: string;
  event_id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  location: string;
  owner_label: string;
  team_id: string | null;
  notes: string;
  status: EventScheduleStatus;
  created_by: string;
  created_at: string;
}

export type EventBroadcastAudience = 'all_approved' | 'checked_in' | 'vip' | 'teams';

export interface EventAnnouncement {
  id: string;
  event_id: string;
  sender_id: string;
  audience: EventBroadcastAudience;
  title: string;
  body: string;
  recipient_count: number;
  created_at: string;
  sender?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'> | null;
}

export type EventBudgetCategory =
  | 'venue'
  | 'catering'
  | 'decor'
  | 'tech'
  | 'security'
  | 'marketing'
  | 'printing'
  | 'hospitality'
  | 'other';

export type EventBudgetStatus = 'planned' | 'approved' | 'paid';

export interface EventBudgetItem {
  id: string;
  event_id: string;
  category: EventBudgetCategory;
  title: string;
  estimated_amount: number;
  actual_amount: number;
  status: EventBudgetStatus;
  team_id: string | null;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type EventVendorStatus = 'shortlisted' | 'booked' | 'confirmed' | 'paid';

export interface EventVendor {
  id: string;
  event_id: string;
  name: string;
  category: string;
  contact_name: string;
  contact_info: string;
  quoted_cost: number;
  status: EventVendorStatus;
  team_id: string | null;
  notes: string;
  created_by: string;
  created_at: string;
}

export type EventDocumentCategory = 'permit' | 'contract' | 'floor_plan' | 'schedule' | 'insurance' | 'other';
export type EventDocumentStatus = 'draft' | 'pending' | 'approved';

export interface EventDocument {
  id: string;
  event_id: string;
  title: string;
  category: EventDocumentCategory;
  url: string;
  status: EventDocumentStatus;
  notes: string;
  uploaded_by: string;
  created_at: string;
}

export type EventIncidentSeverity = 'low' | 'medium' | 'high' | 'critical';
export type EventIncidentStatus = 'open' | 'in_progress' | 'resolved';

export interface EventIncident {
  id: string;
  event_id: string;
  title: string;
  location: string;
  details: string;
  severity: EventIncidentSeverity;
  status: EventIncidentStatus;
  assigned_team_id: string | null;
  reported_by: string;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  reporter?: Pick<Profile, 'id' | 'full_name' | 'username'> | null;
}

export interface EventFeedback {
  id: string;
  event_id: string;
  user_id: string;
  rating: number;
  comment: string;
  created_at: string;
  author?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'> | null;
}

export interface EventCheckInResult {
  ok: boolean;
  already_checked_in?: boolean;
  registration_id?: string;
  attendee_name?: string;
  status?: EventRegistrationStatus;
  pass_code?: string;
  checked_in_at?: string;
  message: string;
}

export interface EventHost {
  event_id: string;
  user_id: string;
  role: 'host' | 'co_host';
  added_at: string;
  profile?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'>;
}

export interface EventRsvp {
  event_id: string;
  user_id: string;
  status: EventRsvpStatus;
  remind_enabled: boolean;
  responded_at: string;
  profile?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'>;
}

export interface EventComment {
  id: string;
  event_id: string;
  user_id: string;
  content: string;
  deleted_at: string | null;
  created_at: string;
  author?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'>;
}

export interface BuzzEvent {
  id: string;
  creator_id: string;
  community_id: string | null;
  conversation_id: string | null;
  title: string;
  description: string;
  cover_url: string | null;
  cover_color: string;
  visibility: EventVisibility;
  event_mode: EventMode;
  location: string;
  starts_at: string;
  ends_at: string;
  recurrence: EventRecurrence;
  capacity: number | null;
  room_enabled: boolean;
  room_id: string | null;
  status: EventStatus;
  registration_enabled?: boolean;
  require_approval?: boolean;
  registration_fields?: EventRegistrationField[];
  total_budget?: number;
  contingency_percent?: number;
  currency?: string;
  parent_event_id?: string | null;
  event_category?: EventCategory;
  entry_fee?: number;
  prize_pool?: string;
  team_registration_enabled?: boolean;
  created_at: string;
  updated_at: string;
  community?: { id: string; name: string } | null;
  hosts: EventHost[];
  rsvps: EventRsvp[];
}

export type RoomType = 'voice' | 'video';
export type RoomVisibility = 'public' | 'private' | 'community';
export type RoomStatus = 'scheduled' | 'live' | 'ended';
export type RoomRole = 'host' | 'moderator' | 'speaker' | 'listener';

export interface RoomParticipant {
  room_id: string;
  user_id: string;
  role: RoomRole;
  is_muted: boolean;
  hand_raised: boolean;
  hand_raised_at: string | null;
  is_kicked: boolean;
  joined_at: string;
  left_at: string | null;
  profile?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'>;
}

export interface RoomMessage {
  id: string;
  room_id: string;
  sender_id: string;
  content: string;
  deleted_at: string | null;
  created_at: string;
  sender?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'>;
}

export interface BuzzRoom {
  id: string;
  host_id: string;
  community_id: string | null;
  event_id: string | null;
  title: string;
  topic: string;
  room_type: RoomType;
  visibility: RoomVisibility;
  status: RoomStatus;
  scheduled_for: string | null;
  recurrence: EventRecurrence;
  max_participants: number;
  livekit_room_name: string;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
  host?: Pick<Profile, 'id' | 'full_name' | 'username' | 'avatar_url'> | null;
  community?: { id: string; name: string } | null;
  participants: RoomParticipant[];
}

export type RailTab = 'chats' | 'hub' | 'buzz' | 'calls' | 'profile' | 'moderation';
