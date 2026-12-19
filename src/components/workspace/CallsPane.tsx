import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Info,
  MessageSquare,
  Mic,
  Pencil,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Plus,
  Radio,
  Search,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { messageService } from '../../services/messageService';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../../contexts/ToastContext';
import { formatConversationDate } from '../../utils/formatters';
import {
  formatCallDurationShort,
  parseCallLogMessage,
  type ParsedCallLog,
} from '../../utils/callHelpers';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import type { BuzzRoom, Contact, Conversation, Message } from '../../types/chat';

interface ScheduledCall {
  id: string;
  conversationId: string;
  title: string;
  callType: 'audio' | 'video';
  scheduledFor: string; // ISO string
  createdAt: string;
}

interface ParsedCallEntry {
  msg: Message;
  parsed: ParsedCallLog;
  conv: Conversation;
  display: ReturnType<typeof getConversationDisplay>;
  isOutgoing: boolean;
  isMissedForMe: boolean;
}

interface CallsPaneProps {
  currentUserId: string;
  conversations: Conversation[];
  rooms: BuzzRoom[];
  roomsMissingTable: boolean;
  loadingRooms: boolean;
  activeRoomId: string | null;
  initialShowRooms?: boolean;
  contactsMap: Map<string, Contact>;
  onlineUserIds: Set<string>;
  inCall: boolean;
  onStartCall: (params: {
    conversation: Conversation;
    callType: 'audio' | 'video';
  }) => void;
  onJoinRoom: (roomId: string) => Promise<void>;
  onOpenCreateRoom: () => void;
  onSendScheduledInvite?: (params: {
    conversationId: string;
    title: string;
    callType: 'audio' | 'video';
    scheduledFor: string;
  }) => Promise<void>;
  onOpenConversation: (conversationId: string) => void;
}

function defaultScheduleDateTime(): { date: string; time: string } {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function formatScheduledLabel(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatExactDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const CallsPane: React.FC<CallsPaneProps> = ({
  currentUserId,
  conversations,
  rooms,
  roomsMissingTable,
  loadingRooms,
  activeRoomId,
  initialShowRooms = false,
  contactsMap,
  onlineUserIds,
  inCall,
  onStartCall,
  onJoinRoom,
  onOpenCreateRoom,
  onSendScheduledInvite,
  onOpenConversation,
}) => {
  const { showToast } = useToast();

  const [callMessages, setCallMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // Quick Action States
  const [addCallOpen, setAddCallOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [roomsViewOpen, setRoomsViewOpen] = useState(initialShowRooms);
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);

  useEffect(() => {
    if (initialShowRooms) {
      setRoomsViewOpen(true);
      setAddCallOpen(false);
    }
  }, [initialShowRooms]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deletingLogs, setDeletingLogs] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Call Info Modal
  const [inspectedCall, setInspectedCall] = useState<ParsedCallEntry | null>(null);

  // Scheduled Calls (persisted per user)
  const scheduleStorageKey = `buzzchat_scheduled_calls_${currentUserId}`;
  const [scheduledCalls, setScheduledCalls] = useState<ScheduledCall[]>(() => {
    if (!currentUserId) return [];
    try {
      const raw = localStorage.getItem(`buzzchat_scheduled_calls_${currentUserId}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as ScheduledCall[]) : [];
    } catch {
      return [];
    }
  });

  // Schedule form state
  const [schedConvId, setSchedConvId] = useState('');
  const [schedCallType, setSchedCallType] = useState<'audio' | 'video'>('video');
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDate, setSchedDate] = useState(() => defaultScheduleDateTime().date);
  const [schedTime, setSchedTime] = useState(() => defaultScheduleDateTime().time);
  const [schedSendInvite, setSchedSendInvite] = useState(true);
  const [savingSchedule, setSavingSchedule] = useState(false);

  useEffect(() => {
    if (!currentUserId) return;
    try {
      const raw = localStorage.getItem(scheduleStorageKey);
      if (!raw) {
        setScheduledCalls([]);
        return;
      }
      const parsed = JSON.parse(raw);
      setScheduledCalls(Array.isArray(parsed) ? (parsed as ScheduledCall[]) : []);
    } catch {
      setScheduledCalls([]);
    }
  }, [currentUserId, scheduleStorageKey]);

  const persistScheduledCalls = (next: ScheduledCall[]) => {
    setScheduledCalls(next);
    try {
      localStorage.setItem(scheduleStorageKey, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    messageService
      .listCallHistory(currentUserId, 80)
      .then((rows) => {
        if (active) setCallMessages(rows);
      })
      .catch((err) => {
        console.error('Failed to load call history:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [conversations, currentUserId]);

  const conversationMap = useMemo(
    () => new Map(conversations.map((c) => [c.id, c])),
    [conversations]
  );

  // All accepted direct chats & group chats (for Add Call, Schedule Call, Favourites)
  const callableChats = useMemo(() => {
    return conversations
      .filter((c) => {
        if (c.request_status === 'pending') return false;
        if (c.type === 'group') {
          if (c.group_kind === 'anonymous' || c.group_kind === 'channel') {
            return false;
          }
          return c.members.some((m) => m.user_id !== currentUserId);
        }
        return true;
      })
      .map((c) => ({
        conversation: c,
        display: getConversationDisplay(c, currentUserId, contactsMap),
      }))
      .filter((item) => item.display.isGroup || Boolean(item.display.otherProfile));
  }, [conversations, currentUserId, contactsMap]);

  const favoriteChats = useMemo(
    () => callableChats.filter((item) => Boolean(item.display.myMembership?.is_favorite)),
    [callableChats]
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredCallableChats = useMemo(() => {
    if (!normalizedSearch) return callableChats;
    return callableChats.filter(
      ({ display }) =>
        display.title.toLowerCase().includes(normalizedSearch) ||
        display.subtitle.toLowerCase().includes(normalizedSearch)
    );
  }, [callableChats, normalizedSearch]);

  // Unified All + Missed calls list
  const parsedEntries = useMemo<ParsedCallEntry[]>(() => {
    return callMessages
      .map((msg) => {
        const parsed = parseCallLogMessage(msg.content);
        const conv = conversationMap.get(msg.conversation_id);
        if (!parsed || !conv) return null;
        const display = getConversationDisplay(conv, currentUserId, contactsMap);
        const isOutgoing = msg.sender_id === currentUserId;
        const isMissedForMe = !isOutgoing && parsed.outcome === 'missed';
        return {
          msg,
          parsed,
          conv,
          display,
          isOutgoing,
          isMissedForMe,
        };
      })
      .filter((item): item is ParsedCallEntry => item !== null)
      .filter((item) => {
        if (!normalizedSearch) return true;
        return (
          item.display.title.toLowerCase().includes(normalizedSearch) ||
          item.display.subtitle.toLowerCase().includes(normalizedSearch) ||
          item.parsed.callType.toLowerCase().includes(normalizedSearch) ||
          item.parsed.outcome.toLowerCase().includes(normalizedSearch)
        );
      });
  }, [
    callMessages,
    conversationMap,
    currentUserId,
    contactsMap,
    normalizedSearch,
  ]);

  const liveRoomsCount = useMemo(
    () => rooms.filter((r) => r.status === 'live').length,
    [rooms]
  );

  const filteredRooms = useMemo(() => {
    const q = normalizedSearch;
    return rooms
      .filter((r) => {
        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          r.topic.toLowerCase().includes(q) ||
          (r.community?.name ?? '').toLowerCase().includes(q) ||
          (r.host?.full_name ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'live' ? -1 : 1;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [rooms, normalizedSearch]);

  const filteredScheduledCalls = useMemo(() => {
    return scheduledCalls
      .filter((sc) => conversationMap.has(sc.conversationId))
      .filter((sc) => {
        if (!normalizedSearch) return true;
        const conv = conversationMap.get(sc.conversationId);
        const title = conv
          ? getConversationDisplay(conv, currentUserId, contactsMap).title
          : '';
        return (
          sc.title.toLowerCase().includes(normalizedSearch) ||
          title.toLowerCase().includes(normalizedSearch)
        );
      })
      .sort(
        (a, b) =>
          new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime()
      );
  }, [scheduledCalls, conversationMap, currentUserId, contactsMap, normalizedSearch]);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDeleteSelected = async (idsToDelete: string[]) => {
    if (idsToDelete.length === 0 || deletingLogs) return;
    setDeletingLogs(true);
    try {
      await messageService.deleteCallLogRecords(idsToDelete, currentUserId);
      const idSet = new Set(idsToDelete);
      setCallMessages((prev) => prev.filter((m) => !idSet.has(m.id)));
      setSelectedIds(new Set());
      if (inspectedCall && idSet.has(inspectedCall.msg.id)) {
        setInspectedCall(null);
      }
      showToast(
        idsToDelete.length === 1
          ? 'Call record deleted.'
          : `${idsToDelete.length} call records deleted.`,
        'info'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete call records.',
        'error'
      );
    } finally {
      setDeletingLogs(false);
    }
  };

  const handleConfirmClearAll = async () => {
    const allIds = callMessages.map((m) => m.id);
    await handleDeleteSelected(allIds);
    setConfirmClearAll(false);
    setEditMode(false);
  };

  const handleOpenScheduleModal = () => {
    const def = defaultScheduleDateTime();
    setSchedDate(def.date);
    setSchedTime(def.time);
    setSchedTitle('');
    setSchedCallType('video');
    setSchedSendInvite(true);
    setSchedConvId(callableChats[0]?.conversation.id ?? '');
    setScheduleOpen(true);
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedConvId || !schedDate || !schedTime || savingSchedule) return;
    const scheduledIso = new Date(`${schedDate}T${schedTime}`).toISOString();
    if (Number.isNaN(new Date(scheduledIso).getTime())) {
      showToast('Please choose a valid date and time.', 'error');
      return;
    }

    const conv = conversationMap.get(schedConvId);
    const convName = conv
      ? getConversationDisplay(conv, currentUserId, contactsMap).title
      : 'Call';
    const finalTitle =
      schedTitle.trim() ||
      `${schedCallType === 'video' ? 'Video' : 'Voice'} call with ${convName}`;

    setSavingSchedule(true);
    try {
      const entry: ScheduledCall = {
        id: crypto.randomUUID(),
        conversationId: schedConvId,
        title: finalTitle,
        callType: schedCallType,
        scheduledFor: scheduledIso,
        createdAt: new Date().toISOString(),
      };
      persistScheduledCalls([...scheduledCalls, entry]);

      if (schedSendInvite && onSendScheduledInvite) {
        await onSendScheduledInvite({
          conversationId: schedConvId,
          title: finalTitle,
          callType: schedCallType,
          scheduledFor: scheduledIso,
        });
      }

      setScheduleOpen(false);
      showToast('Call scheduled.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not schedule call.',
        'error'
      );
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleRemoveScheduled = (id: string) => {
    persistScheduledCalls(scheduledCalls.filter((s) => s.id !== id));
    showToast('Scheduled call removed.', 'info');
  };

  const allVisibleSelected =
    parsedEntries.length > 0 &&
    parsedEntries.every((entry) => selectedIds.has(entry.msg.id));

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      {/* Header */}
      <div className="flex min-h-[65px] items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <div>
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
            Calls
          </h1>
          <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
            {editMode
              ? `${selectedIds.size} selected`
              : 'All recent voice & video calls'}
          </p>
        </div>

        {editMode && (
          <button
            type="button"
            onClick={() => {
              setEditMode(false);
              setSelectedIds(new Set());
            }}
            className="rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors"
          >
            Done
          </button>
        )}
      </div>

      {/* Search Bar + 4 Quick Action Buttons (Add, Schedule, Favourites, Edit) */}
      <div className="space-y-3 border-b border-[var(--cf-border)] px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              addCallOpen
                ? 'Search people or groups to call...'
                : 'Search calls or scheduled meetings...'
            }
            aria-label="Search calls"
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

        {/* 4 Action Buttons: Add · Schedule · Rooms · Edit */}
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => {
              setAddCallOpen((prev) => !prev);
              setRoomsViewOpen(false);
              setEditMode(false);
            }}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-[11px] font-medium transition-colors ${
              addCallOpen
                ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
            }`}
          >
            <Plus className="h-4 w-4" />
            <span>Add</span>
          </button>

          <button
            type="button"
            onClick={handleOpenScheduleModal}
            className="flex flex-col items-center justify-center gap-1 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-1.5 py-2 text-[11px] font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
          >
            <Calendar className="h-4 w-4 text-[var(--cf-accent)]" />
            <span>Schedule</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRoomsViewOpen((prev) => !prev);
              setAddCallOpen(false);
              setEditMode(false);
            }}
            className={`relative flex flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-[11px] font-medium transition-colors ${
              roomsViewOpen
                ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
            }`}
          >
            <span className="relative">
              <Radio
                className={`h-4 w-4 ${
                  roomsViewOpen ? '' : 'text-[var(--cf-accent)]'
                }`}
              />
              {liveRoomsCount > 0 && (
                <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-red-500 ring-2 ring-[var(--cf-canvas)]" />
              )}
            </span>
            <span>Rooms</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditMode((prev) => {
                if (prev) setSelectedIds(new Set());
                return !prev;
              });
              setAddCallOpen(false);
              setRoomsViewOpen(false);
            }}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2 text-[11px] font-medium transition-colors ${
              editMode
                ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
            }`}
          >
            <Pencil className="h-4 w-4" />
            <span>Edit</span>
          </button>
        </div>

        {/* Edit Mode Selection Bar */}
        {editMode && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs">
            <button
              type="button"
              onClick={() => {
                if (allVisibleSelected) {
                  setSelectedIds(new Set());
                } else {
                  setSelectedIds(new Set(parsedEntries.map((e) => e.msg.id)));
                }
              }}
              className="font-medium text-[var(--cf-accent)] hover:underline"
            >
              {allVisibleSelected ? 'Deselect All' : 'Select All'}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedIds.size === 0 || deletingLogs}
                onClick={() => void handleDeleteSelected(Array.from(selectedIds))}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-danger)] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete ({selectedIds.size})</span>
              </button>

              <button
                type="button"
                disabled={callMessages.length === 0 || deletingLogs}
                onClick={() => setConfirmClearAll(true)}
                className="rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--cf-danger)] hover:opacity-90 disabled:opacity-40"
              >
                Clear All
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Buzz Rooms View (when Rooms button is active) */}
      {roomsViewOpen ? (
        <div className="flex flex-1 flex-col overflow-hidden bg-[var(--cf-surface)]">
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--cf-border)] px-4 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
              Buzz Rooms ({filteredRooms.length})
            </p>
            <button
              type="button"
              onClick={onOpenCreateRoom}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
            >
              <Plus className="h-3 w-3" />
              <span>Start Room</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {roomsMissingTable ? (
              <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 text-xs leading-relaxed text-[var(--cf-muted)]">
                Run migration <code className="font-mono">008_buzz_rooms.sql</code> in Supabase
                SQL Editor to activate live Buzz Rooms.
              </div>
            ) : loadingRooms ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-24 animate-pulse rounded-xl bg-[var(--cf-canvas)]"
                  />
                ))}
              </div>
            ) : filteredRooms.length === 0 ? (
              <EmptyState
                icon={Radio}
                title="No live or scheduled rooms"
                description="Start an instant voice stage or video room and invite friends or your community."
                actionLabel="Start a Room"
                onAction={onOpenCreateRoom}
              />
            ) : (
              filteredRooms.map((rm) => {
                const activeCount = rm.participants.filter(
                  (p) => !p.left_at && !p.is_kicked
                ).length;
                const isLive = rm.status === 'live';
                const isMine = rm.host_id === currentUserId;
                const isActive = rm.id === activeRoomId;

                return (
                  <div
                    key={rm.id}
                    className={`rounded-xl border p-3.5 space-y-2 transition-colors ${
                      isActive
                        ? 'border-[var(--cf-accent)] bg-[var(--cf-canvas)] ring-1 ring-[var(--cf-accent)]/40'
                        : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      {isLive ? (
                        <span className="inline-flex items-center gap-1 font-bold text-red-600 dark:text-red-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />
                          LIVE · {rm.room_type === 'video' ? 'Video' : 'Voice'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--cf-muted)]">
                          <Clock className="h-3 w-3" />
                          {rm.scheduled_for
                            ? formatScheduledLabel(rm.scheduled_for)
                            : 'Scheduled'}
                        </span>
                      )}
                      {rm.community?.name && (
                        <span className="truncate text-[var(--cf-muted)]">
                          {rm.community.name}
                        </span>
                      )}
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-[var(--cf-ink)]">
                        {rm.title}
                      </p>
                      {rm.topic && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-[var(--cf-muted)]">
                          {rm.topic}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--cf-muted)]">
                        {rm.room_type === 'video' ? (
                          <Video className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                        ) : (
                          <Mic className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                        )}
                        <Users className="h-3.5 w-3.5" />
                        <span className="tabular-nums">
                          {isLive ? `${activeCount} in room` : `Host: ${rm.host?.full_name || 'Member'}`}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={joiningRoomId === rm.id || (!isLive && !isMine)}
                        onClick={async () => {
                          setJoiningRoomId(rm.id);
                          try {
                            await onJoinRoom(rm.id);
                          } finally {
                            setJoiningRoomId(null);
                          }
                        }}
                        className="rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-45"
                      >
                        {joiningRoomId === rm.id
                          ? 'Joining...'
                          : isActive
                            ? 'Open Stage'
                            : isLive
                              ? 'Join'
                              : isMine
                                ? 'Start Now'
                                : 'Scheduled'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : addCallOpen ? (
        <div className="flex flex-1 flex-col overflow-hidden bg-[var(--cf-surface)]">
          <div className="flex shrink-0 items-center justify-between border-b border-[var(--cf-border)] px-4 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
              Start a call
            </p>
            <button
              type="button"
              onClick={() => setAddCallOpen(false)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--cf-muted)] hover:bg-[var(--cf-surface-hover)] hover:text-[var(--cf-ink)]"
              aria-label="Close new call view"
            >
              <X className="h-3.5 w-3.5" />
              <span>Close</span>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {filteredCallableChats.length === 0 ? (
              <EmptyState
                icon={Phone}
                title={normalizedSearch ? 'No matches found' : 'No contacts available'}
                description={
                  normalizedSearch
                    ? `No people or groups matched "${searchQuery.trim()}".`
                    : 'Accept or start a chat first to place voice and video calls.'
                }
              />
            ) : (
              <div className="divide-y divide-[var(--cf-border)]/70">
                {filteredCallableChats.map(({ conversation, display }) => {
                  const isOnline =
                    !display.isGroup &&
                    Boolean(
                      display.otherProfile && onlineUserIds.has(display.otherProfile.id)
                    );
                  return (
                    <div
                      key={conversation.id}
                      className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-[var(--cf-surface-hover)] transition-colors"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar
                          name={display.title}
                          src={display.avatarUrl}
                          size="md"
                          isGroup={display.isGroup}
                          isOnline={isOnline}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                            {display.title}
                          </p>
                          <p className="truncate text-xs text-[var(--cf-muted)]">
                            {display.isGroup
                              ? `${conversation.members.length} members`
                              : isOnline
                                ? 'Online'
                                : display.subtitle}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={inCall}
                          onClick={() => {
                            setAddCallOpen(false);
                            onStartCall({ conversation, callType: 'audio' });
                          }}
                          title="Voice call"
                          aria-label={`Voice call ${display.title}`}
                          className="rounded-lg p-2 text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)] disabled:opacity-40"
                        >
                          <Phone className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={inCall}
                          onClick={() => {
                            setAddCallOpen(false);
                            onStartCall({ conversation, callType: 'video' });
                          }}
                          title="Video call"
                          aria-label={`Video call ${display.title}`}
                          className="rounded-lg p-2 text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)] disabled:opacity-40"
                        >
                          <Video className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
      /* Main Scrollable Calls Body */
      <div className="flex-1 overflow-y-auto">

        {/* Upcoming Scheduled Calls */}
        {filteredScheduledCalls.length > 0 && (
          <section className="border-b border-[var(--cf-border)] px-4 py-3 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
              Scheduled Calls ({filteredScheduledCalls.length})
            </p>
            <div className="space-y-2">
              {filteredScheduledCalls.map((sc) => {
                const conv = conversationMap.get(sc.conversationId);
                if (!conv) return null;
                const display = getConversationDisplay(conv, currentUserId, contactsMap);
                const isPast = new Date(sc.scheduledFor).getTime() < Date.now();
                return (
                  <div
                    key={sc.id}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
                        {sc.callType === 'video' ? (
                          <Video className="h-4 w-4" />
                        ) : (
                          <Phone className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                          {sc.title}
                        </p>
                        <p className="truncate text-[11px] text-[var(--cf-muted)]">
                          {display.title} ·{' '}
                          <span className={isPast ? 'text-[var(--cf-danger)]' : ''}>
                            {formatScheduledLabel(sc.scheduledFor)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={inCall}
                        onClick={() =>
                          onStartCall({ conversation: conv, callType: sc.callType })
                        }
                        className="rounded-lg bg-[var(--cf-accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-40"
                      >
                        Start
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveScheduled(sc.id)}
                        title="Remove scheduled call"
                        aria-label="Remove scheduled call"
                        className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Unified Recent Calls List (All + Missed together) */}
        {loading ? (
          <div className="space-y-1 p-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 rounded-lg p-3">
                <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-[var(--cf-canvas)]" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-28 animate-pulse rounded bg-[var(--cf-canvas)]" />
                  <div className="h-3 w-40 animate-pulse rounded bg-[var(--cf-canvas)]" />
                </div>
              </div>
            ))}
          </div>
        ) : parsedEntries.length === 0 ? (
          <EmptyState
            icon={Phone}
            title={normalizedSearch ? 'No matching calls' : 'No recent calls'}
            description={
              normalizedSearch
                ? `No calls matched "${searchQuery.trim()}".`
                : 'Your voice, video, and missed calls will all appear here.'
            }
          />
        ) : (
          <div className="divide-y divide-[var(--cf-border)]/70">
            {parsedEntries.map((entry) => {
              const { msg, parsed, conv, display, isOutgoing, isMissedForMe } = entry;
              const isOnline =
                !display.isGroup &&
                Boolean(
                  display.otherProfile && onlineUserIds.has(display.otherProfile.id)
                );
              const isFailed =
                parsed.outcome === 'missed' || parsed.outcome === 'declined';
              const isSelected = selectedIds.has(msg.id);

              return (
                <div
                  key={msg.id}
                  className={`flex items-center justify-between gap-2 px-4 py-3 transition-colors ${
                    isSelected
                      ? 'bg-[var(--cf-accent)]/10'
                      : 'hover:bg-[var(--cf-surface-hover)]'
                  }`}
                >
                  {editMode && (
                    <button
                      type="button"
                      onClick={() => toggleSelectId(msg.id)}
                      aria-label={`Select call with ${display.title}`}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        isSelected
                          ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                          : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]'
                      }`}
                    >
                      {isSelected && <Check className="h-3.5 w-3.5" />}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (editMode) {
                        toggleSelectId(msg.id);
                      } else {
                        onOpenConversation(conv.id);
                      }
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <Avatar
                      name={display.title}
                      src={display.avatarUrl}
                      size="md"
                      isGroup={display.isGroup}
                      isOnline={isOnline}
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-sm font-semibold ${
                          isMissedForMe ? 'text-[var(--cf-danger)]' : 'text-[var(--cf-ink)]'
                        }`}
                      >
                        {display.title}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--cf-muted)]">
                        {isFailed ? (
                          <PhoneMissed className="h-3.5 w-3.5 shrink-0 text-[var(--cf-danger)]" />
                        ) : isOutgoing ? (
                          <PhoneOutgoing className="h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
                        ) : (
                          <PhoneIncoming className="h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
                        )}
                        <span className="truncate">
                          {parsed.outcome === 'missed'
                            ? isOutgoing
                              ? 'No answer'
                              : 'Missed'
                            : parsed.outcome === 'declined'
                              ? 'Declined'
                              : isOutgoing
                                ? 'Outgoing'
                                : 'Incoming'}
                          {parsed.durationSeconds > 0
                            ? ` · ${formatCallDurationShort(parsed.durationSeconds)}`
                            : ''}
                          {' · '}
                          {formatConversationDate(msg.created_at)}
                        </span>
                      </div>
                    </div>
                  </button>

                  {!editMode && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        disabled={inCall}
                        onClick={() => onStartCall({ conversation: conv, callType: 'audio' })}
                        title="Voice call"
                        aria-label={`Voice call ${display.title}`}
                        className="rounded-lg p-2 text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)] transition-colors disabled:opacity-40"
                      >
                        <Phone className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={inCall}
                        onClick={() => onStartCall({ conversation: conv, callType: 'video' })}
                        title="Video call"
                        aria-label={`Video call ${display.title}`}
                        className="rounded-lg p-2 text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)] transition-colors disabled:opacity-40"
                      >
                        <Video className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectedCall(entry)}
                        title="Call details"
                        aria-label={`Call details for ${display.title}`}
                        className="rounded-lg p-2 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-colors"
                      >
                        <Info className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Schedule Call Modal */}
      {scheduleOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Schedule a call"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!savingSchedule) setScheduleOpen(false);
          }}
        >
          <form
            onSubmit={handleCreateSchedule}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-5 text-[var(--cf-ink)] shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--cf-border)] pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[var(--cf-accent)]" />
                <h2 className="font-serif-editorial text-base font-semibold">
                  Schedule a Call
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setScheduleOpen(false)}
                aria-label="Close"
                className="rounded-lg p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {callableChats.length === 0 ? (
              <p className="text-xs text-[var(--cf-muted)]">
                Start or accept a chat first to schedule a call.
              </p>
            ) : (
              <>
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="sched-target"
                      className="block text-xs font-medium text-[var(--cf-ink)]"
                    >
                      Person or Group
                    </label>
                    <select
                      id="sched-target"
                      value={schedConvId}
                      onChange={(e) => setSchedConvId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                    >
                      {callableChats.map(({ conversation, display }) => (
                        <option key={conversation.id} value={conversation.id}>
                          {display.title}
                          {display.isGroup ? ' (Group)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-[var(--cf-ink)]">Call type</p>
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'audio', label: 'Voice Call', icon: Phone },
                          { id: 'video', label: 'Video Call', icon: Video },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = schedCallType === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSchedCallType(opt.id)}
                            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                              active
                                ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                                : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="sched-title"
                      className="block text-xs font-medium text-[var(--cf-ink)]"
                    >
                      Title (optional)
                    </label>
                    <input
                      id="sched-title"
                      type="text"
                      maxLength={60}
                      value={schedTitle}
                      onChange={(e) => setSchedTitle(e.target.value)}
                      placeholder="e.g. Project Sync, Catch up..."
                      className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="sched-date"
                        className="block text-xs font-medium text-[var(--cf-ink)]"
                      >
                        Date
                      </label>
                      <input
                        id="sched-date"
                        type="date"
                        required
                        value={schedDate}
                        onChange={(e) => setSchedDate(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-2 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sched-time"
                        className="block text-xs font-medium text-[var(--cf-ink)]"
                      >
                        Time
                      </label>
                      <input
                        id="sched-time"
                        type="time"
                        required
                        value={schedTime}
                        onChange={(e) => setSchedTime(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-2 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                      />
                    </div>
                  </div>

                  {onSendScheduledInvite && (
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--cf-muted)]">
                      <input
                        type="checkbox"
                        checked={schedSendInvite}
                        onChange={(e) => setSchedSendInvite(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--cf-accent)]"
                      />
                      <span>Send schedule invite message in chat</span>
                    </label>
                  )}
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingSchedule}
                    onClick={() => setScheduleOpen(false)}
                    className="flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingSchedule || !schedConvId}
                    className="flex-1 rounded-lg bg-[var(--cf-accent)] px-3 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
                  >
                    {savingSchedule ? 'Scheduling...' : 'Schedule'}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {/* Call Details Info Modal (from `i` button) */}
      {inspectedCall && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Call details"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setInspectedCall(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-5 text-[var(--cf-ink)] shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--cf-border)] pb-3">
              <h2 className="font-serif-editorial text-base font-semibold">
                Call Info
              </h2>
              <button
                type="button"
                onClick={() => setInspectedCall(null)}
                aria-label="Close"
                className="rounded-lg p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col items-center text-center">
              <Avatar
                name={inspectedCall.display.title}
                src={inspectedCall.display.avatarUrl}
                size="lg"
                isGroup={inspectedCall.display.isGroup}
              />
              <p className="mt-2.5 font-serif-editorial text-base font-semibold">
                {inspectedCall.display.title}
              </p>
              <p className="text-xs text-[var(--cf-muted)]">
                {inspectedCall.display.subtitle}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] divide-y divide-[var(--cf-border)] text-xs">
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-[var(--cf-muted)]">Type</span>
                <span className="font-medium capitalize">
                  {inspectedCall.display.isGroup ? 'Group ' : ''}
                  {inspectedCall.parsed.callType === 'video' ? 'Video Call' : 'Voice Call'}
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-[var(--cf-muted)]">Status</span>
                <span
                  className={`font-medium ${
                    inspectedCall.isMissedForMe ? 'text-[var(--cf-danger)]' : ''
                  }`}
                >
                  {inspectedCall.parsed.outcome === 'missed'
                    ? inspectedCall.isOutgoing
                      ? 'No answer'
                      : 'Missed'
                    : inspectedCall.parsed.outcome === 'declined'
                      ? 'Declined'
                      : inspectedCall.isOutgoing
                        ? 'Outgoing · Completed'
                        : 'Incoming · Completed'}
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2">
                <span className="text-[var(--cf-muted)]">Duration</span>
                <span className="tabular-nums font-medium">
                  {inspectedCall.parsed.durationSeconds > 0
                    ? formatCallDurationShort(inspectedCall.parsed.durationSeconds)
                    : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="flex items-center gap-1 text-[var(--cf-muted)]">
                  <Clock className="h-3 w-3" />
                  <span>Time</span>
                </span>
                <span className="tabular-nums text-right font-medium">
                  {formatExactDateTime(inspectedCall.msg.created_at)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={inCall}
                onClick={() => {
                  const conv = inspectedCall.conv;
                  setInspectedCall(null);
                  onStartCall({ conversation: conv, callType: 'audio' });
                }}
                className="flex flex-col items-center gap-1 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 text-[11px] font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] disabled:opacity-40"
              >
                <Phone className="h-4 w-4 text-[var(--cf-accent)]" />
                <span>Voice</span>
              </button>
              <button
                type="button"
                disabled={inCall}
                onClick={() => {
                  const conv = inspectedCall.conv;
                  setInspectedCall(null);
                  onStartCall({ conversation: conv, callType: 'video' });
                }}
                className="flex flex-col items-center gap-1 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 text-[11px] font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] disabled:opacity-40"
              >
                <Video className="h-4 w-4 text-[var(--cf-accent)]" />
                <span>Video</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const convId = inspectedCall.conv.id;
                  setInspectedCall(null);
                  onOpenConversation(convId);
                }}
                className="flex flex-col items-center gap-1 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 text-[11px] font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
              >
                <MessageSquare className="h-4 w-4 text-[var(--cf-accent)]" />
                <span>Chat</span>
              </button>
            </div>

            <button
              type="button"
              disabled={deletingLogs}
              onClick={() => void handleDeleteSelected([inspectedCall.msg.id])}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--cf-danger)] hover:opacity-90 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete from Call Log</span>
            </button>
          </div>
        </div>
      )}

      {/* Confirm Clear Entire Call Log */}
      <ConfirmDialog
        open={confirmClearAll}
        title="Clear entire call log"
        description="Remove all call records from your Calls page? Your chat conversations will stay intact."
        confirmLabel="Clear Call Log"
        destructive
        loading={deletingLogs}
        onConfirm={handleConfirmClearAll}
        onCancel={() => setConfirmClearAll(false)}
      />
    </div>
  );
};
