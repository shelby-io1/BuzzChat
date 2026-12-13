import type {
  Contact,
  Conversation,
  ConversationMember,
  GroupKind,
  Profile,
} from '../types/chat';

export interface ConversationDisplayInfo {
  title: string;
  subtitle: string;
  avatarUrl: string | null;
  otherMember: ConversationMember | null;
  otherProfile: Profile | null;
  myMembership: ConversationMember | null;
  isGroup: boolean;
  groupKind: GroupKind;
  isAnonymous: boolean;
  isChannel: boolean;
  lockAnonymousAliases: boolean;
  communityId: string | null;
  isAdmin: boolean;
  isPendingRequest: boolean;
  isIncomingRequest: boolean;
  isOutgoingRequest: boolean;
}

export function getConversationDisplay(
  conversation: Conversation,
  currentUserId: string,
  contactsMap: Map<string, Contact>
): ConversationDisplayInfo {
  const myMembership =
    conversation.members.find((m) => m.user_id === currentUserId) ?? null;

  if (conversation.type === 'group') {
    const groupKind: GroupKind = conversation.group_kind ?? 'standard';
    const isAnonymous = groupKind === 'anonymous';
    const isChannel = groupKind === 'channel';
    const count = conversation.members.length;
    const subtitle = isChannel
      ? `Channel · ${count} ${count === 1 ? 'subscriber' : 'subscribers'}`
      : isAnonymous
        ? `Anonymous · ${count} ${count === 1 ? 'member' : 'members'}`
        : `${count} ${count === 1 ? 'member' : 'members'}`;

    return {
      title: conversation.title?.trim() || (isChannel ? 'Untitled Channel' : 'Untitled Group'),
      subtitle,
      avatarUrl: conversation.avatar_url,
      otherMember: null,
      otherProfile: null,
      myMembership,
      isGroup: true,
      groupKind,
      isAnonymous,
      isChannel,
      lockAnonymousAliases: Boolean(conversation.lock_anonymous_aliases),
      communityId: conversation.community_id ?? null,
      isAdmin: myMembership?.role === 'admin',
      isPendingRequest: false,
      isIncomingRequest: false,
      isOutgoingRequest: false,
    };
  }

  const otherMember =
    conversation.members.find((m) => m.user_id !== currentUserId) ?? myMembership;
  const otherProfile = otherMember?.profile ?? null;
  const savedContact = otherProfile ? contactsMap.get(otherProfile.id) : undefined;

  const isPendingRequest = conversation.request_status === 'pending';
  const isOutgoingRequest =
    isPendingRequest && conversation.requested_by === currentUserId;
  const isIncomingRequest =
    isPendingRequest && conversation.requested_by !== currentUserId;

  const displayTitle =
    savedContact?.nickname?.trim() ||
    otherProfile?.full_name ||
    otherProfile?.username ||
    'Direct Conversation';

  return {
    title: displayTitle,
    subtitle: otherProfile ? `@${otherProfile.username}` : '',
    avatarUrl: otherProfile?.avatar_url ?? null,
    otherMember,
    otherProfile,
    myMembership,
    isGroup: false,
    groupKind: 'standard',
    isAnonymous: false,
    isChannel: false,
    lockAnonymousAliases: false,
    communityId: null,
    isAdmin: false,
    isPendingRequest,
    isIncomingRequest,
    isOutgoingRequest,
  };
}
