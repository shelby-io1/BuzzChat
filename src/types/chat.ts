export type ConversationType = 'direct' | 'group';
export type GroupKind = 'standard' | 'anonymous' | 'channel';
export type RequestStatus = 'pending' | 'accepted';
export type MemberRole = 'admin' | 'member';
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
  email: string | null;
  avatar_url: string | null;
  bio: string;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
  is_private_account?: boolean;
}

export interface UserSettings {
  user_id: string;
  theme: ThemePreference;
  custom_theme?: CustomThemeConfig | null;
  desktop_notifications: boolean;
  sound_enabled: boolean;
  show_online_status: boolean;
  show_read_receipts: boolean;
  allow_search_by_name: boolean;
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
  optimistic_status?: 'sending' | 'failed';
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
  role: MemberRole;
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

export type RailTab = 'chats' | 'groups' | 'buzz' | 'calls' | 'search' | 'profile';
