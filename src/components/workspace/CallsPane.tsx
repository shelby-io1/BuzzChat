import React, { useEffect, useMemo, useState } from 'react';
import {
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Plus,
  Video,
  X,
} from 'lucide-react';
import { messageService } from '../../services/messageService';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { formatConversationDate } from '../../utils/formatters';
import { formatCallDurationShort, parseCallLogMessage } from '../../utils/callHelpers';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import type { Contact, Conversation, Message, Profile } from '../../types/chat';

interface CallsPaneProps {
  currentUserId: string;
  conversations: Conversation[];
  contactsMap: Map<string, Contact>;
  onlineUserIds: Set<string>;
  inCall: boolean;
  onStartCall: (params: {
    conversationId: string;
    peer: Profile;
    callType: 'audio' | 'video';
  }) => void;
  onOpenConversation: (conversationId: string) => void;
}

export const CallsPane: React.FC<CallsPaneProps> = ({
  currentUserId,
  conversations,
  contactsMap,
  onlineUserIds,
  inCall,
  onStartCall,
  onOpenConversation,
}) => {
  const [callMessages, setCallMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'missed'>('all');
  const [newCallOpen, setNewCallOpen] = useState(false);

  const seenStorageKey = `buzzchat_missed_calls_seen_${currentUserId}`;
  const [seenMissedAt, setSeenMissedAt] = useState<number>(() => {
    if (!currentUserId) return 0;
    const raw = window.localStorage.getItem(`buzzchat_missed_calls_seen_${currentUserId}`);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  });

  useEffect(() => {
    if (!currentUserId) return;
    const raw = window.localStorage.getItem(seenStorageKey);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    setSeenMissedAt(Number.isFinite(parsed) ? parsed : 0);
  }, [currentUserId, seenStorageKey]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    messageService
      .listCallHistory(60)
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
  }, [conversations]);

  const conversationMap = useMemo(
    () => new Map(conversations.map((c) => [c.id, c])),
    [conversations]
  );

  // Connected direct chat partners available for quick calling
  const callableChats = useMemo(() => {
    return conversations
      .filter((c) => c.type === 'direct' && c.request_status !== 'pending')
      .map((c) => ({
        conversation: c,
        display: getConversationDisplay(c, currentUserId, contactsMap),
      }))
      .filter((item) => Boolean(item.display.otherProfile));
  }, [conversations, currentUserId, contactsMap]);

  const parsedEntries = useMemo(() => {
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
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .filter((item) => (filter === 'missed' ? item.isMissedForMe : true));
  }, [callMessages, conversationMap, currentUserId, contactsMap, filter]);

  // Only count unseen incoming missed calls from active conversations
  const unseenMissedCount = useMemo(() => {
    return callMessages.reduce((acc, msg) => {
      const parsed = parseCallLogMessage(msg.content);
      if (!parsed || !conversationMap.has(msg.conversation_id)) return acc;
      const isOutgoing = msg.sender_id === currentUserId;
      const createdMs = new Date(msg.created_at).getTime();
      if (!isOutgoing && parsed.outcome === 'missed' && createdMs > seenMissedAt) {
        return acc + 1;
      }
      return acc;
    }, 0);
  }, [callMessages, conversationMap, currentUserId, seenMissedAt]);

  // Clear the unseen missed badge once the user views the Missed tab
  useEffect(() => {
    if (filter !== 'missed' || loading || unseenMissedCount === 0) return;
    const now = Date.now();
    setSeenMissedAt(now);
    window.localStorage.setItem(seenStorageKey, String(now));
  }, [filter, loading, unseenMissedCount, seenStorageKey]);

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      {/* Header */}
      <div className="flex min-h-[65px] items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
          Calls
        </h1>
        <button
          type="button"
          onClick={() => setNewCallOpen((prev) => !prev)}
          title="New call"
          aria-label="Start a new call"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
        >
          {newCallOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          <span>{newCallOpen ? 'Close' : 'New Call'}</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="border-b border-[var(--cf-border)] px-4 py-3">
        <div className="flex items-center gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-1">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`flex-1 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
              filter === 'all'
                ? 'bg-[var(--cf-accent)] text-[#F5F0E5]'
                : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setFilter('missed')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
              filter === 'missed'
                ? 'bg-[var(--cf-accent)] text-[#F5F0E5]'
                : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
            }`}
          >
            <span>Missed</span>
            {unseenMissedCount > 0 && (
              <span
                className={`tabular-nums flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold ${
                  filter === 'missed'
                    ? 'bg-[#F5F0E5] text-[var(--cf-accent)]'
                    : 'bg-[var(--cf-danger)] text-[#F5F0E5]'
                }`}
              >
                {unseenMissedCount > 99 ? '99+' : unseenMissedCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Quick Start Call Drawer */}
      {newCallOpen && (
        <div className="border-b border-[var(--cf-border)] bg-[var(--cf-canvas)]/60 p-3 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
            Start a call
          </p>
          {callableChats.length === 0 ? (
            <p className="text-xs text-[var(--cf-muted)] py-1">
              Accept or start a chat first to place voice and video calls.
            </p>
          ) : (
            <div className="max-h-48 overflow-y-auto divide-y divide-[var(--cf-border)]/60 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)]">
              {callableChats.map(({ conversation, display }) => {
                const peer = display.otherProfile!;
                const isOnline = onlineUserIds.has(peer.id);
                return (
                  <div
                    key={conversation.id}
                    className="flex items-center justify-between gap-2 px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar
                        name={display.title}
                        src={display.avatarUrl}
                        size="xs"
                        isOnline={isOnline}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                          {display.title}
                        </p>
                        <p className="truncate text-[11px] text-[var(--cf-muted)]">
                          {isOnline ? 'Online' : `@${peer.username}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={inCall}
                        onClick={() => {
                          setNewCallOpen(false);
                          onStartCall({
                            conversationId: conversation.id,
                            peer,
                            callType: 'audio',
                          });
                        }}
                        title="Voice call"
                        aria-label={`Voice call ${display.title}`}
                        className="rounded-lg p-1.5 text-[var(--cf-accent)] hover:bg-[var(--cf-surface)] disabled:opacity-40"
                      >
                        <Phone className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={inCall}
                        onClick={() => {
                          setNewCallOpen(false);
                          onStartCall({
                            conversationId: conversation.id,
                            peer,
                            callType: 'video',
                          });
                        }}
                        title="Video call"
                        aria-label={`Video call ${display.title}`}
                        className="rounded-lg p-1.5 text-[var(--cf-accent)] hover:bg-[var(--cf-surface)] disabled:opacity-40"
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
      )}

      {/* Call History List */}
      <div className="flex-1 overflow-y-auto">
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
            title={filter === 'missed' ? 'No missed calls' : 'No recent calls'}
            description={
              filter === 'missed'
                ? 'You have not missed any voice or video calls.'
                : 'Your voice and video calls will appear here for quick callback.'
            }
          />
        ) : (
          <div className="divide-y divide-[var(--cf-border)]/70">
            {parsedEntries.map(({ msg, parsed, conv, display, isOutgoing, isMissedForMe }) => {
              const peer = display.otherProfile;
              const isOnline = Boolean(peer && onlineUserIds.has(peer.id));
              const isFailed = parsed.outcome === 'missed' || parsed.outcome === 'declined';

              return (
                <div
                  key={msg.id}
                  className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-[var(--cf-surface-hover)] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenConversation(conv.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <Avatar
                      name={display.title}
                      src={display.avatarUrl}
                      size="md"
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

                  {peer && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={inCall}
                        onClick={() =>
                          onStartCall({
                            conversationId: conv.id,
                            peer,
                            callType: 'audio',
                          })
                        }
                        title="Voice call"
                        aria-label={`Voice call ${display.title}`}
                        className="rounded-lg p-2 text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)] transition-colors disabled:opacity-40"
                      >
                        <Phone className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={inCall}
                        onClick={() =>
                          onStartCall({
                            conversationId: conv.id,
                            peer,
                            callType: 'video',
                          })
                        }
                        title="Video call"
                        aria-label={`Video call ${display.title}`}
                        className="rounded-lg p-2 text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)] transition-colors disabled:opacity-40"
                      >
                        <Video className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
