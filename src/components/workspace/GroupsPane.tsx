import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellOff,
  ChevronDown,
  ChevronRight,
  EyeOff,
  Layers,
  Megaphone,
  Pin,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { formatConversationDate } from '../../utils/formatters';
import { formatCallLogPreview } from '../../utils/callHelpers';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import type {
  Community,
  Contact,
  Conversation,
  GroupKind,
} from '../../types/chat';

type SpaceFilter = 'all' | 'standard' | 'anonymous' | 'channel' | 'communities';

interface GroupsPaneProps {
  conversations: Conversation[];
  communities: Community[];
  loading: boolean;
  activeConversationId: string | null;
  contactsMap: Map<string, Contact>;
  currentUserId: string;
  onSelectConversation: (conversationId: string) => void;
  onOpenNewSpace: (kind: GroupKind, community?: Community) => void;
  onOpenNewCommunity: () => void;
}

export const GroupsPane: React.FC<GroupsPaneProps> = ({
  conversations,
  communities,
  loading,
  activeConversationId,
  contactsMap,
  currentUserId,
  onSelectConversation,
  onOpenNewSpace,
  onOpenNewCommunity,
}) => {
  const [filter, setFilter] = useState<SpaceFilter>('all');
  const [query, setQuery] = useState('');
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [expandedCommunities, setExpandedCommunities] = useState<Set<string>>(
    () => new Set()
  );
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!createMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [createMenuOpen]);

  // All group-type spaces (standard groups, anonymous groups, channels)
  const groupSpaces = useMemo(() => {
    return conversations
      .filter((c) => c.type === 'group')
      .filter((c) => {
        const myMem = c.members.find((m) => m.user_id === currentUserId);
        return !myMem?.is_archived && !myMem?.is_locked;
      })
      .sort((a, b) => {
        const aPin = a.members.find((m) => m.user_id === currentUserId)?.is_pinned ? 1 : 0;
        const bPin = b.members.find((m) => m.user_id === currentUserId)?.is_pinned ? 1 : 0;
        if (aPin !== bPin) return bPin - aPin;
        return (
          new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
        );
      });
  }, [conversations, currentUserId]);

  const unreadByKind = useMemo(() => {
    const counts = { all: 0, standard: 0, anonymous: 0, channel: 0 };
    groupSpaces.forEach((c) => {
      const k = c.group_kind ?? 'standard';
      counts.all += c.unread_count;
      counts[k] += c.unread_count;
    });
    return counts;
  }, [groupSpaces]);

  const q = query.trim().toLowerCase();

  const filteredSpaces = useMemo(() => {
    if (filter === 'communities') return [];
    return groupSpaces.filter((conv) => {
      const kind = conv.group_kind ?? 'standard';
      if (filter !== 'all' && kind !== filter) return false;
      if (!q) return true;
      const title = (conv.title ?? '').toLowerCase();
      const desc = (conv.description ?? '').toLowerCase();
      const preview = (conv.last_message_preview ?? '').toLowerCase();
      return title.includes(q) || desc.includes(q) || preview.includes(q);
    });
  }, [groupSpaces, filter, q]);

  const filteredCommunities = useMemo(() => {
    if (filter !== 'all' && filter !== 'communities') return [];
    return communities.filter((comm) => {
      if (!q) return true;
      return (
        comm.name.toLowerCase().includes(q) ||
        comm.description.toLowerCase().includes(q)
      );
    });
  }, [communities, filter, q]);

  const spacesByCommunity = useMemo(() => {
    const map = new Map<string, Conversation[]>();
    groupSpaces.forEach((conv) => {
      if (!conv.community_id) return;
      const list = map.get(conv.community_id) ?? [];
      list.push(conv);
      map.set(conv.community_id, list);
    });
    return map;
  }, [groupSpaces]);

  const toggleCommunity = (commId: string) => {
    setExpandedCommunities((prev) => {
      const next = new Set(prev);
      if (next.has(commId)) next.delete(commId);
      else next.add(commId);
      return next;
    });
  };

  const renderSpaceBadge = (kind: GroupKind) => {
    if (kind === 'anonymous') {
      return (
        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#8B5CF6]/15 px-1.5 py-[1px] text-[10px] font-semibold text-[#8B5CF6]">
          <EyeOff className="h-2.5 w-2.5" />
          <span>Anon</span>
        </span>
      );
    }
    if (kind === 'channel') {
      return (
        <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#F59E0B]/15 px-1.5 py-[1px] text-[10px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
          <Megaphone className="h-2.5 w-2.5" />
          <span>Channel</span>
        </span>
      );
    }
    return null;
  };

  const renderSpaceRow = (conv: Conversation, compact = false) => {
    const display = getConversationDisplay(conv, currentUserId, contactsMap);
    const active = conv.id === activeConversationId;
    const isPinned = Boolean(display.myMembership?.is_pinned);
    const isMuted = Boolean(display.myMembership?.is_muted);
    const kind = conv.group_kind ?? 'standard';
    const preview =
      formatCallLogPreview(conv.last_message_preview) ||
      conv.last_message_preview ||
      display.subtitle;

    return (
      <button
        key={conv.id}
        type="button"
        onClick={() => onSelectConversation(conv.id)}
        className={`flex w-full items-center gap-3 rounded-xl text-left transition-colors ${
          compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
        } ${
          active
            ? 'bg-[var(--cf-accent)]/14 border border-[var(--cf-accent)]/35'
            : 'border border-transparent hover:bg-[var(--cf-surface)]'
        }`}
      >
        <div className="relative shrink-0">
          {kind === 'anonymous' && !display.avatarUrl ? (
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#8B5CF6]/18 text-[#8B5CF6]">
              <EyeOff className="h-4.5 w-4.5" />
            </div>
          ) : kind === 'channel' && !display.avatarUrl ? (
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F59E0B]/18 text-[#D97706] dark:text-[#FBBF24]">
              <Megaphone className="h-4.5 w-4.5" />
            </div>
          ) : (
            <Avatar
              name={display.title}
              src={display.avatarUrl}
              size={compact ? 'sm' : 'md'}
              isGroup
            />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                {display.title}
              </span>
              {renderSpaceBadge(kind)}
            </div>
            <span className="shrink-0 text-[11px] tabular-nums text-[var(--cf-muted)]">
              {formatConversationDate(conv.last_message_at)}
            </span>
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-2">
            <p className="truncate text-xs text-[var(--cf-muted)]">{preview}</p>
            <div className="flex shrink-0 items-center gap-1.5">
              {isPinned && <Pin className="h-3 w-3 text-[var(--cf-muted)]" />}
              {isMuted && <BellOff className="h-3 w-3 text-[var(--cf-muted)]" />}
              {conv.unread_count > 0 && (
                <span className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-[var(--cf-accent)] px-1.5 text-[10px] font-bold text-[var(--cf-accent-ink,#F5F0E5)] tabular-nums">
                  {conv.unread_count > 99 ? '99+' : conv.unread_count}
                </span>
              )}
            </div>
          </div>
        </div>
      </button>
    );
  };

  return (
    <section
      aria-label="Groups, Anonymous Groups, Channels, and Communities"
      className="flex h-full w-full flex-col bg-[var(--cf-canvas)]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--cf-border)] px-4 py-3.5">
        <div>
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)] leading-tight">
            Groups
          </h1>
          <p className="text-[11px] text-[var(--cf-muted)]">
            Groups, Anonymous, Channels & Communities
          </p>
        </div>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setCreateMenuOpen((prev) => !prev)}
            aria-expanded={createMenuOpen}
            aria-label="Create new space"
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors"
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
                  <p className="text-[10.5px] text-[var(--cf-muted)]">Group hub & announcements</p>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Search + Filter Pills */}
      <div className="border-b border-[var(--cf-border)] px-3.5 py-2.5 space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search groups, channels, communities..."
            className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 pl-8.5 pr-3 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
          />
        </div>

        <div
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
          className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto"
        >
          {(
            [
              { id: 'all', label: 'All', dot: unreadByKind.all > 0 },
              { id: 'standard', label: 'Groups', dot: unreadByKind.standard > 0 },
              { id: 'anonymous', label: 'Anonymous', dot: unreadByKind.anonymous > 0 },
              { id: 'channel', label: 'Channels', dot: unreadByKind.channel > 0 },
              { id: 'communities', label: 'Communities', dot: false },
            ] as const
          ).map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`relative inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink,#F5F0E5)]'
                    : 'bg-[var(--cf-surface)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                }`}
              >
                <span>{pill.label}</span>
                {pill.dot && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      active ? 'bg-white' : 'bg-[var(--cf-accent)]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Unified Scroll List */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2.5 space-y-3">
        {loading ? (
          <div className="space-y-2 p-2">
            <div className="h-14 animate-pulse rounded-xl bg-[var(--cf-surface)]" />
            <div className="h-14 animate-pulse rounded-xl bg-[var(--cf-surface)]" />
            <div className="h-14 animate-pulse rounded-xl bg-[var(--cf-surface)]" />
          </div>
        ) : filteredCommunities.length === 0 && filteredSpaces.length === 0 ? (
          <EmptyState
            icon={
              filter === 'anonymous'
                ? EyeOff
                : filter === 'channel'
                  ? Megaphone
                  : filter === 'communities'
                    ? Layers
                    : Users
            }
            title={
              filter === 'anonymous'
                ? 'No anonymous groups yet'
                : filter === 'channel'
                  ? 'No channels yet'
                  : filter === 'communities'
                    ? 'No communities yet'
                    : 'No groups yet'
            }
            description="Tap + New above to create a Group, Anonymous Group, Channel, or Community."
          />
        ) : (
          <>
            {/* Communities Section */}
            {filteredCommunities.length > 0 && (
              <div className="space-y-2">
                {filter === 'all' && (
                  <p className="px-2 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                    Communities ({filteredCommunities.length})
                  </p>
                )}
                {filteredCommunities.map((comm) => {
                  const linked = spacesByCommunity.get(comm.id) ?? [];
                  const expanded =
                    filter === 'communities' || expandedCommunities.has(comm.id);
                  const isAdmin = comm.members.some(
                    (m) => m.user_id === currentUserId && m.role === 'admin'
                  );

                  return (
                    <div
                      key={comm.id}
                      className="overflow-hidden rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)]/55"
                    >
                      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => toggleCommunity(comm.id)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#10B981]/18 text-[#10B981]">
                            <Layers className="h-4.5 w-4.5" />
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
                            className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-1.5 text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      {expanded && (
                        <div className="border-t border-[var(--cf-border)]/70 bg-[var(--cf-canvas)]/70 p-1.5 space-y-1">
                          {linked.length === 0 ? (
                            <p className="px-3 py-2 text-[11px] text-[var(--cf-muted)]">
                              No linked groups yet.
                            </p>
                          ) : (
                            linked.map((space) => renderSpaceRow(space, true))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Groups / Anonymous / Channels List */}
            {filteredSpaces.length > 0 && (
              <div className="space-y-1">
                {filter === 'all' && filteredCommunities.length > 0 && (
                  <p className="px-2 pt-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                    Groups & Channels ({filteredSpaces.length})
                  </p>
                )}
                {filteredSpaces.map((conv) => renderSpaceRow(conv))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
