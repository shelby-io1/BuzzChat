import React, { useEffect, useMemo, useState } from 'react';
import { Check, Layers, Search, Users, X } from 'lucide-react';
import { contactService } from '../../services/contactService';
import { Avatar } from '../ui/Avatar';
import type { Contact, Conversation, Profile } from '../../types/chat';

interface CreateCommunityModalProps {
  open: boolean;
  currentUserId: string;
  contacts: Contact[];
  adminGroups: Conversation[];
  onClose: () => void;
  onCreateCommunity: (params: {
    name: string;
    description: string;
    memberIds: string[];
    groupIds: string[];
  }) => Promise<void>;
}

export const CreateCommunityModal: React.FC<CreateCommunityModalProps> = ({
  open,
  currentUserId,
  contacts,
  adminGroups,
  onClose,
  onCreateCommunity,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [memberQuery, setMemberQuery] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(new Set());
  const [selectedGroupIds, setSelectedGroupIds] = useState<Set<string>>(new Set());
  const [directoryMatches, setDirectoryMatches] = useState<Profile[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setMemberQuery('');
    setSelectedMemberIds(new Set());
    setSelectedGroupIds(new Set());
    setDirectoryMatches([]);
    setCreating(false);
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !creating) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, creating, onClose]);

  useEffect(() => {
    if (!open) return;
    const clean = memberQuery.trim().replace(/^@+/, '');
    if (!clean) {
      setDirectoryMatches([]);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      contactService
        .searchDirectoryUsers(clean, currentUserId)
        .then((users) => {
          if (active) setDirectoryMatches(users);
        })
        .catch(() => {
          if (active) setDirectoryMatches([]);
        });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, memberQuery, currentUserId]);

  const candidateUsers = useMemo(() => {
    const q = memberQuery.trim().replace(/^@+/, '').toLowerCase();
    const map = new Map<string, Profile>();
    contacts.forEach((c) => {
      if (!c.profile) return;
      if (
        !q ||
        c.profile.full_name.toLowerCase().includes(q) ||
        c.profile.username.toLowerCase().includes(q)
      ) {
        map.set(c.profile.id, c.profile);
      }
    });
    directoryMatches.forEach((u) => {
      if (u.id !== currentUserId) map.set(u.id, u);
    });
    return Array.from(map.values());
  }, [contacts, directoryMatches, memberQuery, currentUserId]);

  if (!open) return null;

  const toggleMember = (uid: string) => {
    setSelectedMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const toggleGroup = (gid: string) => {
    setSelectedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(gid)) next.delete(gid);
      else next.add(gid);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Community name is required.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await onCreateCommunity({
        name: name.trim(),
        description: description.trim(),
        memberIds: Array.from(selectedMemberIds),
        groupIds: Array.from(selectedGroupIds),
      });
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to create community.'
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-community-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!creating) onClose();
      }}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#10B981]/15 text-[#10B981]">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="create-community-title"
                className="font-serif-editorial text-base font-semibold leading-tight"
              >
                New Community
              </h2>
              <p className="text-[11px] text-[var(--cf-muted)]">
                Bring groups, anonymous spaces, and channels together
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={creating}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-[var(--cf-danger)]/35 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="comm-name-input"
              className="block text-xs font-semibold text-[var(--cf-ink)] mb-1"
            >
              Community name
            </label>
            <input
              id="comm-name-input"
              type="text"
              autoFocus
              maxLength={100}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Campus Hub, Design Guild..."
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="comm-desc-input"
              className="block text-xs font-semibold text-[var(--cf-ink)] mb-1"
            >
              Description (optional)
            </label>
            <textarea
              id="comm-desc-input"
              rows={2}
              maxLength={240}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What brings these groups together?"
              className="w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
            />
          </div>

          <p className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)]/70 px-3 py-2 text-[11px] text-[var(--cf-muted)]">
            An official <strong>Announcements</strong> channel is created automatically inside your community.
          </p>

          {/* Optional: Link existing groups/channels */}
          {adminGroups.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-[var(--cf-ink)]">
                Link existing groups or channels ({selectedGroupIds.size} selected)
              </p>
              <div className="max-h-32 overflow-y-auto rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-1.5 space-y-1">
                {adminGroups.map((g) => {
                  const checked = selectedGroupIds.has(g.id);
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGroup(g.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                        checked
                          ? 'bg-[var(--cf-accent)]/14 text-[var(--cf-ink)]'
                          : 'hover:bg-[var(--cf-canvas)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Users className="h-3.5 w-3.5 shrink-0 text-[var(--cf-muted)]" />
                        <span className="truncate font-medium">
                          {g.title || 'Untitled Group'}
                        </span>
                      </span>
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink,#F5F0E5)]'
                            : 'border-[var(--cf-border)]'
                        }`}
                      >
                        {checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Invite Members */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              Invite members ({selectedMemberIds.size} selected)
            </p>
            <div className="relative mb-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-muted)]" />
              <input
                type="search"
                value={memberQuery}
                onChange={(e) => setMemberQuery(e.target.value)}
                placeholder="Search contacts or exact @username..."
                className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 pl-8.5 pr-3 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
            </div>

            <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-1.5 space-y-1">
              {candidateUsers.length === 0 ? (
                <p className="py-4 text-center text-xs text-[var(--cf-muted)]">
                  Type an exact @username to invite people.
                </p>
              ) : (
                candidateUsers.map((u) => {
                  const checked = selectedMemberIds.has(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleMember(u.id)}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                        checked
                          ? 'bg-[var(--cf-accent)]/14'
                          : 'hover:bg-[var(--cf-canvas)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Avatar name={u.full_name} src={u.avatar_url} size="xs" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                            {u.full_name}
                          </p>
                          <p className="truncate text-[10.5px] text-[var(--cf-muted)]">
                            @{u.username}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink,#F5F0E5)]'
                            : 'border-[var(--cf-border)]'
                        }`}
                      >
                        {checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={creating}
              onClick={onClose}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3.5 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating || !name.trim()}
              className="rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
            >
              {creating ? 'Creating...' : 'Create Community'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
