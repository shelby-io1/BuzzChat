import React, { useEffect, useMemo, useState } from 'react';
import {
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
}) => {
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [results, setResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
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
      setResults([]);
      setSearching(false);
      return;
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const users = await contactService.searchDirectoryUsers(
          normalizedQuery,
          currentUserId
        );
        if (active) setResults(users);
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setSearching(false);
      }
    }, 250);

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

  const handleAction = async (user: Profile) => {
    const existing = directChatByPeerId.get(user.id);
    if (existing) {
      onOpenConversation(existing.id);
      return;
    }
    setBusyUserId(user.id);
    try {
      await onStartDirectChat(user.id);
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      {/* Header */}
      <div className="flex min-h-[65px] items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <div>
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
            Search
          </h1>
          <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
            Find people and send message requests
          </p>
        </div>
      </div>

      {/* Search Bar + Quick Scan QR Button */}
      <div className="border-b border-[var(--cf-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Enter exact @username or name..."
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
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            title="Scan QR code"
            aria-label="Scan QR code"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)] transition-colors"
          >
            <Camera className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Results */}
      <div className="flex-1 overflow-y-auto">
        {!normalizedQuery ? (
          <div className="p-5 space-y-4">
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 space-y-2">
              <p className="text-xs font-semibold text-[var(--cf-ink)]">
                Privacy-first discovery
              </p>
              <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                Type someone&apos;s exact{' '}
                <span className="font-medium text-[var(--cf-ink)]">@username</span> to find
                them and send a message request. You can also search by name if they enabled
                name search in Privacy settings.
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
          <p className="p-6 text-center text-xs text-[var(--cf-muted)]">
            Searching BuzzChat...
          </p>
        ) : results.length === 0 ? (
          <div className="p-6 text-center space-y-1.5">
            <p className="text-sm font-medium text-[var(--cf-ink)]">No people found</p>
            <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
              No account matched &ldquo;{searchQuery.trim()}&rdquo;. Check the exact
              @username, or note that searching by name requires their Privacy permission.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--cf-border)]/70">
            {results.map((user) => {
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
                          {user.full_name}
                        </p>
                        {isPrivateAccount && (
                          <span title="Private account" aria-label="Private account">
                            <Lock className="h-3 w-3 shrink-0 text-[var(--cf-muted)]" />
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-[var(--cf-muted)]">
                        @{user.username}
                      </p>
                      {isPrivateLocked ? (
                        <p className="mt-0.5 truncate text-[11px] text-[var(--cf-muted)]/85">
                          Private account
                        </p>
                      ) : (
                        user.bio && (
                          <p className="mt-0.5 truncate text-[11px] text-[var(--cf-muted)]/85">
                            {user.bio}
                          </p>
                        )
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={busyUserId === user.id}
                    onClick={() => void handleAction(user)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                      isConnected
                        ? 'border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface)]'
                        : isOutgoingPending
                          ? 'border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                          : 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]'
                    }`}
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
                        <span>{busyUserId === user.id ? 'Opening...' : 'Request'}</span>
                      </>
                    ) : (
                      <>
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>{busyUserId === user.id ? 'Opening...' : 'Message'}</span>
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
        onDetected={(username) => setSearchQuery(username)}
        onSwitchToMyQr={onOpenShareHandle}
      />
    </div>
  );
};
