import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  ChevronDown,
  ChevronRight,
  Eraser,
  EyeOff,
  Inbox,
  Info,
  Layers,
  ListPlus,
  Lock,
  LogOut,
  Megaphone,
  MessageSquarePlus,
  MoreVertical,
  Pin,
  PinOff,
  Plus,
  Search,
  Star,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { formatConversationDate } from '../../utils/formatters';
import { formatCallLogPreview } from '../../utils/callHelpers';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import type {
  ChatList,
  Community,
  Contact,
  Conversation,
  GroupKind,
  Message,
} from '../../types/chat';

export type ChatListViewMode = 'chats' | 'archived' | 'locked';

interface ConversationListPaneProps {
  viewMode: ChatListViewMode;
  onChangeViewMode: (next: ChatListViewMode) => void;
  onRequestOpenLocked: () => void;
  onRelockChats: () => void;
  conversations: Conversation[];
  communities: Community[];
  chatLists: ChatList[];
  blockedUserIds: Set<string>;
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
  onOpenInfo: (conversationId: string) => void;
  onNewChat: () => void;
  onOpenNewSpace: (kind: GroupKind, community?: Community) => void;
  onOpenNewCommunity: () => void;
  onTogglePin: (conversationId: string, current: boolean) => void;
  onToggleFavorite: (conversationId: string, current: boolean) => void;
  onOpenAddToList: (conversation: Conversation) => void;
  onToggleMute: (conversationId: string, current: boolean) => void;
  onToggleArchive: (conversationId: string, current: boolean) => void;
  onToggleLock: (conversationId: string, current: boolean) => void;
  onRequestClearChat: (conversation: Conversation) => void;
  onToggleBlockUser: (targetUserId: string, targetName: string, currentlyBlocked: boolean) => void;
  onRequestDeleteConversation: (conversation: Conversation) => void;
}

export const ConversationListPane: React.FC<ConversationListPaneProps> = ({
  viewMode,
  onChangeViewMode,
  onRequestOpenLocked,
  onRelockChats,
  conversations,
  communities,
  chatLists,
  blockedUserIds,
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
  onOpenInfo,
  onNewChat,
  onOpenNewSpace,
  onOpenNewCommunity,
  onTogglePin,
  onToggleFavorite,
  onOpenAddToList,
  onToggleMute,
  onToggleArchive,
  onToggleLock,
  onRequestClearChat,
  onToggleBlockUser,
  onRequestDeleteConversation,
}) => {
  // 'all' | 'unread' | 'groups' | 'communities' | 'favorites' | 'requests' | 'list:<id>'
  const [filterMode, setFilterMode] = useState<string>('all');
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [expandedCommunities, setExpandedCommunities] = useState<Set<string>>(new Set());
  const createMenuRef = useRef<HTMLDivElement>(null);
  const [openMenu, setOpenMenu] = useState<{
    id: string;
    top: number;
    left: number;
    maxHeight: number;
  } | null>(null);

  // Close "+ New" dropdown on outside click or Escape
  useEffect(() => {
    if (!createMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [createMenuOpen]);

  // Reset custom list filter if that list was deleted
  useEffect(() => {
    if (filterMode.startsWith('list:')) {
      const listId = filterMode.slice(5);
      if (!chatLists.some((l) => l.id === listId)) {
        setFilterMode('all');
      }
    }
  }, [chatLists, filterMode]);

  useEffect(() => {
    if (!openMenu) return;
    const handleDismiss = () => setOpenMenu(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('click', handleDismiss);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', handleDismiss);
      window.removeEventListener('keydown', handleKey);
    };
  }, [openMenu]);

  const conversationMap = useMemo(
    () => new Map(conversations.map((c) => [c.id, c])),
    [conversations]
  );

  const activeListConvSet = useMemo(() => {
    if (!filterMode.startsWith('list:')) return null;
    const listId = filterMode.slice(5);
    const found = chatLists.find((l) => l.id === listId);
    return found ? new Set(found.conversation_ids) : new Set<string>();
  }, [filterMode, chatLists]);

  const hasUnreadChats = useMemo(
    () =>
      conversations.some((conv) => {
        const display = getConversationDisplay(conv, currentUserId, contactsMap);
        const archived = display.myMembership?.is_archived ?? false;
        const locked = display.myMembership?.is_locked ?? false;
        return !archived && !locked && !display.isIncomingRequest && conv.unread_count > 0;
      }),
    [conversations, currentUserId, contactsMap]
  );

  const hasUnreadGroups = useMemo(
    () =>
      conversations.some((conv) => {
        if (conv.type !== 'group') return false;
        const display = getConversationDisplay(conv, currentUserId, contactsMap);
        const archived = display.myMembership?.is_archived ?? false;
        const locked = display.myMembership?.is_locked ?? false;
        return !archived && !locked && conv.unread_count > 0;
      }),
    [conversations, currentUserId, contactsMap]
  );

  const incomingRequestCount = useMemo(
    () =>
      conversations.filter((conv) => {
        const display = getConversationDisplay(conv, currentUserId, contactsMap);
        const archived = display.myMembership?.is_archived ?? false;
        const locked = display.myMembership?.is_locked ?? false;
        return !archived && !locked && display.isIncomingRequest;
      }).length,
    [conversations, currentUserId, contactsMap]
  );

  const archivedStats = useMemo(() => {
    let count = 0;
    let unread = 0;
    for (const conv of conversations) {
      const display = getConversationDisplay(conv, currentUserId, contactsMap);
      if (display.myMembership?.is_archived && !display.myMembership?.is_locked) {
        count += 1;
        unread += conv.unread_count;
      }
    }
    return { count, unread };
  }, [conversations, currentUserId, contactsMap]);

  const lockedStats = useMemo(() => {
    let count = 0;
    let unread = 0;
    for (const conv of conversations) {
      const display = getConversationDisplay(conv, currentUserId, contactsMap);
      if (display.myMembership?.is_locked) {
        count += 1;
        unread += conv.unread_count;
      }
    }
    return { count, unread };
  }, [conversations, currentUserId, contactsMap]);

  const spacesByCommunity = useMemo(() => {
    const map = new Map<string, Conversation[]>();
    for (const conv of conversations) {
      if (conv.type !== 'group' || !conv.community_id) continue;
      const myMem = conv.members.find((m) => m.user_id === currentUserId);
      if (myMem?.is_archived || myMem?.is_locked) continue;
      const list = map.get(conv.community_id) ?? [];
      list.push(conv);
      map.set(conv.community_id, list);
    }
    return map;
  }, [conversations, currentUserId]);

  const filteredCommunities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return communities.filter((comm) => {
      if (!q) return true;
      if (comm.name.toLowerCase().includes(q)) return true;
      if ((comm.description ?? '').toLowerCase().includes(q)) return true;
      const linked = spacesByCommunity.get(comm.id) ?? [];
      return linked.some((s) => (s.title ?? '').toLowerCase().includes(q));
    });
  }, [communities, searchQuery, spacesByCommunity]);

  const toggleCommunity = (id: string) => {
    setExpandedCommunities((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredConversations = useMemo(() => {
    if (viewMode === 'chats' && filterMode === 'communities') {
      return [];
    }
    const q = searchQuery.trim().toLowerCase();

    return conversations
      .filter((conv) => {
        const display = getConversationDisplay(conv, currentUserId, contactsMap);
        const archived = display.myMembership?.is_archived ?? false;
        const locked = display.myMembership?.is_locked ?? false;
        const favorite = display.myMembership?.is_favorite ?? false;

        if (viewMode === 'locked') {
          if (!locked) return false;
        } else if (viewMode === 'archived') {
          if (locked || !archived) return false;
        } else {
          // Normal 'chats' view: hide locked & archived threads
          if (locked || archived) return false;

          if (filterMode === 'requests') {
            if (!display.isIncomingRequest) return false;
          } else {
            if (display.isIncomingRequest) return false;
            if (filterMode === 'unread' && conv.unread_count === 0) return false;
            if (filterMode === 'groups' && conv.type !== 'group') return false;
            if (filterMode === 'favorites' && !favorite) return false;
            if (activeListConvSet && !activeListConvSet.has(conv.id)) return false;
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
  }, [
    conversations,
    viewMode,
    currentUserId,
    contactsMap,
    filterMode,
    activeListConvSet,
    searchQuery,
  ]);

  // Never leak locked chat messages in global message search outside locked mode
  const visibleMessageSearchResults = useMemo(() => {
    if (viewMode === 'locked') return messageSearchResults;
    return messageSearchResults.filter((msg) => {
      const conv = conversationMap.get(msg.conversation_id);
      const myMem = conv?.members.find((m) => m.user_id === currentUserId);
      if (myMem?.is_locked) return false;
      if (
        myMem?.cleared_at &&
        new Date(msg.created_at).getTime() <= new Date(myMem.cleared_at).getTime()
      ) {
        return false;
      }
      return true;
    });
  }, [messageSearchResults, viewMode, conversationMap, currentUserId]);

  const activeListName = useMemo(() => {
    if (!filterMode.startsWith('list:')) return null;
    return chatLists.find((l) => l.id === filterMode.slice(5))?.name ?? null;
  }, [filterMode, chatLists]);

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      {/* Header */}
      <div className="flex min-h-[65px] items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <div className="flex items-center gap-2">
          {viewMode !== 'chats' && (
            <button
              type="button"
              onClick={() => onChangeViewMode('chats')}
              aria-label="Back to messages"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
            {viewMode === 'archived'
              ? 'Archived'
              : viewMode === 'locked'
                ? 'Locked chats'
                : 'Chats'}
          </h1>
        </div>

        {viewMode === 'chats' && (
          <div ref={createMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setCreateMenuOpen((prev) => !prev)}
              aria-expanded={createMenuOpen}
              aria-label="Create new chat, group, channel, or community"
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>

            {createMenuOpen && (
              <div className="absolute right-0 top-10 z-30 w-56 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onNewChat();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--cf-surface)]"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="font-semibold text-[var(--cf-ink)]">New Chat</p>
                    <p className="text-[10.5px] text-[var(--cf-muted)]">Direct 1-on-1 message</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onOpenNewSpace('standard');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--cf-surface)]"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
                    <Users className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="font-semibold text-[var(--cf-ink)]">New Group</p>
                    <p className="text-[10.5px] text-[var(--cf-muted)]">Standard group chat</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onOpenNewSpace('anonymous');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--cf-surface)]"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#8B5CF6]">
                    <EyeOff className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="font-semibold text-[var(--cf-ink)]">Anonymous Group</p>
                    <p className="text-[10.5px] text-[var(--cf-muted)]">Chat using masked aliases</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onOpenNewSpace('channel');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--cf-surface)]"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#F59E0B]/15 text-[#D97706] dark:text-[#FBBF24]">
                    <Megaphone className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="font-semibold text-[var(--cf-ink)]">New Channel</p>
                    <p className="text-[10.5px] text-[var(--cf-muted)]">Admin-only broadcasts</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    onOpenNewCommunity();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--cf-surface)]"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#10B981]/15 text-[#10B981]">
                    <Layers className="h-3.5 w-3.5" />
                  </span>
                  <div>
                    <p className="font-semibold text-[var(--cf-ink)]">New Community</p>
                    <p className="text-[10.5px] text-[var(--cf-muted)]">Group hub &amp; announcements</p>
                  </div>
                </button>
              </div>
            )}
          </div>
        )}

        {viewMode === 'locked' && (
          <button
            type="button"
            onClick={onRelockChats}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
          >
            <Lock className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
            <span>Lock</span>
          </button>
        )}
      </div>

      {/* Search & Scrollable Filter Pills */}
      <div className="space-y-2.5 border-b border-[var(--cf-border)] px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search chats, groups, or messages..."
            aria-label="Search chats, groups, or messages"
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

        {viewMode === 'chats' && (
          <div
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
            className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto"
          >
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                filterMode === 'all'
                  ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                  : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <span>All</span>
              {hasUnreadChats && (
                <span
                  aria-label="Unread messages"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    filterMode === 'all'
                      ? 'bg-[#86EFAC] ring-2 ring-white/30'
                      : 'bg-[#22C55E]'
                  }`}
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => setFilterMode('unread')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                filterMode === 'unread'
                  ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                  : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <span>Unread</span>
              {hasUnreadChats && (
                <span
                  aria-label="Unread messages"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    filterMode === 'unread'
                      ? 'bg-[#86EFAC] ring-2 ring-white/30'
                      : 'bg-[#22C55E]'
                  }`}
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => setFilterMode('groups')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                filterMode === 'groups'
                  ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                  : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <Users className="h-3 w-3" />
              <span>Groups</span>
              {hasUnreadGroups && (
                <span
                  aria-label="Unread group messages"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    filterMode === 'groups'
                      ? 'bg-[#86EFAC] ring-2 ring-white/30'
                      : 'bg-[#22C55E]'
                  }`}
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => setFilterMode('communities')}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                filterMode === 'communities'
                  ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                  : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>Communities</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterMode('favorites')}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                filterMode === 'favorites'
                  ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                  : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <Star className="h-3 w-3" />
              <span>Favourites</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterMode('requests')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                filterMode === 'requests'
                  ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                  : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <span>Requests</span>
              {incomingRequestCount > 0 && (
                <span
                  className={`tabular-nums flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold ${
                    filterMode === 'requests'
                      ? 'bg-[var(--cf-canvas)] text-[var(--cf-ink)]'
                      : 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                  }`}
                >
                  {incomingRequestCount > 99 ? '99+' : incomingRequestCount}
                </span>
              )}
            </button>

            {chatLists.map((list) => {
              const key = `list:${list.id}`;
              const active = filterMode === key;
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => setFilterMode(key)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                      : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                  }`}
                >
                  <span>{list.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Top Rows: Locked Chats (when >=1) + Archived (always shown) */}
      {viewMode === 'chats' && !searchQuery.trim() && (
        <div className="shrink-0 divide-y divide-[var(--cf-border)] border-b border-[var(--cf-border)]">
          {lockedStats.count > 0 && (
            <button
              type="button"
              onClick={onRequestOpenLocked}
              className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[var(--cf-surface-hover)]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--cf-canvas)] text-[var(--cf-accent)]">
                  <Lock className="h-4 w-4" />
                </span>
                <span className="text-sm font-medium text-[var(--cf-ink)]">
                  Locked chats
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {lockedStats.unread > 0 ? (
                  <span className="tabular-nums flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--cf-accent)] px-1.5 text-[11px] font-semibold text-[var(--cf-accent-ink)]">
                    {lockedStats.unread}
                  </span>
                ) : (
                  <span className="tabular-nums text-xs text-[var(--cf-muted)]">
                    {lockedStats.count}
                  </span>
                )}
                <ChevronRight className="h-4 w-4 text-[var(--cf-muted)]" />
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => onChangeViewMode('archived')}
            className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[var(--cf-surface-hover)]"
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
        </div>
      )}

      {/* Conversation List */}
      <div
        onScroll={() => {
          if (openMenu) setOpenMenu(null);
        }}
        className="flex-1 overflow-y-auto"
      >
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
        ) : viewMode === 'chats' && filterMode === 'communities' ? (
          filteredCommunities.length === 0 ? (
            <EmptyState
              icon={Layers}
              title={searchQuery.trim() ? 'No matching communities' : 'No communities yet'}
              description={
                searchQuery.trim()
                  ? `No community matched "${searchQuery.trim()}".`
                  : 'Create a Community to organize related groups and announcement channels in one hub.'
              }
              actionLabel={!searchQuery.trim() ? 'New Community' : undefined}
              onAction={!searchQuery.trim() ? onOpenNewCommunity : undefined}
            />
          ) : (
            <div className="space-y-2.5 p-3">
              {filteredCommunities.map((comm) => {
                const linked = spacesByCommunity.get(comm.id) ?? [];
                const expanded =
                  expandedCommunities.has(comm.id) || Boolean(searchQuery.trim());
                const isAdmin = comm.members.some(
                  (m) => m.user_id === currentUserId && m.role === 'admin'
                );

                return (
                  <div
                    key={comm.id}
                    className="overflow-hidden rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)]/70"
                  >
                    <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleCommunity(comm.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#10B981]/18 text-[#10B981]">
                          <Layers className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                            {comm.name}
                          </p>
                          <p className="truncate text-[11px] text-[var(--cf-muted)]">
                            {comm.members.length}{' '}
                            {comm.members.length === 1 ? 'member' : 'members'} ·{' '}
                            {linked.length} {linked.length === 1 ? 'space' : 'spaces'}
                          </p>
                        </div>
                        {expanded ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-[var(--cf-muted)]" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--cf-muted)]" />
                        )}
                      </button>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => onOpenNewSpace('standard', comm)}
                          title="Add group or channel to community"
                          aria-label={`Add space to ${comm.name}`}
                          className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] p-1.5 text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {expanded && (
                      <div className="space-y-1 border-t border-[var(--cf-border)]/70 bg-[var(--cf-surface)]/50 p-1.5">
                        {linked.length === 0 ? (
                          <p className="px-3 py-2 text-[11px] text-[var(--cf-muted)]">
                            No linked groups or channels yet.
                          </p>
                        ) : (
                          linked.map((space) => {
                            const spaceDisplay = getConversationDisplay(
                              space,
                              currentUserId,
                              contactsMap
                            );
                            const kind = space.group_kind ?? 'standard';
                            const isActive = space.id === activeConversationId;
                            return (
                              <button
                                key={space.id}
                                type="button"
                                onClick={() => onSelectConversation(space.id)}
                                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                                  isActive
                                    ? 'bg-[var(--cf-canvas)] ring-1 ring-[var(--cf-accent)]/35'
                                    : 'hover:bg-[var(--cf-surface-hover)]'
                                }`}
                              >
                                {spaceDisplay.avatarUrl ? (
                                  <Avatar
                                    name={spaceDisplay.title}
                                    src={spaceDisplay.avatarUrl}
                                    size="sm"
                                    isGroup
                                  />
                                ) : kind === 'anonymous' ? (
                                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6]/15 text-[#8B5CF6]">
                                    <EyeOff className="h-3.5 w-3.5" />
                                  </span>
                                ) : kind === 'channel' ? (
                                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F59E0B]/15 text-[#D97706] dark:text-[#FBBF24]">
                                    <Megaphone className="h-3.5 w-3.5" />
                                  </span>
                                ) : (
                                  <Avatar name={spaceDisplay.title} size="sm" isGroup />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      <span className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                                        {spaceDisplay.title}
                                      </span>
                                      {kind === 'anonymous' && (
                                        <span className="shrink-0 rounded-full bg-[#8B5CF6]/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#8B5CF6]">
                                          Anon
                                        </span>
                                      )}
                                      {kind === 'channel' && (
                                        <span className="shrink-0 rounded-full bg-[#F59E0B]/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
                                          Channel
                                        </span>
                                      )}
                                    </div>
                                    <span className="tabular-nums shrink-0 text-[10px] text-[var(--cf-muted)]">
                                      {formatConversationDate(space.last_message_at)}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 flex items-center justify-between gap-2">
                                    <p className="truncate text-[11px] text-[var(--cf-muted)]">
                                      {formatCallLogPreview(space.last_message_preview) ||
                                        space.last_message_preview ||
                                        'No messages yet'}
                                    </p>
                                    {space.unread_count > 0 && (
                                      <span className="tabular-nums flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-[var(--cf-accent)] px-1 text-[10px] font-semibold text-[var(--cf-accent-ink)]">
                                        {space.unread_count > 99 ? '99+' : space.unread_count}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : filteredConversations.length === 0 && !searchQuery.trim() ? (
          <EmptyState
            icon={
              viewMode === 'archived'
                ? Archive
                : viewMode === 'locked'
                  ? Lock
                  : filterMode === 'groups'
                    ? Users
                    : filterMode === 'favorites'
                      ? Star
                      : filterMode === 'requests'
                        ? Inbox
                        : MessageSquarePlus
            }
            title={
              viewMode === 'archived'
                ? 'There is nothing here'
                : viewMode === 'locked'
                  ? 'No locked chats'
                  : filterMode === 'groups'
                    ? 'No groups yet'
                    : filterMode === 'favorites'
                      ? 'No favourite chats yet'
                      : activeListName
                        ? `No chats in "${activeListName}"`
                        : filterMode === 'requests'
                          ? 'No message requests'
                          : filterMode === 'unread'
                            ? 'All caught up'
                            : 'No conversations yet'
            }
            description={
              viewMode === 'archived'
                ? 'You have no archived conversations right now.'
                : viewMode === 'locked'
                  ? 'Use the chat menu to lock private threads behind your PIN.'
                  : filterMode === 'groups'
                    ? 'Tap + New above to create a Group, Anonymous Group, or Channel.'
                    : filterMode === 'favorites'
                      ? 'Open the 3-dot menu on any chat and tap "Add to favourites".'
                      : activeListName
                        ? 'Use "Add to list" in any chat menu to organize conversations here.'
                        : filterMode === 'requests'
                          ? 'When someone new wants to message you, their request will appear here until you accept.'
                          : filterMode === 'unread'
                            ? 'You have no unread messages in your active conversations.'
                            : 'Start a direct conversation with a contact or create a group, channel, or community.'
            }
            actionLabel={
              viewMode !== 'chats'
                ? 'Go Back'
                : filterMode === 'groups'
                  ? 'New Group'
                  : filterMode === 'all'
                    ? 'Start a Chat'
                    : undefined
            }
            onAction={
              viewMode !== 'chats'
                ? () => onChangeViewMode('chats')
                : filterMode === 'groups'
                  ? () => onOpenNewSpace('standard')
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
              const isFavorite = display.myMembership?.is_favorite ?? false;
              const isLocked = display.myMembership?.is_locked ?? false;
              const groupKind = display.isGroup ? (conv.group_kind ?? 'standard') : null;
              const otherUserId = !display.isGroup ? display.otherProfile?.id ?? null : null;
              const isBlocked = Boolean(otherUserId && blockedUserIds.has(otherUserId));
              const isOnline =
                !display.isGroup &&
                !display.isPendingRequest &&
                !isBlocked &&
                Boolean(display.otherProfile && onlineUserIds.has(display.otherProfile.id));
              const typingNames = typingByConversation.get(conv.id) ?? [];
              const menuIsOpen = openMenu?.id === conv.id;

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
                      setOpenMenu(null);
                      onSelectConversation(conv.id);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)] rounded-lg"
                  >
                    {!display.avatarUrl && groupKind === 'anonymous' ? (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6]/15 text-[#8B5CF6]">
                        <EyeOff className="h-4.5 w-4.5" />
                      </div>
                    ) : !display.avatarUrl && groupKind === 'channel' ? (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F59E0B]/15 text-[#D97706] dark:text-[#FBBF24]">
                        <Megaphone className="h-4.5 w-4.5" />
                      </div>
                    ) : (
                      <Avatar
                        name={display.title}
                        src={display.avatarUrl}
                        size="md"
                        isGroup={display.isGroup}
                        isOnline={isOnline}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                            {display.title}
                          </span>
                          {groupKind === 'anonymous' && (
                            <span className="shrink-0 rounded-full bg-[#8B5CF6]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#8B5CF6]">
                              Anon
                            </span>
                          )}
                          {groupKind === 'channel' && (
                            <span className="shrink-0 rounded-full bg-[#F59E0B]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
                              Channel
                            </span>
                          )}
                          {isFavorite && (
                            <Star
                              aria-label="Favourite"
                              className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400"
                            />
                          )}
                        </div>
                        <span className="tabular-nums shrink-0 text-[11px] text-[var(--cf-muted)]">
                          {formatConversationDate(conv.last_message_at)}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p className="truncate text-xs text-[var(--cf-muted)]">
                          {isBlocked ? (
                            <span className="italic text-[var(--cf-danger)]/85">
                              Blocked contact
                            </span>
                          ) : typingNames.length > 0 ? (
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
                            <span className="tabular-nums flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--cf-accent)] px-1.5 text-[11px] font-semibold text-[var(--cf-accent-ink)]">
                              {conv.unread_count > 99 ? '99+' : conv.unread_count}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>

                  {/* Context Actions Trigger (All 10 WhatsApp-style Actions) */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (openMenu?.id === conv.id) {
                          setOpenMenu(null);
                          return;
                        }
                        const rect = e.currentTarget.getBoundingClientRect();
                        const menuW = 196;
                        const estimatedH = 330;
                        const pad = 8;
                        const maxHeight = Math.max(200, window.innerHeight - pad * 2);
                        const effectiveH = Math.min(estimatedH, maxHeight);
                        const left = Math.max(
                          pad,
                          Math.min(rect.right - menuW, window.innerWidth - menuW - pad)
                        );
                        let top = rect.bottom + 4;
                        if (top + effectiveH > window.innerHeight - pad) {
                          const aboveTop = rect.top - effectiveH - 4;
                          top =
                            aboveTop >= pad
                              ? aboveTop
                              : Math.max(pad, window.innerHeight - effectiveH - pad);
                        }
                        setOpenMenu({ id: conv.id, top, left, maxHeight });
                      }}
                      aria-label={`Actions for ${display.title}`}
                      className="rounded-md p-1.5 text-[var(--cf-muted)] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-opacity"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>

                    {menuIsOpen &&
                      createPortal(
                        <div
                          role="menu"
                          onClick={(e) => e.stopPropagation()}
                          style={{
                            position: 'fixed',
                            top: `${openMenu.top}px`,
                            left: `${openMenu.left}px`,
                            maxHeight: `${openMenu.maxHeight}px`,
                          }}
                          className="z-50 w-48 overflow-y-auto rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] py-1 shadow-xl"
                        >
                        {/* 1. Pin chat */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenu(null);
                            onTogglePin(conv.id, isPinned);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          {isPinned ? (
                            <PinOff className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          ) : (
                            <Pin className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          )}
                          <span>{isPinned ? 'Unpin chat' : 'Pin chat'}</span>
                        </button>

                        {/* 2. Add to favourites */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenu(null);
                            onToggleFavorite(conv.id, isFavorite);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          <Star
                            className={`h-3.5 w-3.5 ${
                              isFavorite
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-[var(--cf-muted)]'
                            }`}
                          />
                          <span>
                            {isFavorite ? 'Remove favourite' : 'Add to favourites'}
                          </span>
                        </button>

                        {/* 3. Add to list */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenAddToList(conv);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          <ListPlus className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          <span>Add to list</span>
                        </button>

                        {/* 4. Mute */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenu(null);
                            onToggleMute(conv.id, isMuted);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          {isMuted ? (
                            <Bell className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          ) : (
                            <BellOff className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          )}
                          <span>{isMuted ? 'Unmute' : 'Mute'}</span>
                        </button>

                        {/* 5. Archive */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenu(null);
                            onToggleArchive(conv.id, isArchived);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          {isArchived ? (
                            <ArchiveRestore className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          ) : (
                            <Archive className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          )}
                          <span>{isArchived ? 'Unarchive' : 'Archive'}</span>
                        </button>

                        {/* 6. Lock chat */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenu(null);
                            onToggleLock(conv.id, isLocked);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          {isLocked ? (
                            <Unlock className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          ) : (
                            <Lock className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          )}
                          <span>{isLocked ? 'Unlock chat' : 'Lock chat'}</span>
                        </button>

                        <div className="my-1 border-t border-[var(--cf-border)]" />

                        {/* 7. Info */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenInfo(conv.id);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          <Info className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          <span>Info</span>
                        </button>

                        <div className="my-1 border-t border-[var(--cf-border)]" />

                        {/* 8. Clear chat */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenu(null);
                            onRequestClearChat(conv);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]"
                        >
                          <Eraser className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                          <span>Clear chat</span>
                        </button>

                        {/* 9. Block (Direct chats only) */}
                        {otherUserId && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenu(null);
                              onToggleBlockUser(otherUserId, display.title, isBlocked);
                            }}
                            className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)]"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            <span>{isBlocked ? 'Unblock' : 'Block'}</span>
                          </button>
                        )}

                        {/* 10. Delete chat / Delete or Leave group */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenu(null);
                            onRequestDeleteConversation(conv);
                          }}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)]"
                        >
                          {conv.type === 'group' && !display.isAdmin ? (
                            <>
                              <LogOut className="h-3.5 w-3.5" />
                              <span>Exit group</span>
                            </>
                          ) : (
                            <>
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>
                                {conv.type === 'group' ? 'Delete group' : 'Delete chat'}
                              </span>
                            </>
                          )}
                        </button>
                      </div>,
                        document.body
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
            {!searchingMessages && visibleMessageSearchResults.length === 0 ? (
              <p className="text-xs text-[var(--cf-muted)]">
                No message text matched &ldquo;{searchQuery.trim()}&rdquo;.
              </p>
            ) : (
              <div className="space-y-1.5">
                {visibleMessageSearchResults.map((msg) => {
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
