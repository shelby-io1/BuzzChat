import type { Contact, Conversation, ConversationMember, Profile } from '../types/chat';

export interface ConversationDisplayInfo {
  title: string;
  subtitle: string;
  avatarUrl: string | null;
  otherMember: ConversationMember | null;
  otherProfile: Profile | null;
  myMembership: ConversationMember | null;
  isGroup: boolean;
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
    return {
      title: conversation.title?.trim() || 'Untitled Group',
      subtitle: `${conversation.members.length} ${
        conversation.members.length === 1 ? 'member' : 'members'
      }`,
      avatarUrl: conversation.avatar_url,
      otherMember: null,
      otherProfile: null,
      myMembership,
      isGroup: true,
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
    isAdmin: false,
    isPendingRequest,
    isIncomingRequest,
    isOutgoingRequest,
  };
}
