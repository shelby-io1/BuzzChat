import React, { useEffect, useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { contactService } from '../../services/contactService';
import { Avatar } from '../ui/Avatar';
import type { Contact, Profile } from '../../types/chat';

interface NewGroupModalProps {
  open: boolean;
  currentUserId: string;
  contacts: Contact[];
  onClose: () => void;
  onCreateGroup: (params: {
    title: string;
    description: string;
    memberIds: string[];
  }) => Promise<void>;
}

export const NewGroupModal: React.FC<NewGroupModalProps> = ({
  open,
  currentUserId,
  contacts,
  onClose,
  onCreateGroup,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [query, setQuery] = useState('');
  const [directoryUsers, setDirectoryUsers] = useState<Profile[]>([]);
  const [selectedProfiles, setSelectedProfiles] = useState<Map<string, Profile>>(new Map());
  const [submitting, setSubmitting] = useState(false);

  const cleanQuery = query.trim().replace(/^@+/, '');

  useEffect(() => {
    if (!open) return;
    if (!cleanQuery) {
      setDirectoryUsers([]);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      contactService
        .searchDirectoryUsers(cleanQuery, currentUserId)
        .then((res) => {
          if (active) setDirectoryUsers(res);
        })
        .catch((err) => {
          console.error(err);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, cleanQuery, currentUserId]);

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

    if (!q) {
      selectedProfiles.forEach((p, id) => {
        if (!seen.has(id)) {
          seen.add(id);
          merged.push(p);
        }
      });
    }

    return merged;
  }, [contacts, directoryUsers, selectedProfiles, cleanQuery, currentUserId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleMember = (profile: Profile) => {
    setSelectedProfiles((prev) => {
      const next = new Map(prev);
      if (next.has(profile.id)) next.delete(profile.id);
      else next.set(profile.id, profile);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      await onCreateGroup({
        title,
        description,
        memberIds: Array.from(selectedProfiles.keys()),
      });
      setTitle('');
      setDescription('');
      setQuery('');
      setSelectedProfiles(new Map());
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-group-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-5 py-4">
          <h2 id="new-group-title" className="font-serif-editorial text-lg font-semibold">
            Create Group Conversation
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

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-3 border-b border-[var(--cf-border)] p-5">
            <div>
              <label
                htmlFor="group-title-input"
                className="block text-xs font-medium"
              >
                Group name
              </label>
              <input
                id="group-title-input"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Design Architecture"
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-sm text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="group-desc-input"
                className="block text-xs font-medium"
              >
                Description (optional)
              </label>
              <input
                id="group-desc-input"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Shared space for product decisions and notes"
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-sm text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
            </div>

            <div className="pt-1">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search contacts or enter exact @username..."
                  className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 pl-9 pr-3 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--cf-border)]/70">
            {users.length === 0 ? (
              <p className="p-6 text-center text-xs text-[var(--cf-muted)]">
                {cleanQuery
                  ? 'No matching users found. Enter their exact @username, or search by name if they allow it in Settings.'
                  : 'No saved contacts yet. Enter someone’s exact @username to invite them.'}
              </p>
            ) : (
              users.map((u) => {
                const selected = selectedProfiles.has(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleMember(u)}
                    className="flex w-full items-center justify-between gap-3 px-5 py-2.5 text-left hover:bg-[var(--cf-surface)] transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={u.full_name} src={u.avatar_url} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{u.full_name}</p>
                        <p className="truncate text-xs text-[var(--cf-muted)]">
                          @{u.username}
                        </p>
                      </div>
                    </div>
                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                        selected
                          ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[#F5F0E5]'
                          : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[var(--cf-border)] px-5 py-3.5">
            <span className="text-xs tabular-nums text-[var(--cf-muted)]">
              {selectedProfiles.size} selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--cf-border)] px-4 py-2 text-xs font-medium hover:bg-[var(--cf-surface)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !title.trim()}
                className="rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-medium text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
              >
                {submitting ? 'Creating...' : 'Create Group'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
