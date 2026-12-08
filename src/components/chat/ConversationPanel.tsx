import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Bell,
  BellOff,
  ChevronDown,
  ChevronUp,
  Info,
  MessageSquare,
  Search,
  X,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { MessageBubble } from './MessageBubble';
import { MessageComposer } from './MessageComposer';
import { formatDateDivider, formatLastSeen, isSameDay } from '../../utils/formatters';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import type { Attachment, Contact, Conversation, Message } from '../../types/chat';

interface ConversationPanelProps {
  conversation: Conversation;
  messages: Message[];
  loadingMessages: boolean;
  contactsMap: Map<string, Contact>;
  currentUserId: string;
  onlineUserIds: Set<string>;
  typingNames: string[];
  enterToSend: boolean;
  showReadReceipts: boolean;
  infoOpen: boolean;
  jumpTargetMessageId: string | null;
  onClearJumpTarget: () => void;
  onBackMobile: () => void;
  onToggleInfo: () => void;
  onToggleMute: () => void;
  onTyping: () => void;
  onSendMessage: (params: {
    content: string;
    file: File | null;
    replyToId: string | null;
  }) => Promise<void>;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onToggleReaction: (messageId: string, emoji: string, alreadyReacted: boolean) => void;
  onOpenAttachment: (attachment: Attachment, message: Message) => void;
}

export const ConversationPanel: React.FC<ConversationPanelProps> = ({
  conversation,
  messages,
  loadingMessages,
  contactsMap,
  currentUserId,
  onlineUserIds,
  typingNames,
  enterToSend,
  showReadReceipts,
  infoOpen,
  jumpTargetMessageId,
  onClearJumpTarget,
  onBackMobile,
  onToggleInfo,
  onToggleMute,
  onTyping,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onToggleReaction,
  onOpenAttachment,
}) => {
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [messageToDelete, setMessageToDelete] = useState<Message | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [sending, setSending] = useState(false);

  const [inChatSearchOpen, setInChatSearchOpen] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const feedRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const display = useMemo(
    () => getConversationDisplay(conversation, currentUserId, contactsMap),
    [conversation, currentUserId, contactsMap]
  );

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

  const statusText = useMemo(() => {
    if (typingNames.length > 0) {
      return typingNames.length === 1
        ? `${typingNames[0]} is typing...`
        : `${typingNames.slice(0, 2).join(', ')} typing...`;
    }
    if (display.isGroup) {
      return display.subtitle;
    }
    if (isOnline) return 'Online';
    if (display.otherProfile?.last_seen_at) {
      return formatLastSeen(display.otherProfile.last_seen_at);
    }
    return display.subtitle;
  }, [typingNames, display, isOnline]);

  // Reset per-thread UI state when conversation changes
  useEffect(() => {
    setReplyingTo(null);
    setInChatSearchOpen(false);
    setInChatQuery('');
    setMatchIndex(0);
  }, [conversation.id]);

  // Auto-scroll to bottom on new messages unless searching or jumping
  useEffect(() => {
    if (jumpTargetMessageId) return;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, conversation.id, jumpTargetMessageId]);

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
    setShowScrollBottom(distanceFromBottom > 240);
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

  const handleConfirmDelete = async () => {
    if (!messageToDelete) return;
    setDeleting(true);
    try {
      await onDeleteMessage(messageToDelete.id);
      setMessageToDelete(null);
    } finally {
      setDeleting(false);
    }
  };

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
            className="flex min-w-0 items-center gap-3 text-left rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
          >
            <Avatar
              name={display.title}
              src={display.avatarUrl}
              size="md"
              isGroup={display.isGroup}
              isOnline={isOnline}
            />
            <div className="min-w-0">
              <h2 className="truncate font-serif-editorial text-base font-semibold text-[var(--cf-ink)]">
                {display.title}
              </h2>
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
          <button
            type="button"
            onClick={() => {
              setInChatSearchOpen((prev) => !prev);
              setInChatQuery('');
            }}
            aria-label="Search in conversation"
            title="Search in conversation"
            className={`rounded-lg p-2 transition-colors ${
              inChatSearchOpen
                ? 'bg-[var(--cf-surface)] text-[var(--cf-accent)]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={display.myMembership?.is_muted ? 'Unmute conversation' : 'Mute conversation'}
            title={display.myMembership?.is_muted ? 'Unmute alerts' : 'Mute alerts'}
            className="rounded-lg p-2 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)] transition-colors"
          >
            {display.myMembership?.is_muted ? (
              <BellOff className="h-4 w-4" />
            ) : (
              <Bell className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleInfo}
            aria-label={infoOpen ? 'Close details panel' : 'Open details panel'}
            title="Conversation details"
            className={`rounded-lg p-2 transition-colors ${
              infoOpen
                ? 'bg-[var(--cf-accent)] text-[#F5F0E5]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
            }`}
          >
            <Info className="h-4 w-4" />
          </button>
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

      {/* Message History Feed */}
      <div
        ref={feedRef}
        onScroll={handleFeedScroll}
        className="flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-5 space-y-3"
      >
        {loadingMessages ? (
          <div className="space-y-4">
            <div className="h-12 w-56 animate-pulse rounded-xl bg-[var(--cf-surface)]" />
            <div className="ml-auto h-14 w-64 animate-pulse rounded-xl bg-[var(--cf-surface)]" />
            <div className="h-10 w-44 animate-pulse rounded-xl bg-[var(--cf-surface)]" />
          </div>
        ) : messages.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title={`Begin your conversation with ${display.title}`}
            description="Send a message, share an image, or attach a document below."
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
                <MessageBubble
                  message={msg}
                  isOwn={msg.sender_id === currentUserId}
                  isGroup={display.isGroup}
                  highlighted={highlightedId === msg.id}
                  currentUserId={currentUserId}
                  otherMemberIds={otherMemberIds}
                  showReadReceipts={showReadReceipts}
                  onReply={setReplyingTo}
                  onEdit={onEditMessage}
                  onRequestDelete={setMessageToDelete}
                  onToggleReaction={onToggleReaction}
                  onOpenAttachment={onOpenAttachment}
                  onJumpToMessage={scrollToMessage}
                />
              </React.Fragment>
            );
          })
        )}
        <div ref={bottomRef} />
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

      {/* Composer */}
      <MessageComposer
        replyingTo={replyingTo}
        onCancelReply={() => setReplyingTo(null)}
        enterToSend={enterToSend}
        sending={sending}
        onTyping={onTyping}
        onSend={handleSend}
      />

      <ConfirmDialog
        open={Boolean(messageToDelete)}
        title="Delete message"
        description="Are you sure you want to delete this message for everyone in the conversation?"
        confirmLabel="Delete Message"
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setMessageToDelete(null)}
      />
    </div>
  );
};
