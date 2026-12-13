import React, { useEffect, useMemo, useState } from 'react';
import { Lock, QrCode, Search, X } from 'lucide-react';
import { contactService } from '../../services/contactService';
import { Avatar } from '../ui/Avatar';
import type { Contact, Profile } from '../../types/chat';

interface NewChatModalProps {
  open: boolean;
  currentUserId: string;
  contacts: Contact[];
  onlineUserIds: Set<string>;
  onClose: () => void;
  onSelectUser: (userId: string) => Promise<void>;
  onOpenShareHandle?: () => void;
}

export const NewChatModal: React.FC<NewChatModalProps> = ({
  open,
  currentUserId,
  contacts,
  onlineUserIds,
  onClose,
  onSelectUser,
  onOpenShareHandle,
}) => {
  const [query, setQuery] = useState('');
  const [directoryUsers, setDirectoryUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(false);

  const cleanQuery = query.trim().replace(/^@+/, '');

  useEffect(() => {
    if (!open) return;
    if (!cleanQuery) {
      setDirectoryUsers([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const timer = setTimeout(() => {
      contactService
        .searchDirectoryUsers(cleanQuery, currentUserId)
        .then((res) => {
          if (active) setDirectoryUsers(res);
        })
        .catch((err) => {
          console.error(err);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, cleanQuery, currentUserId]);

  const contactIds = useMemo(() => {
    const set = new Set<string>();
    for (const c of contacts) set.add(c.contact_user_id);
    return set;
  }, [contacts]);

  const users = useMemo(() => {
    const q = cleanQuery.toLowerCase();
    const seen = new Set<string>();
    const merged: Profile[] = [];

    for (const c of contacts) {
      const p = c.profile;
      if (!p || p.id === currentUserId) continue;
      if (
        !q ||
        (c.nickname ?? '').toLowerCase().includes(q) ||
        p.full_name.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q)
      ) {
        seen.add(p.id);
        merged.push(p);
      }
    }

    for (const u of directoryUsers) {
      if (!seen.has(u.id)) {
        seen.add(u.id);
        merged.push(u);
      }
    }

    return merged;
  }, [contacts, directoryUsers, cleanQuery, currentUserId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-chat-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-md flex-col rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-5 py-4">
          <h2 id="new-chat-title" className="font-serif-editorial text-lg font-semibold">
            New Conversation
          </h2>
          <div className="flex items-center gap-1">
            {onOpenShareHandle && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShareHandle();
                }}
                title="Share my @username & QR"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
              >
                <QrCode className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                <span>My QR</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="border-b border-[var(--cf-border)] p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search contacts or enter exact @username..."
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 pl-9 pr-3 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--cf-border)]/70">
          {loading ? (
            <p className="p-6 text-center text-xs text-[var(--cf-muted)]">
              Searching...
            </p>
          ) : users.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--cf-muted)]">
              {cleanQuery
                ? 'No matching users found. Enter their exact @username, or search by name if they allow it in Settings.'
                : 'No saved contacts yet. Enter someone’s exact @username to start a conversation.'}
            </p>
          ) : (
            users.map((u) => {
              const hideOnline = Boolean(u.is_private_account) && !contactIds.has(u.id);
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={async () => {
                    await onSelectUser(u.id);
                    onClose();
                  }}
                  className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-[var(--cf-surface)] transition-colors"
                >
                  <Avatar
                    name={u.full_name}
                    src={u.avatar_url}
                    size="sm"
                    isOnline={!hideOnline && onlineUserIds.has(u.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-medium">{u.full_name}</p>
                      {u.is_private_account && (
                        <span
                          title="Private account"
                          className="inline-flex items-center gap-0.5 rounded-full border border-[var(--cf-border)] bg-[var(--cf-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--cf-muted)]"
                        >
                          <Lock className="h-2.5 w-2.5" />
                          <span>Private</span>
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-[var(--cf-muted)]">
                      @{u.username}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
