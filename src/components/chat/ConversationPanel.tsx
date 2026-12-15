import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  Eraser,
  EyeOff,
  Flag,
  Image as ImageIcon,
  Inbox,
  ListPlus,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  MoreVertical,
  Phone,
  Pin,
  Search,
  Star,
  Trash2,
  Unlock,
  User,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { MessageBubble } from './MessageBubble';
import { MessageComposer } from './MessageComposer';
import { AnonymousAliasModal } from '../modals/AnonymousAliasModal';
import { useTheme } from '../../contexts/ThemeContext';
import { formatDateDivider, formatLastSeen, isSameDay, isSafeUrl } from '../../utils/formatters';
import { formatCallLogPreview } from '../../utils/callHelpers';
import { getAnonymousMemberDisplay } from '../../utils/anonymousHelpers';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import { getWallpaperPatternStyle } from '../../utils/themePresets';
import type { AnonymousMaskEntry } from './PollCard';
import type { Attachment, Contact, Conversation, Message, PinnedMessage } from '../../types/chat';

interface ConversationPanelProps {
  conversation: Conversation;
  messages: Message[];
  pinnedMessages: PinnedMessage[];
  loadingMessages: boolean;
  isThreadLoaded: boolean;
  unreadDividerInfo: { firstUnreadMessageId: string; count: number } | null;
  contactsMap: Map<string, Contact>;
  currentUserId: string;
  currentUserUsername?: string;
  onlineUserIds: Set<string>;
  typingNames: string[];
  enterToSend: boolean;
  showReadReceipts: boolean;
  showDeletedNotice: boolean;
  infoOpen: boolean;
  openSearchSignal?: number;
  jumpTargetMessageId: string | null;
  onClearJumpTarget: () => void;
  onBackMobile: () => void;
  onToggleInfo: () => void;
  onOpenMedia: () => void;
  onToggleMute: () => void;
  onToggleFavorite: () => void;
  onToggleLock: () => void;
  onOpenAddToList: () => void;
  onRequestClearChat: () => void;
  onExportChat: () => void;
  onReportConversation: () => void;
  onToggleBlockUser?: () => void;
  onRequestDeleteConversation: () => void;
  onTyping: () => void;
  onSendMessage: (params: {
    content: string;
    file: File | null;
    replyToId: string | null;
  }) => Promise<void>;
  onCreatePoll: (params: {
    question: string;
    options: string[];
    allowMultiple: boolean;
    replyToId: string | null;
  }) => Promise<void>;
  onVotePoll: (params: {
    pollId: string;
    optionId: string;
    allowMultiple: boolean;
    alreadyVoted: boolean;
  }) => Promise<void>;
  onClosePoll: (pollId: string) => Promise<void>;
  onTogglePinMessage: (messageId: string, currentlyPinned: boolean) => Promise<void>;
  onRequestForward: (message: Message) => void;
  onUpdateAnonymousIdentity?: (params: { alias: string; avatar: string }) => Promise<void>;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessageForMe: (messageId: string) => Promise<void>;
  onDeleteMessageForEveryone: (messageId: string) => Promise<void>;
  onToggleReaction: (messageId: string, emoji: string, alreadyReacted: boolean) => void;
  onOpenAttachment: (attachment: Attachment, message: Message) => void;
  onAcceptRequest: () => Promise<void>;
  onDeclineRequest: () => Promise<void>;
  onStartCall: (callType: 'audio' | 'video') => void;
  inCall: boolean;
  isBlockedByMe?: boolean;
  onUnblockUser?: () => void;
  onRetryFailedMessage?: (message: Message) => void;
  onDismissFailedMessage?: (messageId: string) => void;
  onReportMessage?: (message: Message) => void;
}

export const ConversationPanel: React.FC<ConversationPanelProps> = ({
  conversation,
  messages,
  pinnedMessages,
  loadingMessages,
  isThreadLoaded,
  unreadDividerInfo,
  contactsMap,
  currentUserId,
  currentUserUsername,
  onlineUserIds,
  typingNames,
  enterToSend,
  showReadReceipts,
  showDeletedNotice,
  infoOpen,
  openSearchSignal = 0,
  jumpTargetMessageId,
  onClearJumpTarget,
  onBackMobile,
  onToggleInfo,
  onOpenMedia,
  onToggleMute,
  onToggleFavorite,
  onToggleLock,
  onOpenAddToList,
  onRequestClearChat,
  onExportChat,
  onReportConversation,
  onToggleBlockUser,
  onRequestDeleteConversation,
  onTyping,
  onSendMessage,
  onCreatePoll,
  onVotePoll,
  onClosePoll,
  onTogglePinMessage,
  onRequestForward,
  onUpdateAnonymousIdentity,
  onEditMessage,
  onDeleteMessageForMe,
  onDeleteMessageForEveryone,
  onToggleReaction,
  onOpenAttachment,
  onAcceptRequest,
  onDeclineRequest,
  onStartCall,
  inCall,
  isBlockedByMe = false,
  onUnblockUser,
  onRetryFailedMessage,
  onDismissFailedMessage,
  onReportMessage,
}) => {
  const { preference, customTheme } = useTheme();
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [messageToDelete, setMessageToDelete] = useState<Message | null>(null);
  const [deletingMode, setDeletingMode] = useState<'me' | 'everyone' | null>(null);
  const [sending, setSending] = useState(false);
  const [requestBusy, setRequestBusy] = useState<'accept' | 'decline' | null>(null);

  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');
  const [headerMenuView, setHeaderMenuView] = useState<'closed' | 'main' | 'more'>('closed');
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const [matchIndex, setMatchIndex] = useState(0);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [lastSeenTick, setLastSeenTick] = useState(0);
  const [pinnedDrawerOpen, setPinnedDrawerOpen] = useState(false);
  const [activePinnedIndex, setActivePinnedIndex] = useState(0);
  const [editAliasOpen, setEditAliasOpen] = useState(false);

  const display = useMemo(
    () => getConversationDisplay(conversation, currentUserId, contactsMap),
    [conversation, currentUserId, contactsMap]
  );

  const pinnedMessageIds = useMemo(
    () => new Set(pinnedMessages.map((p) => p.message_id)),
    [pinnedMessages]
  );

  const anonymousMembersMap = useMemo<Map<string, AnonymousMaskEntry> | undefined>(() => {
    if (!display.isAnonymous) return undefined;
    const map = new Map<string, AnonymousMaskEntry>();
    conversation.members.forEach((m) => {
      const info = getAnonymousMemberDisplay(m);
      map.set(m.user_id, {
        alias: info.alias,
        emoji: info.emoji,
        color: info.color,
      });
    });
    return map;
  }, [display.isAnonymous, conversation.members]);

  const myAnonymousIdentity = useMemo(
    () =>
      display.isAnonymous
        ? getAnonymousMemberDisplay(display.myMembership)
        : null,
    [display.isAnonymous, display.myMembership]
  );

  const needsFirstJoinAlias =
    display.isAnonymous &&
    Boolean(display.myMembership) &&
    !display.myMembership?.anonymous_alias;

  useEffect(() => {
    setPinnedDrawerOpen(false);
    setActivePinnedIndex(0);
    setHeaderMenuView('closed');
  }, [conversation.id]);

  useEffect(() => {
    if (openSearchSignal > 0) {
      setInChatSearchOpen(true);
      setInChatQuery('');
    }
  }, [openSearchSignal]);

  useEffect(() => {
    if (headerMenuView === 'closed') return;
    const onOutside = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuView('closed');
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHeaderMenuView('closed');
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [headerMenuView]);

  useEffect(() => {
    if (activePinnedIndex >= pinnedMessages.length) {
      setActivePinnedIndex(0);
    }
  }, [pinnedMessages.length, activePinnedIndex]);

  const feedRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const unreadDividerRef = useRef<HTMLDivElement>(null);
  const scrolledConversationIdRef = useRef<string | null>(null);
  const prevMessageCountRef = useRef(0);
  const userScrolledUpRef = useRef(false);

  const isOnline =
    !display.isGroup &&
    Boolean(display.otherProfile && onlineUserIds.has(display.otherProfile.id));

  const otherMemberIds = useMemo(
    () =>
      conversation.members
        .filter((m) => m.user_id !== currentUserId)
        .map((m) => m.user_id),
    [conversation.members, currentUserId]
  );

  const hasSentRequestMessage = useMemo(
    () => messages.some((m) => !m.deleted_at),
    [messages]
  );

  const handleAccept = async () => {
    setRequestBusy('accept');
    try {
      await onAcceptRequest();
    } finally {
      setRequestBusy(null);
    }
  };

  const handleDecline = async () => {
    setRequestBusy('decline');
    try {
      await onDeclineRequest();
    } finally {
      setRequestBusy(null);
    }
  };

  // Refresh relative "Last seen Xm ago" text every 30s while peer is offline
  useEffect(() => {
    if (display.isGroup || isOnline) return;
    const id = window.setInterval(() => {
      setLastSeenTick((t) => t + 1);
    }, 30000);
    return () => window.clearInterval(id);
  }, [display.isGroup, isOnline]);

  const statusText = useMemo(() => {
    void lastSeenTick;
    if (display.isIncomingRequest) {
      return 'Message request';
    }
    if (display.isOutgoingRequest) {
      return 'Request pending';
    }
    if (typingNames.length > 0) {
      return typingNames.length === 1
        ? `${typingNames[0]} is typing...`
        : `${typingNames.slice(0, 2).join(', ')} typing...`;
    }
    if (display.isGroup) {
      return display.subtitle;
    }
    if (isBlockedByMe) return 'Blocked';
    if (isOnline) return 'Online';
    if (display.otherProfile?.last_seen_at) {
      return formatLastSeen(display.otherProfile.last_seen_at);
    }
    return display.subtitle;
  }, [typingNames, display, isOnline, isBlockedByMe, lastSeenTick]);

  // Reset per-thread UI state when conversation changes
  useEffect(() => {
    setReplyingTo(null);
    setInChatSearchOpen(false);
    setInChatQuery('');
    setMatchIndex(0);
    setShowScrollBottom(false);
    scrolledConversationIdRef.current = null;
    prevMessageCountRef.current = 0;
    userScrolledUpRef.current = false;
  }, [conversation.id]);

  // Open chats immediately at the "New Messages" divider (if unread) or at the latest messages
  useLayoutEffect(() => {
    if (!isThreadLoaded || jumpTargetMessageId) return;
    const feed = feedRef.current;
    if (!feed) return;

    if (scrolledConversationIdRef.current !== conversation.id) {
      const positionThread = () => {
        if (!feedRef.current) return;
        if (unreadDividerInfo && unreadDividerRef.current) {
          unreadDividerRef.current.scrollIntoView({
            behavior: 'auto',
            block: 'start',
          });
          // Leave a slight breathing margin above the "New Messages" banner
          feedRef.current.scrollTop = Math.max(0, feedRef.current.scrollTop - 16);
        } else {
          feedRef.current.scrollTop = feedRef.current.scrollHeight;
        }
      };

      positionThread();
      const rafId = window.requestAnimationFrame(positionThread);
      const timerId = window.setTimeout(positionThread, 120);
      scrolledConversationIdRef.current = conversation.id;
      prevMessageCountRef.current = messages.length;
      return () => {
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timerId);
      };
    }

    if (messages.length > prevMessageCountRef.current) {
      const lastMessage = messages[messages.length - 1];
      const distanceFromBottom =
        feed.scrollHeight - feed.scrollTop - feed.clientHeight;
      if (lastMessage?.sender_id === currentUserId || distanceFromBottom < 300) {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
    }
    prevMessageCountRef.current = messages.length;
  }, [
    isThreadLoaded,
    messages,
    conversation.id,
    jumpTargetMessageId,
    unreadDividerInfo,
    currentUserId,
  ]);

  // Jump & highlight target message
  const scrollToMessage = (messageId: string) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId(messageId);
      setTimeout(() => {
        setHighlightedId((prev) => (prev === messageId ? null : prev));
      }, 1800);
    }
  };

  useEffect(() => {
    if (!jumpTargetMessageId || loadingMessages) return;
    scrollToMessage(jumpTargetMessageId);
    onClearJumpTarget();
  }, [jumpTargetMessageId, loadingMessages, onClearJumpTarget]);

  const searchMatches = useMemo(() => {
    const q = inChatQuery.trim().toLowerCase();
    if (!q) return [];
    return messages
      .filter((m) => !m.deleted_at && m.content.toLowerCase().includes(q))
      .map((m) => m.id);
  }, [messages, inChatQuery]);

  const navigateMatch = (delta: number) => {
    if (searchMatches.length === 0) return;
    const nextIdx =
      (matchIndex + delta + searchMatches.length) % searchMatches.length;
    setMatchIndex(nextIdx);
    scrollToMessage(searchMatches[nextIdx]);
  };

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    userScrolledUpRef.current = distanceFromBottom > 120;
    setShowScrollBottom(distanceFromBottom > 240);
  };

  // Keep feed pinned at the bottom when lazy images finish loading after opening a chat
  const handleFeedMediaLoad = () => {
    if (
      !isThreadLoaded ||
      jumpTargetMessageId ||
      unreadDividerInfo ||
      userScrolledUpRef.current
    ) {
      return;
    }
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  };

  const handleSend = async (params: { content: string; file: File | null }) => {
    setSending(true);
    const replyId = replyingTo?.id ?? null;
    setReplyingTo(null);
    try {
      await onSendMessage({ ...params, replyToId: replyId });
    } finally {
      setSending(false);
    }
  };

  const handleConfirmDelete = async (mode: 'me' | 'everyone') => {
    if (!messageToDelete) return;
    setDeletingMode(mode);
    try {
      if (mode === 'everyone') {
        await onDeleteMessageForEveryone(messageToDelete.id);
      } else {
        await onDeleteMessageForMe(messageToDelete.id);
      }
      setMessageToDelete(null);
    } finally {
      setDeletingMode(null);
    }
  };

  const hasPhotoWallpaper =
    preference === 'custom' && isSafeUrl(customTheme.wallpaperImageUrl);
  const feedPatternStyle = useMemo(
    () =>
      preference === 'custom' && !hasPhotoWallpaper
        ? getWallpaperPatternStyle(customTheme.wallpaperPattern, customTheme.muted)
        : undefined,
    [preference, hasPhotoWallpaper, customTheme.wallpaperPattern, customTheme.muted]
  );

  return (
    <div className="relative flex h-full flex-col bg-[var(--cf-canvas)]">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 sm:gap-3 border-b border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 sm:px-4 py-2.5 sm:py-3">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to conversations"
            className="rounded-lg p-1.5 text-[var(--cf-ink)] hover:bg-[var(--cf-surface)] md:hidden"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onToggleInfo}
            aria-expanded={infoOpen}
            title={display.isGroup ? 'Group details' : 'Contact details'}
            className="flex min-w-0 items-center gap-3 text-left rounded-lg px-1.5 py-1 -mx-1.5 hover:bg-[var(--cf-surface)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
          >
            {display.isAnonymous && !display.avatarUrl ? (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6]/18 text-[#8B5CF6]">
                <EyeOff className="h-4.5 w-4.5" />
              </div>
            ) : display.isChannel && !display.avatarUrl ? (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F59E0B]/18 text-[#D97706] dark:text-[#FBBF24]">
                <Megaphone className="h-4.5 w-4.5" />
              </div>
            ) : (
              <Avatar
                name={display.title}
                src={display.avatarUrl}
                size="md"
                isGroup={display.isGroup}
                isOnline={!display.isPendingRequest && !isBlockedByMe && isOnline}
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate font-serif-editorial text-base font-semibold text-[var(--cf-ink)]">
                  {display.title}
                </h2>
                {display.isAnonymous && (
                  <span className="shrink-0 rounded-full bg-[#8B5CF6]/15 px-1.5 py-[1px] text-[10px] font-semibold text-[#8B5CF6]">
                    Anonymous
                  </span>
                )}
                {display.isChannel && (
                  <span className="shrink-0 rounded-full bg-[#F59E0B]/15 px-1.5 py-[1px] text-[10px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
                    Channel
                  </span>
                )}
              </div>
              <p
                className={`truncate text-xs ${
                  typingNames.length > 0
                    ? 'font-medium text-[var(--cf-accent)]'
                    : 'text-[var(--cf-muted)]'
                }`}
              >
                {statusText}
              </p>
            </div>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {display.isAnonymous && myAnonymousIdentity?.hasChosenAlias && (
            <button
              type="button"
              onClick={() => {
                if (!display.lockAnonymousAliases) setEditAliasOpen(true);
                else onToggleInfo();
              }}
              title={
                display.lockAnonymousAliases
                  ? `You are ${myAnonymousIdentity.alias} (locked)`
                  : `You are ${myAnonymousIdentity.alias} · Click to change`
              }
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
            >
              <span
                style={{ backgroundColor: myAnonymousIdentity.color }}
                className="flex h-4 w-4 items-center justify-center rounded-full text-[10px]"
              >
                {myAnonymousIdentity.emoji}
              </span>
              <span className="max-w-28 truncate">{myAnonymousIdentity.alias}</span>
            </button>
          )}
          {!display.isPendingRequest &&
            !isBlockedByMe &&
            !display.isAnonymous &&
            !display.isChannel &&
            ((display.isGroup &&
              conversation.members.some((m) => m.user_id !== currentUserId)) ||
              (!display.isGroup && Boolean(display.otherProfile))) && (
            <>
              <button
                type="button"
                disabled={inCall}
                onClick={() => onStartCall('audio')}
                aria-label={`${display.isGroup ? 'Group voice call' : 'Voice call'} ${display.title}`}
                title={display.isGroup ? 'Group voice call' : 'Voice call'}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)] transition-colors disabled:opacity-40"
              >
                <Phone className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={inCall}
                onClick={() => onStartCall('video')}
                aria-label={`${display.isGroup ? 'Group video call' : 'Video call'} ${display.title}`}
                title={display.isGroup ? 'Group video call' : 'Video call'}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)] transition-colors disabled:opacity-40"
              >
                <Video className="h-4 w-4" />
              </button>
            </>
          )}
          <div ref={headerMenuRef} className="relative">
            <button
              type="button"
              onClick={() =>
                setHeaderMenuView((prev) => (prev === 'closed' ? 'main' : 'closed'))
              }
              aria-expanded={headerMenuView !== 'closed'}
              aria-label="Conversation options"
              title="More options"
              className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                headerMenuView !== 'closed'
                  ? 'bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                  : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <MoreVertical className="h-4.5 w-4.5" />
            </button>

            {headerMenuView !== 'closed' && (
              <div
                role="menu"
                className="absolute right-0 top-11 z-40 w-56 overflow-hidden rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] py-1.5 shadow-xl"
              >
                {headerMenuView === 'main' ? (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuView('closed');
                        if (!infoOpen) onToggleInfo();
                      }}
                      className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                    >
                      {display.isGroup ? (
                        <Users className="h-4 w-4 text-[var(--cf-muted)]" />
                      ) : (
                        <User className="h-4 w-4 text-[var(--cf-muted)]" />
                      )}
                      <span>
                        {display.isChannel
                          ? 'Channel info'
                          : display.isGroup
                            ? 'Group info'
                            : 'View contact'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuView('closed');
                        setInChatSearchOpen(true);
                        setInChatQuery('');
                      }}
                      className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                    >
                      <Search className="h-4 w-4 text-[var(--cf-muted)]" />
                      <span>Search</span>
                    </button>

                    {display.isGroup && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHeaderMenuView('closed');
                          onOpenMedia();
                        }}
                        className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                      >
                        <ImageIcon className="h-4 w-4 text-[var(--cf-muted)]" />
                        <span>Media, links and docs</span>
                      </button>
                    )}

                    {!display.isGroup && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHeaderMenuView('closed');
                          onReportConversation();
                        }}
                        className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                      >
                        <Flag className="h-4 w-4 text-[var(--cf-muted)]" />
                        <span>Report</span>
                      </button>
                    )}

                    {!display.isGroup && onToggleBlockUser && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHeaderMenuView('closed');
                          onToggleBlockUser();
                        }}
                        className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                      >
                        <Ban className="h-4 w-4 text-[var(--cf-muted)]" />
                        <span>{isBlockedByMe ? 'Unblock' : 'Block'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuView('closed');
                        onToggleMute();
                      }}
                      className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                    >
                      {display.myMembership?.is_muted ? (
                        <Bell className="h-4 w-4 text-[var(--cf-muted)]" />
                      ) : (
                        <BellOff className="h-4 w-4 text-[var(--cf-muted)]" />
                      )}
                      <span>
                        {display.myMembership?.is_muted
                          ? 'Unmute notifications'
                          : 'Mute notifications'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuView('closed');
                        onToggleLock();
                      }}
                      className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                    >
                      {display.myMembership?.is_locked ? (
                        <Unlock className="h-4 w-4 text-[var(--cf-muted)]" />
                      ) : (
                        <Lock className="h-4 w-4 text-[var(--cf-muted)]" />
                      )}
                      <span>
                        {display.myMembership?.is_locked ? 'Unlock chat' : 'Chat lock'}
                      </span>
                    </button>

                    <div className="my-1 border-t border-[var(--cf-border)]" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => setHeaderMenuView('more')}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                    >
                      <span>More</span>
                      <ChevronRight className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setHeaderMenuView('main')}
                      className="flex w-full items-center gap-2 border-b border-[var(--cf-border)] px-3 py-1.5 mb-1 text-left text-[11px] font-semibold text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span>Back</span>
                    </button>

                    {!display.isGroup && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHeaderMenuView('closed');
                          onOpenMedia();
                        }}
                        className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                      >
                        <ImageIcon className="h-4 w-4 text-[var(--cf-muted)]" />
                        <span>Media, links and docs</span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuView('closed');
                        onToggleFavorite();
                      }}
                      className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          display.myMembership?.is_favorite
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-[var(--cf-muted)]'
                        }`}
                      />
                      <span>
                        {display.myMembership?.is_favorite
                          ? 'Remove from Favourites'
                          : 'Add to Favourites'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuView('closed');
                        onOpenAddToList();
                      }}
                      className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                    >
                      <ListPlus className="h-4 w-4 text-[var(--cf-muted)]" />
                      <span>Add to list</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuView('closed');
                        onExportChat();
                      }}
                      className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                    >
                      <Download className="h-4 w-4 text-[var(--cf-muted)]" />
                      <span>Export chat</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setHeaderMenuView('closed');
                        onRequestClearChat();
                      }}
                      className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)]"
                    >
                      <Eraser className="h-4 w-4" />
                      <span>Clear chat</span>
                    </button>

                    {display.isGroup && (
                      <>
                        <div className="my-1 border-t border-[var(--cf-border)]" />

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setHeaderMenuView('closed');
                            onReportConversation();
                          }}
                          className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)]"
                        >
                          <Flag className="h-4 w-4" />
                          <span>Report group</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setHeaderMenuView('closed');
                            onRequestDeleteConversation();
                          }}
                          className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)]"
                        >
                          {display.isAdmin ? (
                            <>
                              <Trash2 className="h-4 w-4" />
                              <span>Delete group</span>
                            </>
                          ) : (
                            <>
                              <LogOut className="h-4 w-4" />
                              <span>Leave group</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* In-Conversation Search Bar */}
      {inChatSearchOpen && (
        <div className="flex items-center gap-2 border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 sm:px-4 py-2">
          <Search className="h-4 w-4 shrink-0 text-[var(--cf-muted)]" />
          <input
            type="search"
            autoFocus
            value={inChatQuery}
            onChange={(e) => {
              setInChatQuery(e.target.value);
              setMatchIndex(0);
            }}
            placeholder="Find in conversation..."
            className="min-w-0 flex-1 bg-transparent text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:outline-none"
          />
          {inChatQuery.trim() && (
            <span className="tabular-nums shrink-0 text-xs text-[var(--cf-muted)]">
              {searchMatches.length === 0
                ? '0 matches'
                : `${matchIndex + 1} / ${searchMatches.length}`}
            </span>
          )}
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() => navigateMatch(-1)}
            aria-label="Previous match"
            className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] disabled:opacity-40"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() => navigateMatch(1)}
            aria-label="Next match"
            className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] disabled:opacity-40"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setInChatSearchOpen(false);
              setInChatQuery('');
            }}
            aria-label="Close search"
            className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Pinned Messages Banner */}
      {pinnedMessages.length > 0 && (() => {
        const currentPin = pinnedMessages[activePinnedIndex] ?? pinnedMessages[0];
        const pinMsg = currentPin?.message;
        const pinPreview =
          formatCallLogPreview(pinMsg?.content) ||
          pinMsg?.content ||
          (pinMsg?.message_type === 'image' ? 'Photo' : 'Attachment');
        const pinSender =
          anonymousMembersMap && pinMsg
            ? anonymousMembersMap.get(pinMsg.sender_id)?.alias || 'Mystery Member'
            : pinMsg?.sender?.full_name || 'Pinned message';

        return (
          <div className="relative z-20 border-b border-[var(--cf-border)] bg-[var(--cf-surface)]/95">
            <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2">
              <button
                type="button"
                onClick={() => {
                  if (currentPin) {
                    scrollToMessage(currentPin.message_id);
                    if (pinnedMessages.length > 1) {
                      setActivePinnedIndex((prev) => (prev + 1) % pinnedMessages.length);
                    }
                  }
                }}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left group"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
                  <Pin className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-[var(--cf-accent)]">
                      Pinned message
                      {pinnedMessages.length > 1
                        ? ` (${activePinnedIndex + 1}/${pinnedMessages.length})`
                        : ''}
                    </span>
                    <span className="text-[11px] text-[var(--cf-muted)] truncate">
                      · {pinSender}
                    </span>
                  </div>
                  <p className="truncate text-xs text-[var(--cf-ink)] group-hover:underline">
                    {pinPreview}
                  </p>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                {pinnedMessages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPinnedDrawerOpen((prev) => !prev)}
                    aria-label="View all pinned messages"
                    title="View all pinned messages"
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
                  >
                    <span>All ({pinnedMessages.length})</span>
                    {pinnedDrawerOpen ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                )}
                {currentPin && (
                  <button
                    type="button"
                    onClick={() => void onTogglePinMessage(currentPin.message_id, true)}
                    aria-label="Unpin message"
                    title="Unpin"
                    className="rounded-md p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {pinnedDrawerOpen && pinnedMessages.length > 1 && (
              <div className="max-h-48 overflow-y-auto border-t border-[var(--cf-border)] bg-[var(--cf-canvas)] divide-y divide-[var(--cf-border)]/70">
                {pinnedMessages.map((pin) => {
                  const preview =
                    formatCallLogPreview(pin.message?.content) ||
                    pin.message?.content ||
                    (pin.message?.message_type === 'image' ? 'Photo' : 'Attachment');
                  return (
                    <div
                      key={pin.message_id}
                      className="flex items-center justify-between gap-2 px-4 py-2 hover:bg-[var(--cf-surface)]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          scrollToMessage(pin.message_id);
                          setPinnedDrawerOpen(false);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="text-[11px] font-semibold text-[var(--cf-accent)] truncate">
                          {anonymousMembersMap && pin.message
                            ? anonymousMembersMap.get(pin.message.sender_id)?.alias ||
                              'Mystery Member'
                            : pin.message?.sender?.full_name || 'Member'}
                        </p>
                        <p className="truncate text-xs text-[var(--cf-ink)]">{preview}</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onTogglePinMessage(pin.message_id, true)}
                        aria-label="Unpin message"
                        title="Unpin"
                        className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Message History Feed (with optional Custom Wallpaper / Pattern) */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        {hasPhotoWallpaper && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url(${customTheme.wallpaperImageUrl})` }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundColor: '#000000',
                opacity: customTheme.wallpaperDim,
              }}
            />
          </>
        )}
        <div
          ref={feedRef}
          onScroll={handleFeedScroll}
          onLoadCapture={handleFeedMediaLoad}
          style={feedPatternStyle}
          className="relative z-10 flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 sm:px-6 sm:py-5 space-y-3"
        >
        {loadingMessages ? (
          <div className="space-y-4">
            <div className="h-12 w-56 animate-pulse rounded-xl bg-[var(--cf-surface)]" />
            <div className="ml-auto h-14 w-64 animate-pulse rounded-xl bg-[var(--cf-surface)]" />
            <div className="h-10 w-44 animate-pulse rounded-xl bg-[var(--cf-surface)]" />
          </div>
        ) : messages.length === 0 ? (
          <EmptyState
            icon={display.isPendingRequest ? Inbox : MessageSquare}
            title={
              display.isIncomingRequest
                ? `${display.title} wants to chat with you`
                : display.isOutgoingRequest
                  ? `Send a message request to ${display.title}`
                  : `Begin your conversation with ${display.title}`
            }
            description={
              display.isIncomingRequest
                ? 'Accept the request below to start chatting. They will not know you viewed this request until you accept.'
                : display.isOutgoingRequest
                  ? `You can send one intro message below. Full chatting and media unlock once ${display.title} accepts.`
                  : 'Send a message, share an image, or attach a document below.'
            }
          />
        ) : (
          messages.map((msg, idx) => {
            const prev = idx > 0 ? messages[idx - 1] : null;
            const showDateSeparator =
              !prev || !isSameDay(prev.created_at, msg.created_at);

            return (
              <React.Fragment key={msg.id}>
                {showDateSeparator && (
                  <div className="my-4 flex items-center justify-center">
                    <span className="text-xs font-medium text-[var(--cf-muted)]">
                      {formatDateDivider(msg.created_at)}
                    </span>
                  </div>
                )}
                {unreadDividerInfo && msg.id === unreadDividerInfo.firstUnreadMessageId && (
                  <div
                    id="unread-messages-divider"
                    ref={unreadDividerRef}
                    role="separator"
                    aria-label={`${unreadDividerInfo.count} new ${
                      unreadDividerInfo.count === 1 ? 'message' : 'messages'
                    }`}
                    className="my-4 flex items-center gap-3"
                  >
                    <div className="h-px flex-1 bg-[var(--cf-accent)]/40" />
                    <span className="shrink-0 rounded-full border border-[var(--cf-accent)]/35 bg-[var(--cf-accent)]/12 px-3 py-0.5 text-[11px] font-semibold tracking-wide text-[var(--cf-accent)] dark:text-[#A7C496]">
                      {unreadDividerInfo.count === 1
                        ? '1 New Message'
                        : `${unreadDividerInfo.count} New Messages`}
                    </span>
                    <div className="h-px flex-1 bg-[var(--cf-accent)]/40" />
                  </div>
                )}
                <MessageBubble
                  message={msg}
                  isOwn={msg.sender_id === currentUserId}
                  isGroup={display.isGroup}
                  isPinned={pinnedMessageIds.has(msg.id)}
                  anonymousMembersMap={anonymousMembersMap}
                  highlighted={highlightedId === msg.id}
                  currentUserId={currentUserId}
                  currentUserUsername={
                    display.isAnonymous
                      ? myAnonymousIdentity?.alias.replace(/\s+/g, '_')
                      : currentUserUsername
                  }
                  isCurrentUserGroupAdmin={display.isAdmin}
                  otherMemberIds={otherMemberIds}
                  showReadReceipts={showReadReceipts && !display.isPendingRequest}
                  onReply={setReplyingTo}
                  onEdit={onEditMessage}
                  onRequestDelete={setMessageToDelete}
                  onToggleReaction={onToggleReaction}
                  onTogglePin={(messageId, currentlyPinned) =>
                    void onTogglePinMessage(messageId, currentlyPinned)
                  }
                  onForward={onRequestForward}
                  onVotePoll={onVotePoll}
                  onClosePoll={onClosePoll}
                  onOpenAttachment={onOpenAttachment}
                  onJumpToMessage={scrollToMessage}
                  onCallBack={
                    !display.isGroup && !display.isPendingRequest && !inCall
                      ? onStartCall
                      : undefined
                  }
                  onRetryFailed={onRetryFailedMessage}
                  onDismissFailed={onDismissFailedMessage}
                  onReportMessage={onReportMessage}
                />
              </React.Fragment>
            );
          })
        )}
        <div ref={bottomRef} />
        </div>
      </div>

      {/* Scroll to Bottom Button */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })}
          aria-label="Scroll to latest messages"
          className="absolute bottom-20 right-4 sm:right-6 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)] shadow-sm hover:bg-[var(--cf-surface-hover)]"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      )}

      {/* Composer or Request Controls */}
      {isBlockedByMe ? (
        <div className="border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-lg flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
            <div className="flex items-center gap-2.5">
              <Ban className="h-4 w-4 shrink-0 text-[var(--cf-danger)]" />
              <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                You blocked <span className="font-medium text-[var(--cf-ink)]">{display.title}</span>. Unblock them to send messages or place calls again.
              </p>
            </div>
            {onUnblockUser && (
              <button
                type="button"
                onClick={onUnblockUser}
                className="whitespace-nowrap shrink-0 rounded-lg bg-[var(--cf-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors"
              >
                Unblock
              </button>
            )}
          </div>
        </div>
      ) : display.isIncomingRequest ? (
        <div className="border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-lg text-center space-y-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--cf-ink)]">
                Accept message request from {display.title}?
              </p>
              <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                Accepting moves this conversation into your inbox and unlocks messaging.{' '}
                {display.title} won&apos;t know you&apos;ve seen this request until you accept.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={requestBusy !== null}
                onClick={() => void handleDecline()}
                className="inline-flex min-w-28 items-center justify-center gap-1.5 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-4 py-2 text-xs font-semibold text-[var(--cf-danger)] hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" />
                <span>{requestBusy === 'decline' ? 'Declining...' : 'Decline'}</span>
              </button>
              <button
                type="button"
                disabled={requestBusy !== null}
                onClick={() => void handleAccept()}
                className="inline-flex min-w-28 items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{requestBusy === 'accept' ? 'Accepting...' : 'Accept'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : display.isOutgoingRequest && hasSentRequestMessage ? (
        <div className="border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-lg flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 shrink-0 text-[var(--cf-muted)]" />
              <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                Message request sent to <span className="font-medium text-[var(--cf-ink)]">{display.title}</span>. You can send more messages once they accept.
              </p>
            </div>
            <button
              type="button"
              disabled={requestBusy !== null}
              onClick={() => void handleDecline()}
              className="whitespace-nowrap shrink-0 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors disabled:opacity-50"
            >
              {requestBusy === 'decline' ? 'Cancelling...' : 'Cancel Request'}
            </button>
          </div>
        </div>
      ) : display.isChannel && !display.isAdmin ? (
        <div className="border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-center gap-2 text-xs text-[var(--cf-muted)]">
            <Megaphone className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
            <span>Only channel admins can post messages. You can react and vote in polls.</span>
          </div>
        </div>
      ) : (
        <>
          {display.isOutgoingRequest && (
            <div className="border-t border-[var(--cf-border)] bg-[var(--cf-surface)]/80 px-4 py-2 text-center text-xs text-[var(--cf-muted)]">
              Send one intro message with your request. Full chatting unlocks after{' '}
              <span className="font-medium text-[var(--cf-ink)]">{display.title}</span> accepts.
            </div>
          )}
          <MessageComposer
            key={conversation.id}
            replyingTo={replyingTo}
            replySenderLabel={
              replyingTo && anonymousMembersMap
                ? anonymousMembersMap.get(replyingTo.sender_id)?.alias ||
                  'Mystery Member'
                : undefined
            }
            onCancelReply={() => setReplyingTo(null)}
            enterToSend={enterToSend}
            sending={sending}
            allowAttachments={!display.isOutgoingRequest}
            isGroup={display.isGroup}
            isAnonymous={display.isAnonymous}
            groupMembers={display.isGroup ? conversation.members : []}
            currentUserId={currentUserId}
            placeholder={
              display.isOutgoingRequest
                ? `Send a message request to ${display.title}...`
                : display.isAnonymous
                  ? `Message anonymously as ${myAnonymousIdentity?.alias || 'Mystery'}...`
                  : display.isChannel
                    ? 'Broadcast an update to subscribers...'
                    : display.isGroup
                      ? 'Write a message... (type @ to mention)'
                      : 'Write a message...'
            }
            submitLabel={display.isOutgoingRequest ? 'Send Request' : 'Send'}
            onTyping={display.isOutgoingRequest ? () => {} : onTyping}
            onSend={handleSend}
            onCreatePoll={async ({ question, options, allowMultiple }) => {
              const targetReplyId = replyingTo?.id ?? null;
              setReplyingTo(null);
              await onCreatePoll({
                question,
                options,
                allowMultiple,
                replyToId: targetReplyId,
              });
            }}
          />
        </>
      )}

      {messageToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-message-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => {
            if (!deletingMode) setMessageToDelete(null);
          }}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-5 text-[var(--cf-ink)] shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="delete-message-dialog-title"
              className="font-serif-editorial text-lg font-semibold"
            >
              Delete message
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--cf-muted)]">
              {messageToDelete.sender_id === currentUserId && !messageToDelete.deleted_at
                ? showDeletedNotice
                  ? 'Choose whether to remove this message only for you, or for everyone (others will see "This message was deleted" — configurable in Settings → Privacy).'
                  : 'Choose whether to remove this message only for you, or silently for everyone without showing a deleted notice (configurable in Settings → Privacy).'
                : 'Remove this message from your chat view? Other participants will still see it.'}
            </p>

            <div className="mt-4 flex flex-col gap-2">
              {messageToDelete.sender_id === currentUserId && !messageToDelete.deleted_at && (
                <button
                  type="button"
                  disabled={deletingMode !== null}
                  onClick={() => void handleConfirmDelete('everyone')}
                  className="w-full rounded-lg bg-[var(--cf-danger)] px-4 py-2 text-xs font-semibold text-[#F5F0E5] hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {deletingMode === 'everyone'
                    ? 'Deleting for everyone...'
                    : 'Delete for everyone'}
                </button>
              )}
              <button
                type="button"
                disabled={deletingMode !== null}
                onClick={() => void handleConfirmDelete('me')}
                className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-2 text-xs font-semibold text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors disabled:opacity-50"
              >
                {deletingMode === 'me' ? 'Deleting for you...' : 'Delete for me'}
              </button>
              <button
                type="button"
                disabled={deletingMode !== null}
                onClick={() => setMessageToDelete(null)}
                className="w-full rounded-lg px-4 py-1.5 text-xs font-medium text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)] transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {display.isAnonymous && onUpdateAnonymousIdentity && (
        <AnonymousAliasModal
          open={needsFirstJoinAlias || editAliasOpen}
          groupTitle={display.title}
          initialAlias={display.myMembership?.anonymous_alias}
          initialAvatar={display.myMembership?.anonymous_avatar}
          isFirstJoin={needsFirstJoinAlias}
          isLockedByAdmin={display.lockAnonymousAliases}
          onSave={onUpdateAnonymousIdentity}
          onClose={() => {
            setEditAliasOpen(false);
            if (needsFirstJoinAlias) {
              onBackMobile();
            }
          }}
        />
      )}
    </div>
  );
};
