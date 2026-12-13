import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  BellOff,
  ChevronRight,
  Inbox,
  MessageSquarePlus,
  MoreVertical,
  Pin,
  PinOff,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { formatConversationDate } from '../../utils/formatters';
import { formatCallLogPreview } from '../../utils/callHelpers';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import type { Contact, Conversation, Message } from '../../types/chat';

interface ConversationListPaneProps {
  showArchived: boolean;
  onToggleShowArchived: (show: boolean) => void;
  conversations: Conversation[];
  contactsMap: Map<string, Contact>;
  currentUserId: string;
  activeConversationId: string | null;
  onlineUserIds: Set<string>;
  typingByConversation: Map<string, string[]>;
  loading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  messageSearchResults: Message[];
  searchingMessages: boolean;
  onSelectConversation: (conversationId: string, jumpToMessageId?: string) => void;
  onNewChat: () => void;
  onNewGroup: () => void;
  onTogglePin: (conversationId: string, current: boolean) => void;
  onToggleArchive: (conversationId: string, current: boolean) => void;
  onToggleMute: (conversationId: string, current: boolean) => void;
  onRequestDeleteConversation: (conversation: Conversation) => void;
}

export const ConversationListPane: React.FC<ConversationListPaneProps> = ({
  showArchived,
  onToggleShowArchived,
  conversations,
  contactsMap,
  currentUserId,
  activeConversationId,
  onlineUserIds,
  typingByConversation,
  loading,
  searchQuery,
  onSearchChange,
  messageSearchResults,
  searchingMessages,
  onSelectConversation,
  onNewChat,
  onNewGroup,
  onTogglePin,
  onToggleArchive,
  onToggleMute,
  onRequestDeleteConversation,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'unread' | 'requests'>('all');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const handleDismiss = () => setOpenMenuId(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    window.addEventListener('click', handleDismiss);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', handleDismiss);
      window.removeEventListener('keydown', handleKey);
    };
  }, [openMenuId]);

  const conversationMap = useMemo(
    () => new Map(conversations.map((c) => [c.id, c])),
    [conversations]
  );

  const hasUnreadChats = useMemo(
    () =>
      conversations.some((conv) => {
        const display = getConversationDisplay(conv, currentUserId, contactsMap);
        const archived = display.myMembership?.is_archived ?? false;
        return !archived && !display.isIncomingRequest && conv.unread_count > 0;
      }),
    [conversations, currentUserId, contactsMap]
  );

  const incomingRequestCount = useMemo(
    () =>
      conversations.filter((conv) => {
        const display = getConversationDisplay(conv, currentUserId, contactsMap);
        const archived = display.myMembership?.is_archived ?? false;
        return !archived && display.isIncomingRequest;
      }).length,
    [conversations, currentUserId, contactsMap]
  );

  const archivedStats = useMemo(() => {
    let count = 0;
    let unread = 0;
    for (const conv of conversations) {
      const display = getConversationDisplay(conv, currentUserId, contactsMap);
      if (display.myMembership?.is_archived) {
        count += 1;
        unread += conv.unread_count;
      }
    }
    return { count, unread };
  }, [conversations, currentUserId, contactsMap]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const isArchivedMode = showArchived;

    return conversations
      .filter((conv) => {
        const display = getConversationDisplay(conv, currentUserId, contactsMap);
        const archived = display.myMembership?.is_archived ?? false;
        if (archived !== isArchivedMode) return false;

        if (!isArchivedMode) {
          if (filterMode === 'requests') {
            if (!display.isIncomingRequest) return false;
          } else {
            // Keep incoming pending requests separated in the Requests tab (Instagram-style)
            if (display.isIncomingRequest) return false;
            if (filterMode === 'unread' && conv.unread_count === 0) return false;
          }
        }

        if (!q) return true;

        const titleMatch = display.title.toLowerCase().includes(q);
        const previewMatch = (conv.last_message_preview ?? '').toLowerCase().includes(q);
        const handleMatch = display.subtitle.toLowerCase().includes(q);
        return titleMatch || previewMatch || handleMatch;
      })
      .sort((a, b) => {
        const aPinned =
          a.members.find((m) => m.user_id === currentUserId)?.is_pinned ?? false;
        const bPinned =
          b.members.find((m) => m.user_id === currentUserId)?.is_pinned ?? false;
        if (aPinned !== bPinned) return aPinned ? -1 : 1;
        return (
          new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
        );
      });
  }, [conversations, showArchived, currentUserId, contactsMap, filterMode, searchQuery]);

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      {/* Header */}
      <div className="flex min-h-[65px] items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <div className="flex items-center gap-2">
          {showArchived && (
            <button
              type="button"
              onClick={() => onToggleShowArchived(false)}
              aria-label="Back to messages"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
            {showArchived ? 'Archived' : 'Messages'}
          </h1>
        </div>
        {!showArchived && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onNewChat}
              title="New direct message"
              aria-label="New direct message"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onNewGroup}
              title="New group conversation"
              aria-label="New group conversation"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
            >
              <Users className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Search & Filter */}
      <div className="space-y-2.5 border-b border-[var(--cf-border)] px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search conversations or messages..."
            aria-label="Search conversations or messages"
            className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] py-2 pl-9 pr-8 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {!showArchived && (
          <div className="flex items-center gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-1">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                filterMode === 'all'
                  ? 'bg-[var(--cf-accent)] text-[#F5F0E5]'
                  : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <span>All Chats</span>
              {hasUnreadChats && (
                <span
                  aria-label="Unread messages"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    filterMode === 'all'
                      ? 'bg-[#86EFAC] ring-2 ring-[#F5F0E5]/30'
                      : 'bg-[#22C55E]'
                  }`}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('unread')}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                filterMode === 'unread'
                  ? 'bg-[var(--cf-accent)] text-[#F5F0E5]'
                  : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <span>Unread</span>
              {hasUnreadChats && (
                <span
                  aria-label="Unread messages"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    filterMode === 'unread'
                      ? 'bg-[#86EFAC] ring-2 ring-[#F5F0E5]/30'
                      : 'bg-[#22C55E]'
                  }`}
                />
              )}
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('requests')}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                filterMode === 'requests'
                  ? 'bg-[var(--cf-accent)] text-[#F5F0E5]'
                  : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <span>Requests</span>
              {incomingRequestCount > 0 && (
                <span
                  className={`tabular-nums flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold ${
                    filterMode === 'requests'
                      ? 'bg-[#F5F0E5] text-[var(--cf-accent)]'
                      : 'bg-[var(--cf-accent)] text-[#F5F0E5]'
                  }`}
                >
                  {incomingRequestCount > 99 ? '99+' : incomingRequestCount}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Always-visible Archived Button at top of Chats */}
      {!showArchived && !searchQuery.trim() && (
        <button
          type="button"
          onClick={() => onToggleShowArchived(true)}
          className="flex w-full shrink-0 items-center justify-between gap-3 border-b border-[var(--cf-border)] px-4 py-2.5 text-left transition-colors hover:bg-[var(--cf-surface-hover)]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--cf-canvas)] text-[var(--cf-accent)]">
              <Archive className="h-4 w-4" />
            </span>
            <span className="text-sm font-medium text-[var(--cf-ink)]">
              Archived
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {archivedStats.unread > 0 ? (
              <span className="tabular-nums flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--cf-accent)] px-1.5 text-[11px] font-semibold text-[var(--cf-accent-ink)]">
                {archivedStats.unread}
              </span>
            ) : (
              <span className="tabular-nums text-xs text-[var(--cf-muted)]">
                {archivedStats.count}
              </span>
            )}
            <ChevronRight className="h-4 w-4 text-[var(--cf-muted)]" />
          </div>
        </button>
      )}

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="space-y-1 p-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 rounded-lg p-3"
              >
                <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-[var(--cf-canvas)]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-32 animate-pulse rounded bg-[var(--cf-canvas)]" />
                  <div className="h-3 w-48 animate-pulse rounded bg-[var(--cf-canvas)]" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredConversations.length === 0 && !searchQuery.trim() ? (
          <EmptyState
            icon={
              showArchived
                ? Archive
                : filterMode === 'requests'
                  ? Inbox
                  : MessageSquarePlus
            }
            title={
              showArchived
                ? 'There is nothing here'
                : filterMode === 'requests'
                  ? 'No message requests'
                  : filterMode === 'unread'
                    ? 'All caught up'
                    : 'No conversations yet'
            }
            description={
              showArchived
                ? 'You have no archived conversations right now.'
                : filterMode === 'requests'
                  ? 'When someone new wants to message you, their request will appear here until you accept.'
                  : filterMode === 'unread'
                    ? 'You have no unread messages in your active conversations.'
                    : 'Start a direct conversation with a contact or create a group space.'
            }
            actionLabel={
              showArchived
                ? 'Go Back'
                : filterMode === 'all'
                  ? 'Start a Chat'
                  : undefined
            }
            onAction={
              showArchived
                ? () => onToggleShowArchived(false)
                : filterMode === 'all'
                  ? onNewChat
                  : undefined
            }
          />
        ) : (
          <div className="divide-y divide-[var(--cf-border)]/70">
            {filteredConversations.map((conv) => {
              const display = getConversationDisplay(conv, currentUserId, contactsMap);
              const isSelected = conv.id === activeConversationId;
              const isPinned = display.myMembership?.is_pinned ?? false;
              const isArchived = display.myMembership?.is_archived ?? false;
              const isMuted = display.myMembership?.is_muted ?? false;
              const isOnline =
                !display.isGroup &&
                !display.isPendingRequest &&
                Boolean(display.otherProfile && onlineUserIds.has(display.otherProfile.id));
              const typingNames = typingByConversation.get(conv.id) ?? [];
              const canDelete =
                conv.type === 'direct' || display.isAdmin;

              return (
                <div
                  key={conv.id}
                  className={`group relative flex items-center gap-3 px-4 py-3 transition-colors ${
                    isSelected
                      ? 'bg-[var(--cf-canvas)]'
                      : 'hover:bg-[var(--cf-surface-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuId(null);
                      onSelectConversation(conv.id);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)] rounded-lg"
                  >
                    <Avatar
                      name={display.title}
                      src={display.avatarUrl}
                      size="md"
                      isGroup={display.isGroup}
                      isOnline={isOnline}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                          {display.title}
                        </span>
                        <span className="tabular-nums shrink-0 text-[11px] text-[var(--cf-muted)]">
                          {formatConversationDate(conv.last_message_at)}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className="truncate text-xs text-[var(--cf-muted)]">
                          {typingNames.length > 0 ? (
                            <span className="font-medium text-[var(--cf-accent)]">
                              {typingNames.length === 1
                                ? `${typingNames[0]} is typing...`
                                : 'Multiple people typing...'}
                            </span>
                          ) : (
                            formatCallLogPreview(conv.last_message_preview) ||
                            conv.last_message_preview ||
                            'No messages yet'
                          )}
                        </p>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {display.isOutgoingRequest && (
                            <span className="rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--cf-muted)]">
                              Pending
                            </span>
                          )}
                          {display.isIncomingRequest && (
                            <span className="rounded-full bg-[var(--cf-accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--cf-accent)]">
                              Request
                            </span>
                          )}
                          {isPinned && (
                            <Pin
                              aria-label="Pinned"
                              className="h-3 w-3 text-[var(--cf-muted)]"
                            />
                          )}
                          {isMuted && (
                            <BellOff
                              aria-label="Muted"
                              className="h-3 w-3 text-[var(--cf-muted)]"
                            />
                          )}
                          {!display.isIncomingRequest && conv.unread_count > 0 && (
                            <span className="tabular-nums flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--cf-accent)] px-1.5 text-[11px] font-semibold text-[#F5F0E5]">
                              {conv.unread_count > 99 ? '99+' : conv.unread_count}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>

                  {/* Context Actions Trigger */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuId((prev) => (prev === conv.id ? null : conv.id));
                      }}
                      aria-label={`Actions for ${display.title}`}
                      className="rounded-md p-1.5 text-[var(--cf-muted)] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-opacity"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>

                    {openMenuId === conv.id && (
                      <div
                        role="menu"
                        className="absolute right-0 top-8 z-30 w-44 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] py-1 shadow-sm"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            onTogglePin(conv.id, isPinned);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          {isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                          <span>{isPinned ? 'Unpin thread' : 'Pin thread'}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            onToggleMute(conv.id, isMuted);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          {isMuted ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
                          <span>{isMuted ? 'Unmute alerts' : 'Mute alerts'}</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuId(null);
                            onToggleArchive(conv.id, isArchived);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          {isArchived ? (
                            <ArchiveRestore className="h-3.5 w-3.5" />
                          ) : (
                            <Archive className="h-3.5 w-3.5" />
                          )}
                          <span>{isArchived ? 'Unarchive' : 'Archive'}</span>
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenuId(null);
                              onRequestDeleteConversation(conv);
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{conv.type === 'group' ? 'Delete group' : 'Delete chat'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Global Message Search Results */}
        {searchQuery.trim().length > 0 && (
          <div className="border-t border-[var(--cf-border)] px-4 py-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--cf-muted)]">
                Message matches
              </span>
              {searchingMessages && (
                <span className="text-[11px] text-[var(--cf-muted)]">Searching...</span>
              )}
            </div>
            {!searchingMessages && messageSearchResults.length === 0 ? (
              <p className="text-xs text-[var(--cf-muted)]">
                No message text matched &ldquo;{searchQuery.trim()}&rdquo;.
              </p>
            ) : (
              <div className="space-y-1.5">
                {messageSearchResults.map((msg) => {
                  const conv = conversationMap.get(msg.conversation_id);
                  const convTitle = conv
                    ? getConversationDisplay(conv, currentUserId, contactsMap).title
                    : 'Conversation';
                  return (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => onSelectConversation(msg.conversation_id, msg.id)}
                      className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--cf-muted)]">
                        <span className="font-medium text-[var(--cf-ink)] truncate">
                          {convTitle}
                        </span>
                        <span className="tabular-nums shrink-0">
                          {formatConversationDate(msg.created_at)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[var(--cf-muted)]">
                        {msg.sender?.full_name ? `${msg.sender.full_name}: ` : ''}
                        {formatCallLogPreview(msg.content) || msg.content}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
