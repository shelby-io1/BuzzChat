import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  EyeOff,
  Layers,
  MapPin,
  Megaphone,
  Plus,
  Radio,
  Search,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { formatConversationDate } from '../../utils/formatters';
import { formatCallLogPreview } from '../../utils/callHelpers';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import type {
  BuzzEvent,
  Community,
  Contact,
  Conversation,
  GroupKind,
} from '../../types/chat';

export type HubFilter = 'all' | 'groups' | 'channels' | 'communities' | 'events';
type EventSubFilter = 'discover' | 'going' | 'hosting' | 'past';

interface HubPaneProps {
  conversations: Conversation[];
  communities: Community[];
  events: BuzzEvent[];
  eventsMissingTable: boolean;
  loading: boolean;
  loadingEvents: boolean;
  activeConversationId: string | null;
  activeEventId: string | null;
  contactsMap: Map<string, Contact>;
  currentUserId: string;
  initialFilter?: HubFilter;
  onSelectConversation: (conversationId: string) => void;
  onSelectEvent: (eventId: string) => void;
  onOpenNewSpace: (kind: GroupKind, community?: Community) => void;
  onOpenNewCommunity: () => void;
  onOpenCreateEvent: (communityId?: string | null) => void;
}

export const HubPane: React.FC<HubPaneProps> = ({
  conversations,
  communities,
  events,
  eventsMissingTable,
  loading,
  loadingEvents,
  activeConversationId,
  activeEventId,
  contactsMap,
  currentUserId,
  initialFilter = 'all',
  onSelectConversation,
  onSelectEvent,
  onOpenNewSpace,
  onOpenNewCommunity,
  onOpenCreateEvent,
}) => {
  const [filter, setFilter] = useState<HubFilter>(initialFilter);
  const [eventSubFilter, setEventSubFilter] = useState<EventSubFilter>('discover');
  const [query, setQuery] = useState('');
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [expandedCommunities, setExpandedCommunities] = useState<Set<string>>(new Set());
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    if (!createMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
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

  const groupSpaces = useMemo(
    () =>
      conversations
        .filter((c) => {
          if (c.type !== 'group') return false;
          const myMem = c.members.find((m) => m.user_id === currentUserId);
          if (myMem?.is_archived || myMem?.is_locked) return false;
          return true;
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
        }),
    [conversations, currentUserId]
  );

  const unreadStats = useMemo(() => {
    let all = 0;
    let groups = 0;
    let channels = 0;
    for (const c of groupSpaces) {
      if (c.unread_count <= 0) continue;
      all += c.unread_count;
      if ((c.group_kind ?? 'standard') === 'channel') channels += c.unread_count;
      else groups += c.unread_count;
    }
    return { all, groups, channels };
  }, [groupSpaces]);

  const spacesByCommunity = useMemo(() => {
    const map = new Map<string, Conversation[]>();
    for (const conv of groupSpaces) {
      if (!conv.community_id) continue;
      const list = map.get(conv.community_id) ?? [];
      list.push(conv);
      map.set(conv.community_id, list);
    }
    return map;
  }, [groupSpaces]);

  const q = query.trim().toLowerCase();

  const filteredSpaces = useMemo(() => {
    if (filter === 'communities' || filter === 'events') return [];
    return groupSpaces.filter((conv) => {
      const kind = conv.group_kind ?? 'standard';
      if (filter === 'groups' && kind === 'channel') return false;
      if (filter === 'channels' && kind !== 'channel') return false;
      if (!q) return true;
      const title = (conv.title ?? '').toLowerCase();
      const preview = (conv.last_message_preview ?? '').toLowerCase();
      return title.includes(q) || preview.includes(q);
    });
  }, [groupSpaces, filter, q]);

  const filteredCommunities = useMemo(() => {
    if (filter !== 'all' && filter !== 'communities') return [];
    return communities.filter((comm) => {
      if (!q) return true;
      if (comm.name.toLowerCase().includes(q)) return true;
      if ((comm.description ?? '').toLowerCase().includes(q)) return true;
      const linked = spacesByCommunity.get(comm.id) ?? [];
      return linked.some((s) => (s.title ?? '').toLowerCase().includes(q));
    });
  }, [communities, filter, q, spacesByCommunity]);

  const subEventCountByParentId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of events) {
      if (ev.parent_event_id) {
        counts.set(ev.parent_event_id, (counts.get(ev.parent_event_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [events]);

  const filteredEvents = useMemo(() => {
    if (filter !== 'all' && filter !== 'events') return [];
    const now = Date.now();
    return events.filter((ev) => {
      // Hide nested sub-events from top-level feed unless searching
      if (ev.parent_event_id && !q) return false;

      const isPast = new Date(ev.ends_at).getTime() < now;
      const myRsvp = ev.rsvps.find((r) => r.user_id === currentUserId);
      const isHost =
        ev.creator_id === currentUserId ||
        ev.hosts.some((h) => h.user_id === currentUserId);

      if (filter === 'all') {
        if (isPast || ev.status === 'cancelled') return false;
      } else {
        if (eventSubFilter === 'past') {
          if (!isPast && ev.status !== 'cancelled') return false;
        } else if (eventSubFilter === 'going') {
          if (isPast || !myRsvp || (myRsvp.status !== 'going' && myRsvp.status !== 'waitlist')) {
            return false;
          }
        } else if (eventSubFilter === 'hosting') {
          if (!isHost) return false;
        } else {
          if (isPast || ev.status === 'cancelled') return false;
        }
      }

      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        ev.location.toLowerCase().includes(q) ||
        (ev.community?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [events, filter, eventSubFilter, currentUserId, q]);

  const toggleCommunity = (id: string) => {
    setExpandedCommunities((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderSpaceRow = (conv: Conversation, nested = false) => {
    const display = getConversationDisplay(conv, currentUserId, contactsMap);
    const kind = conv.group_kind ?? 'standard';
    const isActive = conv.id === activeConversationId;

    return (
      <button
        key={conv.id}
        type="button"
        onClick={() => onSelectConversation(conv.id)}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
          nested ? 'py-2' : ''
        } ${
          isActive
            ? 'bg-[var(--cf-canvas)] ring-1 ring-[var(--cf-accent)]/35'
            : 'hover:bg-[var(--cf-surface-hover)]'
        }`}
      >
        {display.avatarUrl ? (
          <Avatar
            name={display.title}
            src={display.avatarUrl}
            size={nested ? 'sm' : 'md'}
            isGroup
          />
        ) : kind === 'anonymous' ? (
          <span
            className={`flex shrink-0 items-center justify-center rounded-full bg-[#8B5CF6]/15 text-[#8B5CF6] ${
              nested ? 'h-8 w-8' : 'h-10 w-10'
            }`}
          >
            <EyeOff className={nested ? 'h-3.5 w-3.5' : 'h-4.5 w-4.5'} />
          </span>
        ) : kind === 'channel' ? (
          <span
            className={`flex shrink-0 items-center justify-center rounded-full bg-[#F59E0B]/15 text-[#D97706] dark:text-[#FBBF24] ${
              nested ? 'h-8 w-8' : 'h-10 w-10'
            }`}
          >
            <Megaphone className={nested ? 'h-3.5 w-3.5' : 'h-4.5 w-4.5'} />
          </span>
        ) : (
          <Avatar name={display.title} size={nested ? 'sm' : 'md'} isGroup />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                {display.title}
              </span>
              {kind === 'anonymous' && (
                <span className="shrink-0 rounded-full bg-[#8B5CF6]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#8B5CF6]">
                  Anon
                </span>
              )}
              {kind === 'channel' && (
                <span className="shrink-0 rounded-full bg-[#F59E0B]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#D97706] dark:text-[#FBBF24]">
                  Channel
                </span>
              )}
            </div>
            <span className="tabular-nums shrink-0 text-[11px] text-[var(--cf-muted)]">
              {formatConversationDate(conv.last_message_at)}
            </span>
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-2">
            <p className="truncate text-xs text-[var(--cf-muted)]">
              {formatCallLogPreview(conv.last_message_preview) ||
                conv.last_message_preview ||
                'No messages yet'}
            </p>
            {conv.unread_count > 0 && (
              <span className="tabular-nums flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--cf-accent)] px-1.5 text-[11px] font-semibold text-[var(--cf-accent-ink)]">
                {conv.unread_count > 99 ? '99+' : conv.unread_count}
              </span>
            )}
          </div>
        </div>
      </button>
    );
  };

  const renderEventCard = (ev: BuzzEvent) => {
    const start = new Date(ev.starts_at);
    const month = start.toLocaleDateString(undefined, { month: 'short' }).toUpperCase();
    const day = start.getDate();
    const timeStr = start.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
    const goingCount = ev.rsvps.filter((r) => r.status === 'going').length;
    const myRsvp = ev.rsvps.find((r) => r.user_id === currentUserId);
    const isActive = ev.id === activeEventId;

    return (
      <button
        key={ev.id}
        type="button"
        onClick={() => onSelectEvent(ev.id)}
        className={`w-full overflow-hidden rounded-xl border text-left transition-all ${
          isActive
            ? 'border-[var(--cf-accent)] bg-[var(--cf-canvas)] ring-1 ring-[var(--cf-accent)]/40'
            : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] hover:bg-[var(--cf-surface-hover)]'
        }`}
      >
        <div
          className="relative flex h-14 items-start justify-between p-2.5"
          style={{
            background: `linear-gradient(135deg, ${ev.cover_color || '#3D4B59'}, rgba(20,25,21,0.85))`,
          }}
        >
          <div className="rounded-lg bg-[#F5F0E5] px-2 py-0.5 text-center leading-tight text-[#282B25] shadow-xs">
            <p className="text-[9px] font-bold">{month}</p>
            <p className="text-xs font-bold tabular-nums">{day}</p>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-medium text-[#F5F0E5]">
            {ev.event_mode === 'online' ? (
              <>
                <Radio className="h-2.5 w-2.5" />
                <span>Online</span>
              </>
            ) : (
              <>
                <MapPin className="h-2.5 w-2.5" />
                <span>In-Person</span>
              </>
            )}
          </span>
        </div>

        <div className="p-3 space-y-1">
          <p className="truncate text-sm font-semibold text-[var(--cf-ink)]">
            {ev.title}
          </p>
          <p className="truncate text-[11px] text-[var(--cf-muted)]">
            {timeStr} · {ev.community?.name || (ev.event_mode === 'online' ? 'Buzz Room' : ev.location)}
          </p>
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5">
              <span className="tabular-nums text-[11px] text-[var(--cf-muted)]">
                {goingCount} going
              </span>
              {(subEventCountByParentId.get(ev.id) ?? 0) > 0 && (
                <span className="rounded-full bg-[var(--cf-accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--cf-accent)]">
                  {subEventCountByParentId.get(ev.id)} Sub-Events
                </span>
              )}
            </div>
            {ev.status === 'cancelled' ? (
              <span className="rounded-full bg-[var(--cf-danger-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-danger)]">
                Cancelled
              </span>
            ) : myRsvp?.status === 'going' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cf-accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-accent-ink)]">
                <Check className="h-2.5 w-2.5" />
                <span>Going</span>
              </span>
            ) : myRsvp?.status === 'waitlist' ? (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                Waitlist
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-[var(--cf-accent)]">
                View &amp; RSVP
              </span>
            )}
          </div>
        </div>
      </button>
    );
  };

  return (
    <section
      aria-label="Hub"
      className="flex h-full flex-col bg-[var(--cf-surface)]"
    >
      {/* Header */}
      <div className="flex min-h-[65px] items-center justify-between gap-2 border-b border-[var(--cf-border)] px-4 py-3.5">
        <div>
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)] leading-tight">
            Hub
          </h1>
          <p className="text-[11px] text-[var(--cf-muted)]">
            Groups, Channels, Communities &amp; Events
          </p>
        </div>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setCreateMenuOpen((prev) => !prev)}
            aria-expanded={createMenuOpen}
            aria-label="Create new group, channel, community, or event"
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
                  <p className="text-[10.5px] text-[var(--cf-muted)]">Group hub &amp; announcements</p>
                </div>
              </button>

              <div className="my-1 border-t border-[var(--cf-border)]" />

              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  onOpenCreateEvent(null);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--cf-surface)]"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#3D4B59]/18 text-[#3D4B59] dark:text-[#93C5FD]">
                  <Calendar className="h-3.5 w-3.5" />
                </span>
                <div>
                  <p className="font-semibold text-[var(--cf-ink)]">Create Event</p>
                  <p className="text-[10.5px] text-[var(--cf-muted)]">Online or in-person meetup</p>
                </div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Search + Scrollable Filter Pills */}
      <div className="border-b border-[var(--cf-border)] px-4 py-3 space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search groups, channels, communities, events..."
            aria-label="Search Hub"
            className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] py-2 pl-9 pr-8 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
          className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1.5"
        >
          {(
            [
              { id: 'all', label: 'All', dot: unreadStats.all > 0 },
              { id: 'groups', label: 'Groups', dot: unreadStats.groups > 0 },
              { id: 'channels', label: 'Channels', dot: unreadStats.channels > 0 },
              { id: 'communities', label: 'Communities', dot: false },
              { id: 'events', label: 'Events', dot: false },
            ] as const
          ).map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                }`}
              >
                <span>{pill.label}</span>
                {pill.dot && (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      active ? 'bg-[#86EFAC] ring-2 ring-white/30' : 'bg-[#22C55E]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {filter === 'events' && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'discover', label: 'Upcoming' },
                { id: 'going', label: 'Going' },
                { id: 'hosting', label: 'Hosting' },
                { id: 'past', label: 'Past' },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setEventSubFilter(sub.id)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  eventSubFilter === sub.id
                    ? 'bg-[var(--cf-accent)]/18 text-[var(--cf-accent)] font-semibold'
                    : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-4">
        {loading || (filter === 'events' && loadingEvents) ? (
          <div className="space-y-2 p-1">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-14 animate-pulse rounded-xl bg-[var(--cf-canvas)]"
              />
            ))}
          </div>
        ) : filter === 'events' && eventsMissingTable ? (
          <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 text-xs leading-relaxed text-[var(--cf-muted)]">
            Run migration <code className="font-mono">007_buzz_events.sql</code> in Supabase
            SQL Editor to activate Buzz Events.
          </div>
        ) : filteredCommunities.length === 0 &&
          filteredSpaces.length === 0 &&
          filteredEvents.length === 0 ? (
          <EmptyState
            icon={
              filter === 'events'
                ? Calendar
                : filter === 'channels'
                  ? Megaphone
                  : filter === 'communities'
                    ? Layers
                    : Users
            }
            title={
              filter === 'events'
                ? 'No events yet'
                : filter === 'channels'
                  ? 'No channels yet'
                  : filter === 'communities'
                    ? 'No communities yet'
                    : 'Nothing in your Hub yet'
            }
            description={
              filter === 'events'
                ? 'Create an online or in-person event, invite friends, and manage RSVPs.'
                : 'Tap + New above to create a Group, Anonymous Group, Channel, Community, or Event.'
            }
            actionLabel={filter === 'events' ? 'Create Event' : undefined}
            onAction={filter === 'events' ? () => onOpenCreateEvent(null) : undefined}
          />
        ) : (
          <>
            {/* Upcoming Events */}
            {filteredEvents.length > 0 && (
              <div className="space-y-2">
                {filter === 'all' && (
                  <div className="flex items-center justify-between px-1">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                      Upcoming Events ({filteredEvents.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setFilter('events')}
                      className="text-[11px] font-semibold text-[var(--cf-accent)] hover:underline"
                    >
                      See all
                    </button>
                  </div>
                )}
                {(filter === 'all' ? filteredEvents.slice(0, 3) : filteredEvents).map(
                  renderEventCard
                )}
              </div>
            )}

            {/* Communities */}
            {filteredCommunities.length > 0 && (
              <div className="space-y-2">
                {filter === 'all' && (
                  <p className="px-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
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
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenCreateEvent(comm.id)}
                              title="Create community event"
                              aria-label={`Create event in ${comm.name}`}
                              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] p-1.5 text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)]"
                            >
                              <Calendar className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenNewSpace('standard', comm)}
                              title="Add group or channel to community"
                              aria-label={`Add space to ${comm.name}`}
                              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] p-1.5 text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {expanded && (
                        <div className="space-y-1 border-t border-[var(--cf-border)]/70 bg-[var(--cf-surface)]/50 p-1.5">
                          {linked.length === 0 ? (
                            <p className="px-3 py-2 text-[11px] text-[var(--cf-muted)]">
                              No linked groups or channels yet.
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

            {/* Groups & Channels */}
            {filteredSpaces.length > 0 && (
              <div className="space-y-1">
                {filter === 'all' && (filteredCommunities.length > 0 || filteredEvents.length > 0) && (
                  <p className="px-1 pt-1 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                    Groups &amp; Channels ({filteredSpaces.length})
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
