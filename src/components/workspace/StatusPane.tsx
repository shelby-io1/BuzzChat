import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CircleDot, Image as ImageIcon, Pencil, Plus, Send, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { statusService, type RecordStatusViewResult } from '../../services/statusService';
import { Avatar } from '../ui/Avatar';
import { StatusViewerModal } from '../modals/StatusViewerModal';
import { useToast } from '../../contexts/ToastContext';
import { parseAnonymousAvatar } from '../../utils/anonymousHelpers';
import { formatConversationDate } from '../../utils/formatters';
import type { Profile, UserStatus } from '../../types/chat';

interface StatusPaneProps {
  currentUserId: string;
  currentProfile: Profile | null;
  onReplyToStatus: (authorId: string, status: UserStatus, replyText: string) => Promise<void>;
}

const STATUS_BG_COLORS = [
  '#303D32',
  '#4A5D46',
  '#3D4B59',
  '#5C433B',
  '#4A3F57',
  '#232A24',
];

export const StatusPane: React.FC<StatusPaneProps> = ({
  currentUserId,
  currentProfile,
  onReplyToStatus,
}) => {
  const { showToast } = useToast();
  const { settings, updateUserSettings } = useAuth();
  const imageInputRef = useRef<HTMLInputElement>(null);

  const anonymousViewingEnabled = Boolean(settings?.anonymous_status_viewing);
  const secretIdentity = useMemo(() => {
    const name = settings?.anonymous_status_name?.trim() || 'Silent Fox';
    const parsed = parseAnonymousAvatar(settings?.anonymous_status_avatar, name);
    return { name, emoji: parsed.emoji, color: parsed.color };
  }, [settings?.anonymous_status_name, settings?.anonymous_status_avatar]);

  const [statuses, setStatuses] = useState<UserStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingTable, setMissingTable] = useState(false);

  // Text / Photo Composer Modal State
  const [composerMode, setComposerMode] = useState<'text' | 'image' | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [selectedColor, setSelectedColor] = useState(STATUS_BG_COLORS[0]);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);

  // Viewer Modal State
  const [viewerUserId, setViewerUserId] = useState<string | null>(null);

  const loadStatuses = useCallback(async () => {
    try {
      const res = await statusService.listActiveStatuses(currentUserId);
      setStatuses(res.statuses);
      setMissingTable(res.missingTable);
    } catch (err) {
      console.error('Failed to load statuses:', err);
    } finally {
      setLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  useEffect(() => {
    const client = supabase;
    if (!client || !currentUserId) return;
    const channel = client
      .channel(`buzzchat_statuses_${currentUserId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_statuses' },
        () => {
          void loadStatuses();
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'status_views' },
        () => {
          void loadStatuses();
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [currentUserId, loadStatuses]);

  useEffect(() => {
    if (!imageFile) {
      setImagePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setImagePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const myStatuses = useMemo(
    () => statuses.filter((s) => s.user_id === currentUserId),
    [statuses, currentUserId]
  );

  const groupedOthers = useMemo(() => {
    const byUser = new Map<string, { author: Profile; items: UserStatus[]; hasUnviewed: boolean }>();
    for (const s of statuses) {
      if (s.user_id === currentUserId || !s.author) continue;
      const viewed = Boolean(s.views?.some((v) => v.viewer_id === currentUserId));
      const existing = byUser.get(s.user_id);
      if (existing) {
        existing.items.push(s);
        if (!viewed) existing.hasUnviewed = true;
      } else {
        byUser.set(s.user_id, {
          author: s.author,
          items: [s],
          hasUnviewed: !viewed,
        });
      }
    }
    const list = Array.from(byUser.values()).sort((a, b) => {
      const aLatest = new Date(a.items[a.items.length - 1].created_at).getTime();
      const bLatest = new Date(b.items[b.items.length - 1].created_at).getTime();
      return bLatest - aLatest;
    });
    return {
      recent: list.filter((g) => g.hasUnviewed),
      viewed: list.filter((g) => !g.hasUnviewed),
    };
  }, [statuses, currentUserId]);

  const viewerGroup = useMemo(() => {
    if (!viewerUserId) return null;
    if (viewerUserId === currentUserId && currentProfile) {
      return { author: currentProfile, items: myStatuses };
    }
    const found =
      groupedOthers.recent.find((g) => g.author.id === viewerUserId) ??
      groupedOthers.viewed.find((g) => g.author.id === viewerUserId);
    return found ? { author: found.author, items: found.items } : null;
  }, [viewerUserId, currentUserId, currentProfile, myStatuses, groupedOthers]);

  const handlePickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageFile(file);
    setTextDraft('');
    setComposerMode('image');
  };

  const handlePostStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (posting) return;
    setPosting(true);
    try {
      if (composerMode === 'image' && imageFile) {
        await statusService.createImageStatus({
          userId: currentUserId,
          file: imageFile,
          caption: textDraft,
        });
      } else {
        await statusService.createTextStatus({
          userId: currentUserId,
          content: textDraft,
          bgColor: selectedColor,
        });
      }
      setComposerMode(null);
      setTextDraft('');
      setImageFile(null);
      await loadStatuses();
      showToast('Status posted for 24 hours.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to post status.',
        'error'
      );
    } finally {
      setPosting(false);
    }
  };

  const handleViewed = useCallback(
    async (statusId: string): Promise<RecordStatusViewResult> => {
      const result = await statusService.markStatusViewed(statusId);

      if (result.outcome === 'recorded' || result.outcome === 'already_viewed') {
        setStatuses((prev) =>
          prev.map((s) => {
            if (s.id !== statusId) return s;
            const existing = s.views ?? [];
            if (existing.some((v) => v.viewer_id === currentUserId)) return s;
            return {
              ...s,
              views: [
                ...existing,
                {
                  status_id: statusId,
                  viewer_id: currentUserId,
                  viewed_at: new Date().toISOString(),
                  is_anonymous: Boolean(result.isAnonymous),
                },
              ],
            };
          })
        );
      }

      return result;
    },
    [currentUserId]
  );

  const handleDisableAnonymousViewing = useCallback(async () => {
    try {
      await updateUserSettings({ anonymous_status_viewing: false });
      void loadStatuses();
      showToast('Anonymous status viewing OFF (normal profile mode).', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update anonymous viewing.',
        'error'
      );
      throw err;
    }
  }, [updateUserSettings, loadStatuses, showToast]);

  const handleDeleteStatus = async (statusId: string) => {
    try {
      await statusService.deleteStatus(statusId);
      setStatuses((prev) => prev.filter((s) => s.id !== statusId));
      showToast('Status deleted.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not delete status.',
        'error'
      );
    }
  };

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      {/* Header */}
      <div className="flex min-h-[65px] items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <div>
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
            Status
          </h1>
          <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
            Updates disappear after 24 hours
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={missingTable}
            onClick={() => {
              setTextDraft('');
              setImageFile(null);
              setComposerMode('text');
            }}
            title="New text status"
            aria-label="Post a text status"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors disabled:opacity-40"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={missingTable}
            onClick={() => imageInputRef.current?.click()}
            title="New photo status"
            aria-label="Post a photo status"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors disabled:opacity-40"
          >
            <Camera className="h-4 w-4" />
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            onChange={handlePickPhoto}
            className="hidden"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {missingTable ? (
          <div className="p-5">
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 space-y-2">
              <p className="text-sm font-semibold text-[var(--cf-ink)]">
                Status table not set up yet
              </p>
              <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                Run the latest Status SQL migration in your Supabase SQL Editor to enable
                24-hour status updates.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* My Status */}
            <section className="border-b border-[var(--cf-border)] p-4">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (myStatuses.length > 0) {
                      setViewerUserId(currentUserId);
                    } else {
                      setComposerMode('text');
                    }
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <div
                    className={`relative flex shrink-0 items-center justify-center rounded-full p-0.5 ${
                      myStatuses.length > 0
                        ? 'ring-2 ring-[var(--cf-accent)]'
                        : 'ring-1 ring-[var(--cf-border)]'
                    }`}
                  >
                    <Avatar
                      name={currentProfile?.full_name || 'Me'}
                      src={currentProfile?.avatar_url}
                      size="md"
                    />
                    {myStatuses.length === 0 && (
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--cf-accent)] text-[#F5F0E5] ring-2 ring-[var(--cf-surface)]">
                        <Plus className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--cf-ink)]">
                      My Status
                    </p>
                    <p className="truncate text-xs text-[var(--cf-muted)]">
                      {myStatuses.length > 0
                        ? `${myStatuses.length} active · ${formatConversationDate(
                            myStatuses[myStatuses.length - 1].created_at
                          )}`
                        : 'Tap to add a status update'}
                    </p>
                  </div>
                </button>
              </div>
            </section>

            {/* Recent Updates */}
            {loading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className="h-10 w-10 animate-pulse rounded-full bg-[var(--cf-canvas)]" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-28 animate-pulse rounded bg-[var(--cf-canvas)]" />
                      <div className="h-3 w-20 animate-pulse rounded bg-[var(--cf-canvas)]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : groupedOthers.recent.length === 0 && groupedOthers.viewed.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <CircleDot className="mx-auto h-7 w-7 text-[var(--cf-muted)]/70" />
                <p className="text-sm font-medium text-[var(--cf-ink)]">
                  No updates from friends yet
                </p>
                <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                  Status updates from people you chat with will appear here for 24 hours.
                </p>
              </div>
            ) : (
              <>
                {groupedOthers.recent.length > 0 && (
                  <section className="border-b border-[var(--cf-border)]">
                    <p className="px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                      Recent updates
                    </p>
                    <div className="divide-y divide-[var(--cf-border)]/60">
                      {groupedOthers.recent.map((group) => (
                        <button
                          key={group.author.id}
                          type="button"
                          onClick={() => setViewerUserId(group.author.id)}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
                        >
                          <div className="flex shrink-0 items-center justify-center rounded-full p-0.5 ring-2 ring-[#22C55E]">
                            <Avatar
                              name={group.author.full_name}
                              src={group.author.avatar_url}
                              size="md"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                              {group.author.full_name}
                            </p>
                            <p className="text-xs text-[var(--cf-muted)]">
                              {formatConversationDate(
                                group.items[group.items.length - 1].created_at
                              )}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {groupedOthers.viewed.length > 0 && (
                  <section>
                    <p className="px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                      Viewed updates
                    </p>
                    <div className="divide-y divide-[var(--cf-border)]/60">
                      {groupedOthers.viewed.map((group) => (
                        <button
                          key={group.author.id}
                          type="button"
                          onClick={() => setViewerUserId(group.author.id)}
                          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
                        >
                          <div className="flex shrink-0 items-center justify-center rounded-full p-0.5 ring-2 ring-[var(--cf-border)]">
                            <Avatar
                              name={group.author.full_name}
                              src={group.author.avatar_url}
                              size="md"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-[var(--cf-ink)]">
                              {group.author.full_name}
                            </p>
                            <p className="text-xs text-[var(--cf-muted)]">
                              {formatConversationDate(
                                group.items[group.items.length - 1].created_at
                              )}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* Create Status Modal */}
      {composerMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create status update"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!posting) setComposerMode(null);
          }}
        >
          <form
            onSubmit={handlePostStatus}
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#1B211C] text-[#F5F0E5] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2">
                {composerMode === 'image' ? (
                  <ImageIcon className="h-4 w-4 text-[#A7C496]" />
                ) : (
                  <Pencil className="h-4 w-4 text-[#A7C496]" />
                )}
                <h2 className="font-serif-editorial text-base font-semibold">
                  {composerMode === 'image' ? 'Photo Status' : 'Text Status'}
                </h2>
              </div>
              <button
                type="button"
                disabled={posting}
                onClick={() => setComposerMode(null)}
                aria-label="Close status composer"
                className="rounded-lg p-1.5 text-[#E9E2D0]/80 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {composerMode === 'image' && imagePreviewUrl ? (
              <div className="flex h-72 items-center justify-center bg-black p-3">
                <img
                  src={imagePreviewUrl}
                  alt="Status preview"
                  className="max-h-full max-w-full rounded-lg object-contain"
                />
              </div>
            ) : (
              <div
                className="flex h-72 flex-col items-center justify-center p-6 transition-colors"
                style={{ backgroundColor: selectedColor }}
              >
                <textarea
                  rows={4}
                  maxLength={280}
                  autoFocus
                  value={textDraft}
                  onChange={(e) => setTextDraft(e.target.value)}
                  placeholder="Share a quick thought..."
                  className="w-full resize-none bg-transparent text-center font-serif-editorial text-xl font-medium text-[#F5F0E5] placeholder:text-[#F5F0E5]/55 focus:outline-none"
                />
                <div className="mt-4 flex items-center gap-2">
                  {STATUS_BG_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setSelectedColor(color)}
                      aria-label={`Select color ${color}`}
                      className={`h-6 w-6 rounded-full border-2 transition-transform ${
                        selectedColor === color
                          ? 'scale-110 border-[#F5F0E5]'
                          : 'border-white/30'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 border-t border-white/10 px-4 py-3">
              {composerMode === 'image' && (
                <input
                  type="text"
                  maxLength={200}
                  value={textDraft}
                  onChange={(e) => setTextDraft(e.target.value)}
                  placeholder="Add a caption (optional)..."
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/35 px-3 py-2 text-xs text-[#F5F0E5] placeholder:text-[#A6A17F] focus:border-[#6E8462] focus:outline-none"
                />
              )}
              {composerMode === 'text' && (
                <span className="flex-1 text-[11px] text-[#A6A17F] tabular-nums">
                  {textDraft.length}/280 · Visible for 24h
                </span>
              )}
              <button
                type="submit"
                disabled={
                  posting ||
                  (composerMode === 'text' && !textDraft.trim()) ||
                  (composerMode === 'image' && !imageFile)
                }
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 text-xs font-semibold text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{posting ? 'Posting...' : 'Post Status'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Screen Status Viewer */}
      <StatusViewerModal
        open={Boolean(viewerGroup && viewerGroup.items.length > 0)}
        statuses={viewerGroup?.items ?? []}
        author={viewerGroup?.author ?? null}
        currentUserId={currentUserId}
        anonymousViewingEnabled={anonymousViewingEnabled}
        secretIdentity={secretIdentity}
        onClose={() => setViewerUserId(null)}
        onViewed={handleViewed}
        onDisableAnonymousViewing={handleDisableAnonymousViewing}
        onRefreshViews={loadStatuses}
        onDelete={handleDeleteStatus}
        onReplyToStatus={onReplyToStatus}
      />
    </div>
  );
};
