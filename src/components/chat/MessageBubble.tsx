import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  CheckCheck,
  Download,
  FileText,
  Flag,
  Forward,
  Pencil,
  Phone,
  PhoneOff,
  Pin,
  Reply,
  RotateCcw,
  SmilePlus,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { formatFileSize, formatMessageTime, isSafeUrl } from '../../utils/formatters';
import {
  formatCallDurationShort,
  formatCallLogPreview,
  parseCallLogMessage,
} from '../../utils/callHelpers';
import { parsePollMessageMarker } from '../../utils/pollHelpers';
import {
  parseEventMessage,
  parseLocationMessage,
} from '../../utils/richMessageHelpers';
import { storageService } from '../../services/storageService';
import {
  isAudioAttachment,
  parseDurationFromFileName,
  parseVoiceMessageMarker,
} from '../../utils/voiceHelpers';
import { VoiceMessagePlayer } from './VoiceMessagePlayer';
import { PollCard, type AnonymousMaskEntry } from './PollCard';
import { LocationCard } from './LocationCard';
import { EventCard } from './EventCard';
import type { Attachment, Message, MessageReaction } from '../../types/chat';

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '🎉'];
const URL_REGEX = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;
const SWIPE_REPLY_THRESHOLD = 54;
const SWIPE_MAX_OFFSET = 76;

function isVideoAttachment(att: Attachment): boolean {
  if (isAudioAttachment(att)) return false;
  return (
    att.mime_type.startsWith('video/') ||
    /\.(mp4|webm|mov|m4v)$/i.test(att.file_name)
  );
}

const MENTION_REGEX = /(^|[^a-zA-Z0-9_])(@(?:everyone|admins|[a-zA-Z0-9_]{2,32}))\b/gi;

function renderTextWithMentions(
  segment: string,
  keyPrefix: string,
  isOwn: boolean,
  currentUserUsername?: string,
  isCurrentUserGroupAdmin?: boolean
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  MENTION_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = MENTION_REGEX.exec(segment)) !== null) {
    const leading = match[1] ?? '';
    const token = match[2];
    const tokenStart = match.index + leading.length;

    if (tokenStart > lastIdx) {
      nodes.push(segment.slice(lastIdx, tokenStart));
    }

    const lowerHandle = token.slice(1).toLowerCase();
    const targetsMe =
      lowerHandle === 'everyone' ||
      (lowerHandle === 'admins' && Boolean(isCurrentUserGroupAdmin)) ||
      (Boolean(currentUserUsername) &&
        lowerHandle === currentUserUsername!.toLowerCase());

    nodes.push(
      <span
        key={`${keyPrefix}-m-${tokenStart}`}
        className={`inline-block rounded px-1 py-[1px] font-semibold ${
          targetsMe
            ? isOwn
              ? 'bg-[var(--cf-bubble-out-ink)]/22 text-[var(--cf-bubble-out-ink)]'
              : 'bg-[var(--cf-accent)]/20 text-[var(--cf-accent)]'
            : isOwn
              ? 'bg-[var(--cf-bubble-out-ink)]/14 text-[var(--cf-bubble-out-ink)]'
              : 'bg-[var(--cf-accent)]/12 text-[var(--cf-accent)]'
        }`}
      >
        {token}
      </span>
    );

    lastIdx = tokenStart + token.length;
  }

  if (lastIdx < segment.length) {
    nodes.push(segment.slice(lastIdx));
  }
  return nodes.length > 0 ? nodes : [segment];
}

function renderMessageWithLinks(
  text: string,
  isOwn: boolean,
  currentUserUsername?: string,
  isCurrentUserGroupAdmin?: boolean
): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  URL_REGEX.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = URL_REGEX.exec(text)) !== null) {
    const start = match.index;
    if (start > lastIndex) {
      parts.push(
        ...renderTextWithMentions(
          text.slice(lastIndex, start),
          `seg-${lastIndex}`,
          isOwn,
          currentUserUsername,
          isCurrentUserGroupAdmin
        )
      );
    }

    let raw = match[0];
    let trailing = '';
    while (raw.length > 0 && /[.,!?;:'")\]]$/.test(raw)) {
      const lastChar = raw[raw.length - 1];
      if (lastChar === ')' && (raw.match(/\(/g)?.length ?? 0) >= (raw.match(/\)/g)?.length ?? 0)) {
        break;
      }
      trailing = lastChar + trailing;
      raw = raw.slice(0, -1);
    }

    const candidateHref = raw.toLowerCase().startsWith('www.') ? `https://${raw}` : raw;
    let safeHref: string | null = null;
    try {
      const parsed = new URL(candidateHref);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        safeHref = parsed.href;
      }
    } catch {
      safeHref = null;
    }

    if (safeHref) {
      parts.push(
        <a
          key={`link-${start}-${raw}`}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className={`underline underline-offset-2 break-all transition-colors ${
            isOwn
              ? 'text-[#60A5FA] hover:text-[#93C5FD] decoration-[#60A5FA]/75'
              : 'text-[#2563EB] hover:text-[#1D4ED8] dark:text-[#60A5FA] dark:hover:text-[#93C5FD]'
          }`}
        >
          {raw}
        </a>
      );
    } else {
      parts.push(raw);
    }

    if (trailing) {
      parts.push(trailing);
    }

    lastIndex = start + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(
      ...renderTextWithMentions(
        text.slice(lastIndex),
        `seg-${lastIndex}`,
        isOwn,
        currentUserUsername,
        isCurrentUserGroupAdmin
      )
    );
  }

  return parts.length > 0 ? parts : [text];
}

interface MessageBubbleProps {
  message: Message;
  isOwn: boolean;
  isGroup: boolean;
  isPinned?: boolean;
  anonymousMembersMap?: Map<string, AnonymousMaskEntry>;
  highlighted: boolean;
  currentUserId: string;
  currentUserUsername?: string;
  isCurrentUserGroupAdmin?: boolean;
  otherMemberIds: string[];
  showReadReceipts: boolean;
  onReply: (message: Message) => void;
  onEdit: (messageId: string, nextContent: string) => Promise<void>;
  onRequestDelete: (message: Message) => void;
  onToggleReaction: (messageId: string, emoji: string, alreadyReacted: boolean) => void;
  onTogglePin?: (messageId: string, currentlyPinned: boolean) => void;
  onForward?: (message: Message) => void;
  onVotePoll?: (params: {
    pollId: string;
    optionId: string;
    allowMultiple: boolean;
    alreadyVoted: boolean;
  }) => Promise<void>;
  onClosePoll?: (pollId: string) => Promise<void>;
  onOpenAttachment: (attachment: Attachment, message: Message) => void;
  onJumpToMessage: (messageId: string) => void;
  onCallBack?: (callType: 'audio' | 'video') => void;
  onRetryFailed?: (message: Message) => void;
  onDismissFailed?: (messageId: string) => void;
  onReportMessage?: (message: Message) => void;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isOwn,
  isGroup,
  isPinned = false,
  anonymousMembersMap,
  highlighted,
  currentUserId,
  currentUserUsername,
  isCurrentUserGroupAdmin = false,
  otherMemberIds,
  showReadReceipts,
  onReply,
  onEdit,
  onRequestDelete,
  onToggleReaction,
  onTogglePin,
  onForward,
  onVotePoll,
  onClosePoll,
  onOpenAttachment,
  onJumpToMessage,
  onCallBack,
  onRetryFailed,
  onDismissFailed,
  onReportMessage,
}) => {
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content);
  const [savingEdit, setSavingEdit] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number; locked: 'h' | 'v' | null; buzzed: boolean } | null>(null);

  useEffect(() => {
    if (!showReactionPicker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowReactionPicker(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showReactionPicker]);

  const isDeleted = Boolean(message.deleted_at);
  const callLog = useMemo(
    () => (isDeleted ? null : parseCallLogMessage(message.content)),
    [isDeleted, message.content]
  );
  const voiceMarker = useMemo(
    () => (isDeleted ? null : parseVoiceMessageMarker(message.content)),
    [isDeleted, message.content]
  );
  const pollMarker = useMemo(
    () => (isDeleted ? null : parsePollMessageMarker(message.content)),
    [isDeleted, message.content]
  );
  const locationPayload = useMemo(
    () => (isDeleted ? null : parseLocationMessage(message.content)),
    [isDeleted, message.content]
  );
  const eventPayload = useMemo(
    () => (isDeleted ? null : parseEventMessage(message.content)),
    [isDeleted, message.content]
  );
  const hasAudioAttachment = useMemo(
    () => Boolean(message.attachments?.some((att) => isAudioAttachment(att))),
    [message.attachments]
  );
  const isPollMessage = Boolean(message.poll || pollMarker);
  const isStructuredCard = Boolean(
    voiceMarker || isPollMessage || locationPayload || eventPayload
  );

  const groupedReactions = useMemo(() => {
    // Enforce at most 1 reaction per user (keep the newest if older rows exist)
    const latestByUser = new Map<string, MessageReaction>();
    (message.reactions ?? []).forEach((r: MessageReaction) => {
      const prev = latestByUser.get(r.user_id);
      if (
        !prev ||
        new Date(r.created_at).getTime() >= new Date(prev.created_at).getTime()
      ) {
        latestByUser.set(r.user_id, r);
      }
    });

    const map = new Map<string, { count: number; reactedByMe: boolean }>();
    latestByUser.forEach((r) => {
      const entry = map.get(r.emoji) ?? { count: 0, reactedByMe: false };
      entry.count += 1;
      if (r.user_id === currentUserId) entry.reactedByMe = true;
      map.set(r.emoji, entry);
    });
    return Array.from(map.entries());
  }, [message.reactions, currentUserId]);

  const receiptState = useMemo(() => {
    if (!isOwn || isDeleted) return null;
    if (message.optimistic_status === 'sending') return 'sending';
    if (message.optimistic_status === 'failed') return 'failed';

    const receipts = (message.receipts ?? []).filter((r) => r.user_id !== currentUserId);
    if (
      showReadReceipts &&
      otherMemberIds.length > 0 &&
      receipts.some((r) => Boolean(r.read_at))
    ) {
      return 'read';
    }
    if (receipts.length > 0) {
      return 'delivered';
    }
    return 'sent';
  }, [
    isOwn,
    isDeleted,
    message.optimistic_status,
    message.receipts,
    currentUserId,
    otherMemberIds.length,
    showReadReceipts,
  ]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editDraft.trim();
    if (!trimmed || trimmed === message.content) {
      setEditing(false);
      return;
    }
    setSavingEdit(true);
    try {
      await onEdit(message.id, trimmed);
      setEditing(false);
    } finally {
      setSavingEdit(false);
    }
  };

  const canSwipeReply = !isDeleted && !callLog && !editing && !message.optimistic_status;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!canSwipeReply || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, locked: null, buzzed: false };
    setIsSwiping(false);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || !canSwipeReply || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        start.locked = 'v';
        return;
      }
      if (Math.abs(dx) > 10) {
        start.locked = 'h';
      } else {
        return;
      }
    }

    if (start.locked === 'v') return;

    // Pull incoming bubbles right (->) and own bubbles left (<-) toward center
    const validDirection = isOwn ? dx < 0 : dx > 0;
    if (!validDirection) {
      setSwipeOffset(0);
      return;
    }

    const abs = Math.min(Math.abs(dx), SWIPE_MAX_OFFSET);
    const damped = abs > SWIPE_REPLY_THRESHOLD
      ? SWIPE_REPLY_THRESHOLD + (abs - SWIPE_REPLY_THRESHOLD) * 0.45
      : abs;
    const signed = isOwn ? -damped : damped;

    setIsSwiping(true);
    setSwipeOffset(signed);

    if (abs >= SWIPE_REPLY_THRESHOLD && !start.buzzed) {
      start.buzzed = true;
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(15);
        } catch {
          // Ignore unsupported vibration
        }
      }
    }
  };

  const handleTouchEnd = () => {
    const triggered = Math.abs(swipeOffset) >= SWIPE_REPLY_THRESHOLD;
    touchStartRef.current = null;
    setIsSwiping(false);
    setSwipeOffset(0);
    if (triggered && canSwipeReply) {
      onReply(message);
    }
  };

  const swipeProgress = Math.min(1, Math.abs(swipeOffset) / SWIPE_REPLY_THRESHOLD);

  return (
    <div
      id={`msg-${message.id}`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className={`group relative flex w-full min-w-0 flex-col touch-pan-y ${isOwn ? 'items-end' : 'items-start'} ${
        highlighted ? 'rounded-lg bg-[var(--cf-accent)]/10 px-2 py-1 transition-colors' : ''
      }`}
    >
      {/* Swipe-to-reply indicator */}
      {Math.abs(swipeOffset) > 8 && (
        <div
          aria-hidden="true"
          style={{
            opacity: swipeProgress,
            transform: `translateY(-50%) scale(${0.65 + swipeProgress * 0.35})`,
          }}
          className={`pointer-events-none absolute top-1/2 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-accent)] shadow-sm ${
            isOwn ? 'right-1' : 'left-1'
          }`}
        >
          <Reply className="h-4 w-4" />
        </div>
      )}

      <div
        style={{
          transform: swipeOffset !== 0 ? `translateX(${swipeOffset}px)` : undefined,
          transition: isSwiping ? 'none' : 'transform 180ms ease-out',
        }}
        className={`relative flex min-w-0 max-w-[88%] sm:max-w-[75%] md:max-w-[65ch] flex-col gap-1 ${
          isOwn ? 'items-end sm:flex-row-reverse sm:items-end sm:gap-2' : 'items-start sm:flex-row sm:items-end sm:gap-2'
        }`}
      >
        {/* Bubble Surface */}
        <div
          className={`min-w-0 max-w-full rounded-xl px-3.5 py-2.5 border ${
            isOwn
              ? 'border-[var(--cf-bubble-out-border)] bg-[var(--cf-bubble-out)] text-[var(--cf-bubble-out-ink)]'
              : 'border-[var(--cf-border)] bg-[var(--cf-bubble-in)] text-[var(--cf-bubble-in-ink)]'
          }`}
        >
          {/* Forwarded Badge */}
          {!isDeleted && message.is_forwarded && (
            <div
              className={`mb-1 flex items-center gap-1 text-[11px] italic ${
                isOwn ? 'text-[var(--cf-bubble-out-ink)]/75' : 'text-[var(--cf-muted)]'
              }`}
            >
              <Forward className="h-3 w-3 shrink-0" />
              <span>Forwarded</span>
            </div>
          )}

          {/* Group Sender Name (Masked in Anonymous Groups) */}
          {!isOwn && isGroup && (message.sender || anonymousMembersMap) && (() => {
            const anon = anonymousMembersMap?.get(message.sender_id);
            if (anonymousMembersMap) {
              return (
                <div className="mb-1 flex items-center gap-1.5">
                  <span
                    style={{ backgroundColor: anon?.color ?? '#6366F1' }}
                    className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[10px] select-none"
                  >
                    {anon?.emoji ?? '🎭'}
                  </span>
                  <span className="text-xs font-semibold text-[var(--cf-accent)] dark:text-[#9BB48D]">
                    {anon?.alias || 'Mystery Member'}
                  </span>
                </div>
              );
            }
            return message.sender ? (
              <p className="mb-1 text-xs font-semibold text-[var(--cf-accent)] dark:text-[#9BB48D]">
                {message.sender.full_name}
              </p>
            ) : null;
          })()}

          {/* Quoted Reply Preview */}
          {!isDeleted && message.reply_to && (
            <button
              type="button"
              onClick={() => onJumpToMessage(message.reply_to!.id)}
              className={`mb-2 block w-full rounded-lg px-2.5 py-1.5 text-left text-xs transition-opacity hover:opacity-90 ${
                isOwn
                  ? 'bg-[#F5F0E5]/10 text-[#E9E2D0]'
                  : 'bg-[var(--cf-canvas)] text-[var(--cf-ink)]'
              }`}
            >
              <span className="block font-semibold">
                {anonymousMembersMap
                  ? anonymousMembersMap.get(message.reply_to.sender_id)?.alias ||
                    'Mystery Member'
                  : message.reply_to.sender?.full_name || 'Original message'}
              </span>
              <span className="mt-0.5 block truncate opacity-80">
                {message.reply_to.deleted_at
                  ? 'Message deleted'
                  : formatCallLogPreview(message.reply_to.content) ||
                    message.reply_to.content ||
                    'Attachment'}
              </span>
            </button>
          )}

          {/* Deleted Tombstone or WhatsApp-style Call Event Card */}
          {isDeleted ? (
            <p className="text-sm italic opacity-75">This message was deleted.</p>
          ) : callLog ? (
            <div className="flex items-center gap-3 min-w-[200px] sm:min-w-[230px]">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  callLog.outcome === 'missed' || callLog.outcome === 'declined'
                    ? 'bg-[#B83B32]/20 text-[#E06C65]'
                    : isOwn
                      ? 'bg-[#F5F0E5]/15 text-[#A7C496]'
                      : 'bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]'
                }`}
              >
                {callLog.outcome === 'missed' || callLog.outcome === 'declined' ? (
                  <PhoneOff className="h-4.5 w-4.5" />
                ) : callLog.callType === 'video' ? (
                  <Video className="h-4.5 w-4.5" />
                ) : (
                  <Phone className="h-4.5 w-4.5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-tight">
                  {callLog.outcome === 'missed'
                    ? isOwn
                      ? `No answer · ${callLog.callType === 'video' ? 'Video' : 'Voice'} call`
                      : `Missed ${callLog.callType === 'video' ? 'video' : 'voice'} call`
                    : callLog.outcome === 'declined'
                      ? `Declined ${callLog.callType === 'video' ? 'video' : 'voice'} call`
                      : callLog.callType === 'video'
                        ? 'Video call'
                        : 'Voice call'}
                </p>
                <p
                  className={`mt-0.5 text-xs tabular-nums ${
                    isOwn ? 'text-[#E9E2D0]/75' : 'text-[var(--cf-muted)]'
                  }`}
                >
                  {callLog.outcome === 'completed' && callLog.durationSeconds > 0
                    ? formatCallDurationShort(callLog.durationSeconds)
                    : 'Tap to call back'}
                </p>
              </div>
              {onCallBack && !isGroup && (
                <button
                  type="button"
                  onClick={() => onCallBack(callLog.callType)}
                  title={`Call back (${callLog.callType})`}
                  aria-label={`Call back (${callLog.callType})`}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
                    isOwn
                      ? 'bg-[#F5F0E5]/15 text-[#F5F0E5] hover:bg-[#F5F0E5]/25'
                      : 'bg-[var(--cf-canvas)] text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)]'
                  }`}
                >
                  {callLog.callType === 'video' ? (
                    <Video className="h-3.5 w-3.5" />
                  ) : (
                    <Phone className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
          ) : editing ? (
            <form onSubmit={handleSaveEdit} className="space-y-2 w-full min-w-[200px] sm:min-w-[240px]">
              <textarea
                rows={2}
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setEditing(false);
                    setEditDraft(message.content);
                  }
                }}
                autoFocus
                className="w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-sm text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setEditDraft(message.content);
                  }}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs opacity-85 hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                  <span>Cancel</span>
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1 rounded bg-[var(--cf-accent)] px-2.5 py-1 text-xs font-medium text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
                >
                  <Check className="h-3 w-3" />
                  <span>{savingEdit ? 'Saving...' : 'Save'}</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Attachments */}
              {message.attachments && message.attachments.length > 0 && (
                <div className={voiceMarker ? '' : 'mb-1.5 space-y-2'}>
                  {message.attachments.map((att) =>
                    att.kind === 'image' && isSafeUrl(att.signed_url) ? (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => onOpenAttachment(att, message)}
                        className="block overflow-hidden rounded-lg border border-black/10 focus-visible:outline-2 focus-visible:outline-[#F5F0E5]"
                      >
                        <img
                          src={att.signed_url}
                          alt={att.file_name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="max-h-48 max-w-[220px] sm:max-w-[250px] w-auto object-cover"
                        />
                      </button>
                    ) : isAudioAttachment(att) ? (
                      <VoiceMessagePlayer
                        key={att.id}
                        src={isSafeUrl(att.signed_url) ? att.signed_url : undefined}
                        seedId={att.id || message.id}
                        isOwn={isOwn}
                        fallbackDurationSeconds={
                          voiceMarker?.durationSeconds ||
                          parseDurationFromFileName(att.file_name)
                        }
                        pending={!isSafeUrl(att.signed_url)}
                      />
                    ) : isVideoAttachment(att) && isSafeUrl(att.signed_url) ? (
                      <div
                        key={att.id}
                        className="overflow-hidden rounded-lg border border-black/15 bg-black"
                      >
                        <video
                          src={att.signed_url}
                          controls
                          playsInline
                          preload="metadata"
                          className="max-h-56 max-w-[230px] sm:max-w-[260px] w-full bg-black object-contain"
                        />
                      </div>
                    ) : (
                      <div
                        key={att.id}
                        className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${
                          isOwn
                            ? 'border-[#F5F0E5]/20 bg-[#F5F0E5]/10'
                            : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileText className="h-5 w-5 shrink-0 opacity-85" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium">
                              {att.file_name}
                            </p>
                            <p className="tabular-nums text-[11px] opacity-75">
                              {formatFileSize(att.file_size)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void storageService.downloadAttachment(
                              att.storage_path,
                              att.file_name
                            )
                          }
                          title="Download file"
                          aria-label={`Download ${att.file_name}`}
                          className="rounded-md p-1.5 hover:bg-black/10 transition-colors"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                      </div>
                    )
                  )}
                </div>
              )}

              {/* Pending optimistic voice note before attachment finishes uploading */}
              {voiceMarker && !hasAudioAttachment && (
                <VoiceMessagePlayer
                  seedId={message.id}
                  isOwn={isOwn}
                  fallbackDurationSeconds={voiceMarker.durationSeconds}
                  pending
                />
              )}

              {/* Interactive Poll Card */}
              {message.poll && onVotePoll && onClosePoll ? (
                <PollCard
                  poll={message.poll}
                  currentUserId={currentUserId}
                  isOwn={isOwn}
                  anonymousMembersMap={anonymousMembersMap}
                  canClose={
                    message.poll.created_by === currentUserId ||
                    isCurrentUserGroupAdmin
                  }
                  onVote={onVotePoll}
                  onClosePoll={onClosePoll}
                />
              ) : pollMarker ? (
                <div className="flex items-center gap-2 py-1 text-xs opacity-80">
                  <BarChart3 className="h-4 w-4 shrink-0" />
                  <span>Loading poll: {pollMarker.question}</span>
                </div>
              ) : null}

              {/* Location Card */}
              {locationPayload && (
                <LocationCard location={locationPayload} isOwn={isOwn} />
              )}

              {/* Event Card */}
              {eventPayload && (
                <EventCard event={eventPayload} isOwn={isOwn} />
              )}

              {/* Message Text */}
              {message.content && !isStructuredCard && (
                <p
                  style={{ fontSize: 'var(--cf-msg-font-size, 14.5px)' }}
                  className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed"
                >
                  {renderMessageWithLinks(
                    message.content,
                    isOwn,
                    currentUserUsername,
                    isCurrentUserGroupAdmin
                  )}
                </p>
              )}
            </>
          )}

          {/* Timestamp & Receipts Footer */}
          <div
            className={`mt-1 flex items-center justify-end gap-1.5 text-[11px] tabular-nums ${
              isOwn ? 'text-[var(--cf-bubble-out-ink)]/75' : 'text-[var(--cf-muted)]'
            }`}
          >
            {isPinned && !isDeleted && (
              <span title="Pinned message" className="inline-flex items-center">
                <Pin className="h-3 w-3 opacity-80" />
              </span>
            )}
            {message.edited_at && !isDeleted && <span>Edited</span>}
            <span>{formatMessageTime(message.created_at)}</span>
            {receiptState === 'sending' && <span className="opacity-70">Sending</span>}
            {receiptState === 'failed' && (
              <span className="inline-flex items-center gap-1.5 text-[#D9766C] font-medium">
                <span title={message.optimistic_error || 'Failed to send'}>Failed</span>
                {onRetryFailed && (
                  <button
                    type="button"
                    onClick={() => onRetryFailed(message)}
                    className="inline-flex items-center gap-0.5 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-white/25"
                    title="Retry sending message"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    <span>Retry</span>
                  </button>
                )}
                {onDismissFailed && (
                  <button
                    type="button"
                    onClick={() => onDismissFailed(message.id)}
                    className="rounded p-0.5 text-white/75 hover:bg-white/15 hover:text-white"
                    title="Dismiss failed message"
                    aria-label="Dismiss failed message"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </span>
            )}
            {receiptState === 'sent' && (
              <span title="Sent (not delivered yet)" className="inline-flex">
                <Check aria-label="Sent" className="h-3.5 w-3.5 opacity-75" />
              </span>
            )}
            {receiptState === 'delivered' && (
              <span title="Delivered" className="inline-flex">
                <CheckCheck aria-label="Delivered" className="h-3.5 w-3.5 opacity-85" />
              </span>
            )}
            {receiptState === 'read' && (
              <span title="Seen" className="inline-flex">
                <CheckCheck
                  aria-label="Seen"
                  className="h-3.5 w-3.5 text-[#0EA5E9]"
                />
              </span>
            )}
          </div>
        </div>

        {/* Hover / Touch Actions Bar */}
        {!editing && !message.optimistic_status && (
          <div className="relative flex shrink-0 items-center gap-0.5 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            {!isDeleted && !callLog && (
              <>
                <button
                  type="button"
                  onClick={() => setShowReactionPicker((prev) => !prev)}
                  aria-label="Add reaction"
                  title="React"
                  className="rounded-md p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
                >
                  <SmilePlus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onReply(message)}
                  aria-label="Reply to message"
                  title="Reply"
                  className="rounded-md p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
                >
                  <Reply className="h-3.5 w-3.5" />
                </button>
                {onForward && (
                  <button
                    type="button"
                    onClick={() => onForward(message)}
                    aria-label="Forward message"
                    title="Forward"
                    className="rounded-md p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
                  >
                    <Forward className="h-3.5 w-3.5" />
                  </button>
                )}
                {onTogglePin && (
                  <button
                    type="button"
                    onClick={() => onTogglePin(message.id, isPinned)}
                    aria-label={isPinned ? 'Unpin message' : 'Pin message'}
                    title={isPinned ? 'Unpin' : 'Pin'}
                    className={`rounded-md p-1.5 transition-colors ${
                      isPinned
                        ? 'text-[var(--cf-accent)] bg-[var(--cf-accent)]/12 hover:bg-[var(--cf-accent)]/20'
                        : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                )}
                {isOwn &&
                  message.message_type === 'text' &&
                  !hasAudioAttachment &&
                  !isStructuredCard && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditDraft(message.content);
                      setEditing(true);
                    }}
                    aria-label="Edit message"
                    title="Edit"
                    className="rounded-md p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            )}
            {!isOwn && !isDeleted && !callLog && onReportMessage && (
              <button
                type="button"
                onClick={() => onReportMessage(message)}
                aria-label="Report message"
                title="Report message"
                className="rounded-md p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)]"
              >
                <Flag className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onRequestDelete(message)}
              aria-label="Delete message"
              title="Delete"
              className="rounded-md p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>

            {showReactionPicker && (
              <div
                role="menu"
                className={`absolute bottom-8 z-20 flex items-center gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-1 shadow-sm ${
                  isOwn ? 'right-0' : 'left-0'
                }`}
              >
                {QUICK_REACTIONS.map((emoji) => {
                  const already = Boolean(
                    message.reactions?.some(
                      (r) => r.user_id === currentUserId && r.emoji === emoji
                    )
                  );
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        setShowReactionPicker(false);
                        onToggleReaction(message.id, emoji, already);
                      }}
                      className={`rounded px-1.5 py-1 text-sm hover:bg-[var(--cf-surface)] ${
                        already ? 'bg-[var(--cf-surface)]' : ''
                      }`}
                    >
                      {emoji}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Reactions Row */}
      {!isDeleted && groupedReactions.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1 px-1">
          {groupedReactions.map(([emoji, info]) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onToggleReaction(message.id, emoji, info.reactedByMe)}
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs tabular-nums transition-colors ${
                info.reactedByMe
                  ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)]/15 text-[var(--cf-ink)]'
                  : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
              }`}
            >
              <span>{emoji}</span>
              <span>{info.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
