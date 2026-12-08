import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { contactService } from '../../services/contactService';
import { Avatar } from '../ui/Avatar';
import type { Profile } from '../../types/chat';

interface NewChatModalProps {
  open: boolean;
  currentUserId: string;
  onlineUserIds: Set<string>;
  onClose: () => void;
  onSelectUser: (userId: string) => Promise<void>;
}

export const NewChatModal: React.FC<NewChatModalProps> = ({
  open,
  currentUserId,
  onlineUserIds,
  onClose,
  onSelectUser,
}) => {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    contactService
      .searchDirectoryUsers(query, currentUserId)
      .then((res) => {
        if (active) setUsers(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, query, currentUserId]);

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
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[var(--cf-border)] p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search people by name or @username..."
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 pl-9 pr-3 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--cf-border)]/70">
          {loading ? (
            <p className="p-6 text-center text-xs text-[var(--cf-muted)]">
              Loading directory...
            </p>
          ) : users.length === 0 ? (
            <p className="p-6 text-center text-xs text-[var(--cf-muted)]">
              No matching users found.
            </p>
          ) : (
            users.map((u) => (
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
                  isOnline={onlineUserIds.has(u.id)}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{u.full_name}</p>
                  <p className="truncate text-xs text-[var(--cf-muted)]">
                    @{u.username}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
