import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Clock,
  Inbox,
  Lock,
  MessageSquare,
  QrCode,
  Search,
  Send,
  X,
} from 'lucide-react';
import { contactService } from '../../services/contactService';
import { Avatar } from '../ui/Avatar';
import { QrScannerModal } from '../modals/QrScannerModal';
import type { Conversation, Profile } from '../../types/chat';

interface SearchPaneProps {
  currentUserId: string;
  initialQuery?: string;
  conversations: Conversation[];
  onlineUserIds: Set<string>;
  onStartDirectChat: (targetUserId: string) => Promise<void>;
  onOpenConversation: (conversationId: string) => void;
  onInspectProfile: (profile: Profile) => void;
  onOpenShareHandle: () => void;
  onBack?: () => void;
}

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
  onBack,
}) => {
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [peopleResults, setPeopleResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (initialQuery) {
      setSearchQuery(initialQuery);
    }
  }, [initialQuery]);

  const normalizedQuery = searchQuery.trim().replace(/^@+/, '');

  useEffect(() => {
    if (!normalizedQuery) {
      setPeopleResults([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const users = await contactService.searchDirectoryUsers(
          normalizedQuery,
          currentUserId
        );
        if (!active) return;
        setPeopleResults(users);
      } catch (err: unknown) {
        if (active) {
          setSearchError(
            err instanceof Error ? err.message : 'Unable to search users right now.'
          );
        }
      } finally {
        if (active) setSearching(false);
      }
    }, 260);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [normalizedQuery, currentUserId]);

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

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      {/* Header */}
      <div className="flex min-h-[65px] items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to chats"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)] leading-tight">
              Find People
            </h1>
            <p className="mt-0.5 truncate text-xs text-[var(--cf-muted)]">
              Search @username or scan a QR code
            </p>
          </div>
        </div>
      </div>

      {/* People Search Input */}
      <div className="border-b border-[var(--cf-border)] px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search @username or name..."
            aria-label="Search people by username or name"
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
      </div>

      {/* Results / QR Actions */}
      <div className="flex-1 overflow-y-auto">
        {!normalizedQuery ? (
          <div className="p-5 space-y-3">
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
        ) : peopleResults.length === 0 ? (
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
        )}
      </div>

      {/* Live Camera & Gallery QR Code Scanner */}
      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(username) => {
          setSearchQuery(username);
        }}
        onSwitchToMyQr={onOpenShareHandle}
      />
    </div>
  );
};
