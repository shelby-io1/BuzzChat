import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Flag,
  Lock,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { ReportModal } from './ReportModal';
import { formatConversationDate, isSafeUrl } from '../../utils/formatters';
import { parseAnonymousAvatar } from '../../utils/anonymousHelpers';
import type { RecordStatusViewResult } from '../../services/statusService';
import type { Profile, UserStatus } from '../../types/chat';

interface StatusViewerModalProps {
  open: boolean;
  statuses: UserStatus[];
  author: Profile | null;
  currentUserId: string;
  anonymousViewingEnabled?: boolean;
  secretIdentity?: {
    name: string;
    emoji: string;
    color: string;
  };
  onClose: () => void;
  onViewed: (statusId: string) => Promise<RecordStatusViewResult> | void;
  onDisableAnonymousViewing?: () => Promise<void> | void;
  onRefreshViews?: () => Promise<void> | void;
  onDelete: (statusId: string) => Promise<void>;
  onReplyToStatus: (authorId: string, status: UserStatus, replyText: string) => Promise<void>;
}

const DURATION_MS = 5500;

export const StatusViewerModal: React.FC<StatusViewerModalProps> = ({
  open,
  statuses,
  author,
  currentUserId,
  anonymousViewingEnabled = false,
  secretIdentity = { name: 'Silent Fox', emoji: '🦊', color: '#6366F1' },
  onClose,
  onViewed,
  onDisableAnonymousViewing,
  onRefreshViews,
  onDelete,
  onReplyToStatus,
}) => {
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [pendingRevealReply, setPendingRevealReply] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [disablingAnonymous, setDisablingAnonymous] = useState(false);
  const [blockedByOwnerIds, setBlockedByOwnerIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (open) {
      setIndex(0);
      setProgress(0);
      setShowViewers(false);
      setReplyText('');
      setPendingRevealReply(false);
      setDisablingAnonymous(false);
      setBlockedByOwnerIds(new Set());
    }
  }, [open, author?.id]);

  useEffect(() => {
    if (!anonymousViewingEnabled) {
      setBlockedByOwnerIds(new Set());
    }
  }, [anonymousViewingEnabled]);

  const current = statuses[index] ?? null;
  const isOwn = Boolean(current && current.user_id === currentUserId);
  const isBlockedAnonymous = Boolean(
    current &&
      !isOwn &&
      anonymousViewingEnabled &&
      (current.allow_anonymous_views === false || blockedByOwnerIds.has(current.id))
  );
  const isViewingCurrentAnonymously = Boolean(
    current && !isOwn && anonymousViewingEnabled && !isBlockedAnonymous
  );

  // Refresh owner viewer list whenever the owner opens their own status
  useEffect(() => {
    if (!open || !isOwn) return;
    void onRefreshViews?.();
  }, [open, isOwn, onRefreshViews]);

  // Mark status as viewed when displayed (ONLY when allowed!)
  useEffect(() => {
    if (!open || !current || isOwn || isBlockedAnonymous) return;
    let active = true;
    Promise.resolve(onViewed(current.id)).then((res) => {
      if (!active || !res) return;
      if (res.outcome === 'blocked_anonymous_disallowed') {
        setBlockedByOwnerIds((prev) => {
          const next = new Set(prev);
          next.add(current.id);
          return next;
        });
      }
    });
    return () => {
      active = false;
    };
  }, [open, current?.id, isOwn, isBlockedAnonymous, anonymousViewingEnabled, onViewed]);

  // Auto-advance timer
  useEffect(() => {
    if (
      !open ||
      !current ||
      paused ||
      showViewers ||
      replyText.length > 0 ||
      isBlockedAnonymous ||
      pendingRevealReply ||
      reportOpen
    ) {
      return;
    }
    setProgress(0);
    const start = Date.now();
    const timer = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / DURATION_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(timer);
        if (index + 1 < statuses.length) {
          setIndex((i) => i + 1);
        } else {
          onClose();
        }
      }
    }, 50);

    return () => window.clearInterval(timer);
  }, [
    open,
    current?.id,
    index,
    statuses.length,
    paused,
    showViewers,
    replyText,
    isBlockedAnonymous,
    pendingRevealReply,
    reportOpen,
    onClose,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') {
        if (index + 1 < statuses.length) {
          setPendingRevealReply(false);
          setIndex((i) => i + 1);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowLeft') {
        if (index > 0) {
          setPendingRevealReply(false);
          setIndex((i) => i - 1);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, index, statuses.length, onClose]);

  if (!open || !current || !author) return null;

  const handleDeleteCurrent = async () => {
    setDeleting(true);
    try {
      await onDelete(current.id);
      if (statuses.length <= 1) {
        onClose();
      } else {
        setIndex((prev) => Math.max(0, Math.min(prev, statuses.length - 2)));
      }
    } finally {
      setDeleting(false);
    }
  };

  const executeSendReply = async () => {
    const trimmed = replyText.trim();
    if (!trimmed || sendingReply) return;
    setSendingReply(true);
    try {
      await onReplyToStatus(author.id, current, trimmed);
      setReplyText('');
      setPendingRevealReply(false);
      onClose();
    } finally {
      setSendingReply(false);
    }
  };

  const handleReplyFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed || sendingReply) return;
    if (isViewingCurrentAnonymously && !pendingRevealReply) {
      setPendingRevealReply(true);
      return;
    }
    void executeSendReply();
  };

  const handleDisableGlobalAnonymousViewing = async () => {
    if (!onDisableAnonymousViewing || disablingAnonymous) return;
    setDisablingAnonymous(true);
    try {
      await onDisableAnonymousViewing();
      setBlockedByOwnerIds(new Set());
    } catch {
      // Error toast is already displayed by the caller; keep the blocked gate visible
    } finally {
      setDisablingAnonymous(false);
    }
  };

  // Owner viewer list: includes ALL anonymous views (viewer_id is null) & normal views (excluding self)
  const viewers = (current.views ?? []).filter(
    (v) => v.is_anonymous || v.viewer_id !== currentUserId
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${author.full_name}'s status`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-0 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative flex h-dvh sm:h-[85vh] sm:max-h-[720px] w-full sm:max-w-md flex-col overflow-hidden sm:rounded-2xl border border-white/10 bg-[#141915] text-[#F5F0E5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={() => setPaused(true)}
        onPointerUp={() => setPaused(false)}
      >
        {/* Top Progress Bars + Author Header */}
        <div className="absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/80 via-black/40 to-transparent px-3.5 pt-3 pb-6">
          <div className="flex items-center gap-1">
            {statuses.map((s, idx) => (
              <div
                key={s.id}
                className="h-1 flex-1 overflow-hidden rounded-full bg-white/25"
              >
                <div
                  className="h-full bg-[#F5F0E5] transition-all duration-75"
                  style={{
                    width:
                      idx < index
                        ? '100%'
                        : idx === index
                          ? `${isBlockedAnonymous ? 0 : progress}%`
                          : '0%',
                  }}
                />
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar name={author.full_name} src={author.avatar_url} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  {isOwn ? 'My Status' : author.full_name}
                </p>
                <p className="text-[11px] text-[#E9E2D0]/80">
                  {formatConversationDate(current.created_at)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {!isOwn && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  aria-label="Report status"
                  title="Report status"
                  className="rounded-lg p-2 text-[#E9E2D0]/85 hover:bg-white/15 hover:text-[#E06C65] transition-colors"
                >
                  <Flag className="h-4 w-4" />
                </button>
              )}
              {isOwn && (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDeleteCurrent()}
                  aria-label="Delete status"
                  title="Delete status"
                  className="rounded-lg p-2 text-[#E9E2D0]/85 hover:bg-white/15 hover:text-[#E06C65] transition-colors disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close status viewer"
                className="rounded-lg p-2 text-[#E9E2D0]/85 hover:bg-white/15 hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Active Anonymous Mode Badge */}
          {isViewingCurrentAnonymously && (
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#8B5CF6]/40 bg-[#8B5CF6]/20 px-2.5 py-0.5 text-[11px] font-medium text-[#EDE9FE] backdrop-blur-xs">
              <span
                style={{ backgroundColor: secretIdentity.color }}
                className="flex h-4 w-4 items-center justify-center rounded-full text-[10px]"
              >
                {secretIdentity.emoji}
              </span>
              <span>Viewing anonymously as {secretIdentity.name}</span>
            </div>
          )}
        </div>

        {/* Status Content OR Blocked Anonymous Viewing Privacy Gate */}
        <div
          className="relative flex flex-1 items-center justify-center overflow-hidden"
          style={{
            backgroundColor: isBlockedAnonymous
              ? '#141915'
              : current.media_type === 'text'
                ? current.bg_color || '#303D32'
                : '#000000',
          }}
        >
          {isBlockedAnonymous ? (
            <div className="mx-5 max-w-xs rounded-2xl border border-white/15 bg-[#1B211C] p-6 text-center space-y-4 shadow-xl">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#8B5CF6]/20 text-[#C4B5FD]">
                <Lock className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-serif-editorial text-base font-semibold text-[#F5F0E5]">
                  Anonymous viewing isn&apos;t allowed
                </h3>
                <p className="text-xs leading-relaxed text-[#E9E2D0]/80">
                  <span className="font-semibold text-white">{author.full_name}</span>{' '}
                  has disabled anonymous viewers for their statuses.
                </p>
                <p className="text-[11px] leading-relaxed text-[#A7C496]">
                  Your real identity has not been revealed and no view was recorded.
                  Turn off your global Anonymous Viewing toggle to view normally.
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-1">
                {onDisableAnonymousViewing && (
                  <button
                    type="button"
                    disabled={disablingAnonymous}
                    onClick={() => void handleDisableGlobalAnonymousViewing()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 py-2.5 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:opacity-90 transition-opacity disabled:opacity-50"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>
                      {disablingAnonymous
                        ? 'Switching off Anonymous Viewing...'
                        : 'Turn Off Anonymous Viewing & View Normally'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-[#E9E2D0] hover:bg-white/10 transition-colors"
                >
                  Close without viewing
                </button>
              </div>
            </div>
          ) : current.media_type === 'image' && isSafeUrl(current.media_url) ? (
            <>
              <img
                src={current.media_url!}
                alt={current.content || 'Status image'}
                referrerPolicy="no-referrer"
                className="max-h-full max-w-full object-contain"
              />
              {current.content && (
                <div className="absolute inset-x-0 bottom-16 bg-black/55 px-5 py-3 text-center text-sm leading-relaxed text-[#F5F0E5]">
                  {current.content}
                </div>
              )}
            </>
          ) : (
            <p className="max-w-xs px-6 text-center font-serif-editorial text-2xl font-medium leading-relaxed text-[#F5F0E5] whitespace-pre-wrap break-words">
              {current.content}
            </p>
          )}

          {/* Left / Right Tap Areas */}
          {index > 0 && (
            <button
              type="button"
              onClick={() => {
                setPendingRevealReply(false);
                setIndex((i) => Math.max(0, i - 1));
              }}
              aria-label="Previous status"
              className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/35 p-2 text-white/85 hover:bg-black/55"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          )}
          {index + 1 < statuses.length && (
            <button
              type="button"
              onClick={() => {
                setPendingRevealReply(false);
                setIndex((i) => Math.min(statuses.length - 1, i + 1));
              }}
              aria-label="Next status"
              className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/35 p-2 text-white/85 hover:bg-black/55"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Bottom Footer: Viewers (own) OR Reply Bar (other) */}
        {!isBlockedAnonymous && (
          <div className="z-20 border-t border-white/10 bg-[#1B211C] px-4 py-3">
            {isOwn ? (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setShowViewers((prev) => {
                      const next = !prev;
                      if (next) void onRefreshViews?.();
                      return next;
                    });
                  }}
                  className="mx-auto flex items-center gap-1.5 text-xs font-medium text-[#E9E2D0]/90 hover:text-white"
                >
                  <Eye className="h-4 w-4 text-[#A7C496]" />
                  <span>
                    Viewed by {viewers.length}{' '}
                    {viewers.length === 1 ? 'person' : 'people'}
                  </span>
                </button>

                {showViewers && (
                  <div className="mt-3 max-h-48 overflow-y-auto divide-y divide-white/10 rounded-lg border border-white/10 bg-black/35">
                    {viewers.length === 0 ? (
                      <p className="p-3 text-center text-xs text-[#A6A17F]">
                        No views yet
                      </p>
                    ) : (
                      viewers.map((v, idx) => {
                        const rowKey =
                          v.view_id || v.viewer_id || `${v.status_id}-v-${idx}`;
                        if (v.is_anonymous) {
                          const mask = parseAnonymousAvatar(
                            v.anonymous_avatar,
                            v.display_name || 'Anonymous'
                          );
                          return (
                            <div
                              key={rowKey}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  style={{ backgroundColor: mask.color }}
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm select-none"
                                >
                                  {mask.emoji}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-[#F5F0E5]">
                                    {v.display_name || 'Anonymous Viewer'}
                                  </p>
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#8B5CF6]/20 px-1.5 py-[1px] text-[10px] font-medium text-[#DDD6FE]">
                                    <EyeOff className="h-2.5 w-2.5" />
                                    <span>Anonymous viewer</span>
                                  </span>
                                </div>
                              </div>
                              <span className="text-[11px] text-[#A6A17F] shrink-0">
                                {formatConversationDate(v.viewed_at)}
                              </span>
                            </div>
                          );
                        }

                        const realName =
                          v.display_name || v.viewer?.full_name || 'BuzzChat User';
                        const realAvatar = v.avatar_url ?? v.viewer?.avatar_url ?? null;

                        return (
                          <div
                            key={rowKey}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Avatar name={realName} src={realAvatar} size="xs" />
                              <div className="min-w-0">
                                <p className="truncate font-medium text-[#F5F0E5]">
                                  {realName}
                                </p>
                                <p className="text-[10px] text-[#A6A17F]">Normal</p>
                              </div>
                            </div>
                            <span className="text-[11px] text-[#A6A17F] shrink-0">
                              {formatConversationDate(v.viewed_at)}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {isViewingCurrentAnonymously && !pendingRevealReply && (
                  <p className="flex items-center gap-1.5 text-[11px] text-[#DDD6FE]/90">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#C4B5FD]" />
                    <span>
                      Replying sends a direct message and reveals your real BuzzChat identity.
                    </span>
                  </p>
                )}

                {pendingRevealReply ? (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-500/15 p-3 space-y-2.5">
                    <p className="text-xs leading-relaxed text-[#F5F0E5]">
                      Sending this reply will reveal your real account identity to{' '}
                      <span className="font-semibold">{author.full_name}</span>. Continue?
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={sendingReply}
                        onClick={() => setPendingRevealReply(false)}
                        className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#E9E2D0] hover:bg-white/10"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={sendingReply}
                        onClick={() => void executeSendReply()}
                        className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:opacity-90 disabled:opacity-50"
                      >
                        {sendingReply ? 'Sending...' : 'Reveal & Send'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleReplyFormSubmit} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={
                        isViewingCurrentAnonymously
                          ? `Reply to ${author.full_name} (reveals your identity)...`
                          : `Reply to ${author.full_name}'s status...`
                      }
                      className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/35 px-3 py-2 text-xs text-[#F5F0E5] placeholder:text-[#A6A17F] focus:border-[#6E8462] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      aria-label="Send reply"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--cf-accent)] text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] disabled:opacity-40"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <ReportModal
        open={reportOpen}
        targetType="status"
        targetId={current.id}
        targetLabel={`${author.full_name}'s status`}
        onClose={() => setReportOpen(false)}
      />
    </div>
  );
};
