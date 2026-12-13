import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Clock,
  FileText,
  Filter,
  Hash,
  Inbox,
  Lock,
  MessageSquare,
  Paperclip,
  QrCode,
  Search,
  Send,
  Trash2,
  User,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { contactService } from '../../services/contactService';
import { searchService } from '../../services/searchService';
import { Avatar } from '../ui/Avatar';
import { QrScannerModal } from '../modals/QrScannerModal';
import { formatConversationDate } from '../../utils/formatters';
import type {
  Conversation,
  GlobalSearchCategory,
  GlobalSearchResult,
  Profile,
} from '../../types/chat';

interface SearchPaneProps {
  currentUserId: string;
  initialQuery?: string;
  conversations: Conversation[];
  onlineUserIds: Set<string>;
  onStartDirectChat: (targetUserId: string) => Promise<void>;
  onOpenConversation: (conversationId: string) => void;
  onInspectProfile: (profile: Profile) => void;
  onOpenShareHandle: () => void;
  onOpenTab?: (tab: 'groups' | 'buzz') => void;
}

const SEARCH_CATEGORIES: Array<{ id: GlobalSearchCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'people', label: 'People' },
  { id: 'conversations', label: 'Chats' },
  { id: 'messages', label: 'Messages' },
  { id: 'groups', label: 'Groups' },
  { id: 'communities', label: 'Communities' },
  { id: 'channels', label: 'Channels' },
  { id: 'buzz', label: 'Buzz' },
  { id: 'files', label: 'Files' },
];

const PAGE_SIZE = 25;

function highlightText(text: string, query: string): React.ReactNode {
  const clean = query.trim().replace(/^@+/, '');
  if (!clean || !text) return text;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    part.toLowerCase() === clean.toLowerCase() ? (
      <mark
        key={idx}
        className="rounded bg-[var(--cf-accent)]/25 px-0.5 text-[var(--cf-ink)] font-semibold"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export const SearchPane: React.FC<SearchPaneProps> = ({
  currentUserId,
  initialQuery = '',
  conversations,
  onlineUserIds,
  onStartDirectChat,
  onOpenConversation,
  onInspectProfile,
  onOpenShareHandle,
  onOpenTab,
}) => {
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [category, setCategory] = useState<GlobalSearchCategory>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [dateRange, setDateRange] = useState<'any' | '24h' | '7d' | '30d'>('any');
  const [fileType, setFileType] = useState<
    'all' | 'image' | 'audio' | 'video' | 'document'
  >('all');

  const [globalResults, setGlobalResults] = useState<GlobalSearchResult[]>([]);
  const [peopleResults, setPeopleResults] = useState<Profile[]>([]);
  const [missingGlobalRpc, setMissingGlobalRpc] = useState(false);
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    searchService.getRecentSearches()
  );

  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (initialQuery) {
      setSearchQuery(initialQuery);
      setCategory('people');
    }
  }, [initialQuery]);

  const normalizedQuery = searchQuery.trim().replace(/^@+/, '');

  const dateFromIso = useMemo(() => {
    if (dateRange === 'any') return null;
    const ms =
      dateRange === '24h'
        ? 24 * 3600 * 1000
        : dateRange === '7d'
          ? 7 * 24 * 3600 * 1000
          : 30 * 24 * 3600 * 1000;
    return new Date(Date.now() - ms).toISOString();
  }, [dateRange]);

  useEffect(() => {
    if (!normalizedQuery) {
      setGlobalResults([]);
      setPeopleResults([]);
      setHasMore(false);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        if (category === 'people') {
          const users = await contactService.searchDirectoryUsers(
            normalizedQuery,
            currentUserId
          );
          if (!active) return;
          setPeopleResults(users);
          setGlobalResults([]);
          setHasMore(false);
          setRecentSearches(searchService.addRecentSearch(searchQuery));
        } else {
          const res = await searchService.searchGlobal({
            query: normalizedQuery,
            category,
            dateFrom: dateFromIso,
            fileType,
            limit: PAGE_SIZE,
            offset: 0,
          });
          if (!active) return;
          if (res.missingRpc) {
            setMissingGlobalRpc(true);
            const users = await contactService.searchDirectoryUsers(
              normalizedQuery,
              currentUserId
            );
            if (!active) return;
            setPeopleResults(users);
            setGlobalResults([]);
            setHasMore(false);
          } else {
            setMissingGlobalRpc(false);
            setGlobalResults(res.results);
            setPeopleResults([]);
            setHasMore(res.results.length === PAGE_SIZE);
          }
          setRecentSearches(searchService.addRecentSearch(searchQuery));
        }
      } catch (err: unknown) {
        if (active) {
          setSearchError(
            err instanceof Error ? err.message : 'Search failed. Please try again.'
          );
        }
      } finally {
        if (active) setSearching(false);
      }
    }, 280);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [normalizedQuery, category, dateFromIso, fileType, currentUserId, searchQuery]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore || !normalizedQuery || category === 'people') return;
    setLoadingMore(true);
    try {
      const res = await searchService.searchGlobal({
        query: normalizedQuery,
        category,
        dateFrom: dateFromIso,
        fileType,
        limit: PAGE_SIZE,
        offset: globalResults.length,
      });
      setGlobalResults((prev) => [...prev, ...res.results]);
      setHasMore(res.results.length === PAGE_SIZE);
    } catch (err: unknown) {
      setSearchError(err instanceof Error ? err.message : 'Could not load more results.');
    } finally {
      setLoadingMore(false);
    }
  };

  const directChatByPeerId = useMemo(() => {
    const map = new Map<string, Conversation>();
    for (const conv of conversations) {
      if (conv.type !== 'direct') continue;
      const other = conv.members.find((m) => m.user_id !== currentUserId);
      if (other) map.set(other.user_id, conv);
    }
    return map;
  }, [conversations, currentUserId]);

  const handlePersonAction = async (userId: string) => {
    const existing = directChatByPeerId.get(userId);
    if (existing) {
      onOpenConversation(existing.id);
      return;
    }
    setBusyUserId(userId);
    try {
      await onStartDirectChat(userId);
    } finally {
      setBusyUserId(null);
    }
  };

  const handleOpenGlobalResult = (item: GlobalSearchResult) => {
    if (item.category === 'people') {
      void handlePersonAction(item.item_id);
      return;
    }
    if (item.conversation_id) {
      onOpenConversation(item.conversation_id);
      return;
    }
    if (item.category === 'buzz') {
      onOpenTab?.('buzz');
      return;
    }
    if (item.category === 'communities') {
      onOpenTab?.('groups');
    }
  };

  const categoryIcon = (cat: GlobalSearchResult['category']) => {
    switch (cat) {
      case 'people':
        return <User className="h-3.5 w-3.5" />;
      case 'conversations':
      case 'messages':
        return <MessageSquare className="h-3.5 w-3.5" />;
      case 'groups':
      case 'communities':
        return <Users className="h-3.5 w-3.5" />;
      case 'channels':
        return <Hash className="h-3.5 w-3.5" />;
      case 'buzz':
        return <Zap className="h-3.5 w-3.5" />;
      case 'files':
        return <Paperclip className="h-3.5 w-3.5" />;
    }
  };

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      {/* Header */}
      <div className="flex min-h-[65px] items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <div>
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
            Global Search
          </h1>
          <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
            Search people, messages, groups, communities, Buzz posts &amp; files
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowFilters((prev) => !prev)}
          aria-label="Toggle search filters"
          title="Filters"
          className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
            showFilters || dateRange !== 'any' || fileType !== 'all'
              ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]'
              : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
          }`}
        >
          <Filter className="h-4 w-4" />
        </button>
      </div>

      {/* Search Input & Category Pills */}
      <div className="border-b border-[var(--cf-border)] px-4 py-3 space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search @username, messages, groups, files..."
            aria-label="Global search"
            className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] py-2 pl-9 pr-8 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {SEARCH_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                category === cat.id
                  ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                  : 'border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Optional Filters */}
        {showFilters && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div>
              <label className="block text-[10px] font-medium text-[var(--cf-muted)]">
                Timeframe
              </label>
              <select
                value={dateRange}
                onChange={(e) =>
                  setDateRange(e.target.value as 'any' | '24h' | '7d' | '30d')
                }
                className="mt-0.5 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2 py-1 text-xs text-[var(--cf-ink)]"
              >
                <option value="any">Any time</option>
                <option value="24h">Last 24 hours</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-medium text-[var(--cf-muted)]">
                File type
              </label>
              <select
                value={fileType}
                onChange={(e) =>
                  setFileType(
                    e.target.value as 'all' | 'image' | 'audio' | 'video' | 'document'
                  )
                }
                className="mt-0.5 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2 py-1 text-xs text-[var(--cf-ink)]"
              >
                <option value="all">All files</option>
                <option value="image">Images</option>
                <option value="audio">Audio / Voice</option>
                <option value="video">Video</option>
                <option value="document">Documents</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Results Area */}
      <div className="flex-1 overflow-y-auto">
        {!normalizedQuery ? (
          <div className="p-5 space-y-4">
            {recentSearches.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                    Recent searches
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      searchService.clearRecentSearches();
                      setRecentSearches([]);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Clear</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentSearches.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setSearchQuery(item)}
                      className="rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1 text-xs text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 space-y-2">
              <p className="text-xs font-semibold text-[var(--cf-ink)]">
                Privacy-enforced global search
              </p>
              <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                Search across authorized chats, messages, files, groups, communities, Buzz posts, and people. Locked chats, blocked accounts, and private emails are never exposed.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
                  <Camera className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--cf-ink)]">
                    Scan a QR code
                  </p>
                  <p className="text-xs text-[var(--cf-muted)]">
                    Use your camera or upload a QR photo to find someone instantly
                  </p>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onOpenShareHandle}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
                  <QrCode className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--cf-ink)]">
                    Share my @username &amp; QR
                  </p>
                  <p className="text-xs text-[var(--cf-muted)]">
                    Let friends scan your QR or open your invite link
                  </p>
                </div>
              </div>
            </button>
          </div>
        ) : searching ? (
          <div className="p-4 space-y-2.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-[var(--cf-canvas)]" />
            ))}
          </div>
        ) : searchError ? (
          <div className="p-5">
            <div className="rounded-xl border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] p-4 text-xs text-[var(--cf-danger)]">
              {searchError}
            </div>
          </div>
        ) : category === 'people' || missingGlobalRpc ? (
          peopleResults.length === 0 ? (
            <div className="p-6 text-center space-y-1.5">
              <p className="text-sm font-medium text-[var(--cf-ink)]">No people found</p>
              <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                No account matched &ldquo;{searchQuery.trim()}&rdquo;.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--cf-border)]/70">
              {peopleResults.map((user) => {
                const existing = directChatByPeerId.get(user.id);
                const isPending = existing?.request_status === 'pending';
                const isOutgoingPending =
                  isPending && existing?.requested_by === currentUserId;
                const isIncomingPending =
                  isPending && existing?.requested_by !== currentUserId;
                const isConnected = Boolean(existing && !isPending);
                const isPrivateAccount = Boolean(user.is_private_account);
                const isPrivateLocked = isPrivateAccount && !isConnected;

                return (
                  <div
                    key={user.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--cf-surface-hover)] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectProfile(user)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <Avatar
                        name={user.full_name}
                        src={user.avatar_url}
                        size="md"
                        isOnline={!isPrivateLocked && onlineUserIds.has(user.id)}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                            {highlightText(user.full_name, searchQuery)}
                          </p>
                          {isPrivateAccount && (
                            <Lock className="h-3 w-3 shrink-0 text-[var(--cf-muted)]" />
                          )}
                        </div>
                        <p className="truncate text-xs text-[var(--cf-muted)]">
                          @{highlightText(user.username, searchQuery)}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={busyUserId === user.id}
                      onClick={() => void handlePersonAction(user.id)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-medium text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
                    >
                      {isConnected ? (
                        <>
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>Message</span>
                        </>
                      ) : isOutgoingPending ? (
                        <>
                          <Clock className="h-3.5 w-3.5" />
                          <span>Pending</span>
                        </>
                      ) : isIncomingPending ? (
                        <>
                          <Inbox className="h-3.5 w-3.5" />
                          <span>Review</span>
                        </>
                      ) : isPrivateAccount ? (
                        <>
                          <Send className="h-3.5 w-3.5" />
                          <span>Request</span>
                        </>
                      ) : (
                        <>
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>Message</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )
        ) : globalResults.length === 0 ? (
          <div className="p-6 text-center space-y-1.5">
            <FileText className="mx-auto h-7 w-7 text-[var(--cf-muted)]/60" />
            <p className="text-sm font-medium text-[var(--cf-ink)]">No results found</p>
            <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
              Nothing matched &ldquo;{searchQuery.trim()}&rdquo; in this category.
            </p>
          </div>
        ) : (
          <>
            <div className="divide-y divide-[var(--cf-border)]/70">
              {globalResults.map((item) => (
                <button
                  key={`${item.category}-${item.item_id}`}
                  type="button"
                  onClick={() => handleOpenGlobalResult(item)}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
                >
                  {item.category === 'people' || item.avatar_url ? (
                    <Avatar name={item.title} src={item.avatar_url} size="sm" />
                  ) : (
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-accent)]">
                      {categoryIcon(item.category)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                        {highlightText(item.title, searchQuery)}
                      </p>
                      <span className="shrink-0 rounded-full bg-[var(--cf-canvas)] px-2 py-0.5 text-[10px] font-medium capitalize text-[var(--cf-muted)]">
                        {item.category}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-[var(--cf-muted)]">
                      {highlightText(item.subtitle, searchQuery)} ·{' '}
                      {formatConversationDate(item.created_at)}
                    </p>
                    {item.snippet && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-[var(--cf-ink)]/85">
                        {highlightText(item.snippet, searchQuery)}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>

            {hasMore && (
              <div className="p-4 text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-4 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] disabled:opacity-50"
                >
                  {loadingMore ? 'Loading more...' : 'Load more results'}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Live Camera & Gallery QR Code Scanner */}
      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(username) => {
          setCategory('people');
          setSearchQuery(username);
        }}
        onSwitchToMyQr={onOpenShareHandle}
      />
    </div>
  );
};
