import type { Conversation, ConversationMember, Profile } from '../types/chat';

export const ANONYMOUS_EMOJIS = [
  '🦊',
  '🎭',
  '👻',
  '🦉',
  '🐺',
  '🐱',
  '🦋',
  '🤖',
  '👽',
  '🐉',
];

export const ANONYMOUS_COLORS = [
  '#6366F1', // Indigo
  '#8B5CF6', // Violet
  '#EC4899', // Pink
  '#EF4444', // Red
  '#F59E0B', // Amber
  '#10B981', // Emerald
  '#06B6D4', // Cyan
  '#3B82F6', // Blue
];

const ADJECTIVES = [
  'Silent',
  'Velvet',
  'Neon',
  'Shadow',
  'Cosmic',
  'Mystic',
  'Hidden',
  'Arctic',
  'Crimson',
  'Lunar',
  'Golden',
  'Cipher',
  'Misty',
  'Phantom',
  'Emerald',
];

const NOUNS = [
  'Owl',
  'Fox',
  'Wolf',
  'Ghost',
  'Panda',
  'Falcon',
  'Raven',
  'Lynx',
  'Dragon',
  'Phoenix',
  'Tiger',
  'Comet',
  'Spark',
  'Nomad',
  'Echo',
];

const SECRET_ADJECTIVES = [
  'Silent',
  'Midnight',
  'Hidden',
  'Shadow',
  'Velvet',
  'Misty',
  'Lunar',
  'Silver',
  'Quiet',
  'Phantom',
  'Crimson',
  'Arctic',
  'Golden',
  'Mystic',
];

const SECRET_NOUNS = [
  'Fox',
  'Wolf',
  'Sparrow',
  'Eagle',
  'Owl',
  'Falcon',
  'Raven',
  'Lynx',
  'Panther',
  'Crane',
  'Hawk',
  'Deer',
  'Swan',
  'Tiger',
];

export function generateSecretStatusName(): string {
  const adj = SECRET_ADJECTIVES[Math.floor(Math.random() * SECRET_ADJECTIVES.length)];
  const noun = SECRET_NOUNS[Math.floor(Math.random() * SECRET_NOUNS.length)];
  return `${adj} ${noun}`;
}

export function generateRandomAlias(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${adj}${noun}${num}`;
}

export function encodeAnonymousAvatar(emoji: string, color: string): string {
  return `${emoji}|${color}`;
}

export function parseAnonymousAvatar(
  raw: string | null | undefined,
  seed = 'anon'
): { emoji: string; color: string } {
  if (raw && raw.includes('|')) {
    const [emoji, color] = raw.split('|');
    if (emoji && color) return { emoji, color };
  }
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash);
  return {
    emoji: ANONYMOUS_EMOJIS[idx % ANONYMOUS_EMOJIS.length],
    color: ANONYMOUS_COLORS[idx % ANONYMOUS_COLORS.length],
  };
}

export function isAnonymousConversation(
  conversation: Pick<Conversation, 'type' | 'group_kind'> | null | undefined
): boolean {
  return Boolean(
    conversation &&
      conversation.type === 'group' &&
      conversation.group_kind === 'anonymous'
  );
}

export function isChannelConversation(
  conversation: Pick<Conversation, 'type' | 'group_kind'> | null | undefined
): boolean {
  return Boolean(
    conversation &&
      conversation.type === 'group' &&
      conversation.group_kind === 'channel'
  );
}

export function getAnonymousMemberDisplay(
  member: Pick<
    ConversationMember,
    'user_id' | 'anonymous_alias' | 'anonymous_avatar'
  > | null | undefined
): {
  alias: string;
  hasChosenAlias: boolean;
  emoji: string;
  color: string;
} {
  const chosen = member?.anonymous_alias?.trim() || '';
  const seed = chosen || member?.user_id || 'mystery';
  const { emoji, color } = parseAnonymousAvatar(member?.anonymous_avatar, seed);
  return {
    alias: chosen || 'Mystery Member',
    hasChosenAlias: Boolean(chosen),
    emoji,
    color,
  };
}

export function resolveConversationSenderDisplay(params: {
  userId: string;
  fallbackProfile?: Profile | null;
  conversation: Conversation;
  currentUserId?: string;
}): {
  displayName: string;
  handle: string;
  avatarUrl: string | null;
  anonMask?: { emoji: string; color: string };
} {
  const { userId, fallbackProfile, conversation } = params;
  if (isAnonymousConversation(conversation)) {
    const member = conversation.members.find((m) => m.user_id === userId);
    const anon = getAnonymousMemberDisplay(member);
    return {
      displayName: anon.alias,
      handle: anon.alias.replace(/\s+/g, '_'),
      avatarUrl: null,
      anonMask: { emoji: anon.emoji, color: anon.color },
    };
  }
  const memberProfile =
    fallbackProfile ??
    conversation.members.find((m) => m.user_id === userId)?.profile ??
    null;
  return {
    displayName: memberProfile?.full_name || 'Member',
    handle: memberProfile?.username || 'member',
    avatarUrl: memberProfile?.avatar_url ?? null,
  };
}
