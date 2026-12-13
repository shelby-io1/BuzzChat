import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  EyeOff,
  Lock,
  Megaphone,
  Search,
  Shuffle,
  Users,
  X,
} from 'lucide-react';
import { contactService } from '../../services/contactService';
import { Avatar } from '../ui/Avatar';
import {
  ANONYMOUS_COLORS,
  ANONYMOUS_EMOJIS,
  encodeAnonymousAvatar,
  generateRandomAlias,
} from '../../utils/anonymousHelpers';
import type { Contact, GroupKind, Profile } from '../../types/chat';

interface NewGroupModalProps {
  open: boolean;
  initialKind?: GroupKind;
  communityId?: string | null;
  communityName?: string | null;
  currentUserId: string;
  contacts: Contact[];
  onClose: () => void;
  onCreateGroup: (params: {
    title: string;
    description: string;
    memberIds: string[];
    groupKind: GroupKind;
    lockAnonymousAliases?: boolean;
    communityId?: string | null;
    creatorAlias?: string | null;
    creatorAvatar?: string | null;
  }) => Promise<void>;
}

export const NewGroupModal: React.FC<NewGroupModalProps> = ({
  open,
  initialKind = 'standard',
  communityId = null,
  communityName = null,
  currentUserId,
  contacts,
  onClose,
  onCreateGroup,
}) => {
  const [groupKind, setGroupKind] = useState<GroupKind>(initialKind);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [lockAliases, setLockAliases] = useState(false);
  const [creatorAlias, setCreatorAlias] = useState('');
  const [creatorEmoji, setCreatorEmoji] = useState(ANONYMOUS_EMOJIS[0]);
  const [creatorColor, setCreatorColor] = useState(ANONYMOUS_COLORS[0]);
  const [query, setQuery] = useState('');
  const [directoryUsers, setDirectoryUsers] = useState<Profile[]>([]);
  const [selectedProfiles, setSelectedProfiles] = useState<Map<string, Profile>>(new Map());
  const [submitting, setSubmitting] = useState(false);

  const cleanQuery = query.trim().replace(/^@+/, '');

  useEffect(() => {
    if (!open) return;
    setGroupKind(initialKind);
    setTitle('');
    setDescription('');
    setLockAliases(false);
    setCreatorAlias(generateRandomAlias());
    setCreatorEmoji(
      ANONYMOUS_EMOJIS[Math.floor(Math.random() * ANONYMOUS_EMOJIS.length)]
    );
    setCreatorColor(
      ANONYMOUS_COLORS[Math.floor(Math.random() * ANONYMOUS_COLORS.length)]
    );
    setQuery('');
    setDirectoryUsers([]);
    setSelectedProfiles(new Map());
    setSubmitting(false);
  }, [open, initialKind]);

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
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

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
    if (groupKind === 'anonymous' && creatorAlias.trim().length < 2) return;

    setSubmitting(true);
    try {
      await onCreateGroup({
        title,
        description,
        memberIds: Array.from(selectedProfiles.keys()),
        groupKind,
        lockAnonymousAliases: groupKind === 'anonymous' ? lockAliases : false,
        communityId,
        creatorAlias: groupKind === 'anonymous' ? creatorAlias.trim() : null,
        creatorAvatar:
          groupKind === 'anonymous'
            ? encodeAnonymousAvatar(creatorEmoji, creatorColor)
            : null,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const headingLabel =
    groupKind === 'anonymous'
      ? 'Create Anonymous Group'
      : groupKind === 'channel'
        ? 'Create Channel'
        : 'Create Group';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-group-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3.5">
          <div>
            <h2
              id="new-group-title"
              className="font-serif-editorial text-lg font-semibold leading-tight"
            >
              {headingLabel}
            </h2>
            {communityName && (
              <p className="text-[11px] text-[var(--cf-muted)]">
                Inside community: {communityName}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-3 border-b border-[var(--cf-border)] p-5 overflow-y-auto max-h-[54vh]">
            {/* Kind Switcher */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-1">
              {(
                [
                  { id: 'standard', label: 'Group', icon: Users },
                  { id: 'anonymous', label: 'Anonymous', icon: EyeOff },
                  { id: 'channel', label: 'Channel', icon: Megaphone },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = groupKind === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGroupKind(tab.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink,#F5F0E5)] shadow-xs'
                        : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div>
              <label
                htmlFor="group-title-input"
                className="block text-xs font-medium"
              >
                {groupKind === 'channel' ? 'Channel name' : 'Group name'}
              </label>
              <input
                id="group-title-input"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  groupKind === 'anonymous'
                    ? 'Confessions, Honest Feedback...'
                    : groupKind === 'channel'
                      ? 'Product Updates, Announcements...'
                      : 'Design Architecture'
                }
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
                placeholder={
                  groupKind === 'channel'
                    ? 'Broadcast news and updates to subscribers'
                    : 'Shared space for conversations'
                }
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-sm text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
            </div>

            {groupKind === 'channel' && (
              <p className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)]/70 px-3 py-2 text-[11px] text-[var(--cf-muted)]">
                Only <strong>Admins</strong> can post messages, media, or polls in a Channel. Subscribers can read, react, and vote.
              </p>
            )}

            {groupKind === 'anonymous' && (
              <div className="space-y-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)]/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      style={{ backgroundColor: creatorColor }}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-base select-none"
                    >
                      {creatorEmoji}
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-[var(--cf-ink)]">
                        Your anonymous name
                      </p>
                      <p className="text-[10.5px] text-[var(--cf-muted)]">
                        Full anonymity — nobody sees real names
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatorAlias(generateRandomAlias());
                      setCreatorEmoji(
                        ANONYMOUS_EMOJIS[
                          Math.floor(Math.random() * ANONYMOUS_EMOJIS.length)
                        ]
                      );
                      setCreatorColor(
                        ANONYMOUS_COLORS[
                          Math.floor(Math.random() * ANONYMOUS_COLORS.length)
                        ]
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)]"
                  >
                    <Shuffle className="h-3 w-3" />
                    <span>Random</span>
                  </button>
                </div>

                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={28}
                  value={creatorAlias}
                  onChange={(e) => setCreatorAlias(e.target.value)}
                  placeholder="Pick your alias (2-28 chars)"
                  className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                />

                <div className="flex items-center justify-between gap-3 pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                    <span className="text-[11.5px] font-medium text-[var(--cf-ink)]">
                      Lock aliases after joining
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={lockAliases}
                    onClick={() => setLockAliases((prev) => !prev)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      lockAliases ? 'bg-[var(--cf-accent)]' : 'bg-[var(--cf-border)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        lockAliases ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            <div className="pt-1">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    groupKind === 'channel'
                      ? 'Add subscribers by contact or @username...'
                      : 'Invite members by contact or exact @username...'
                  }
                  className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 pl-9 pr-3 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[var(--cf-border)]/70">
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
                          ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink,#F5F0E5)]'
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

          <div className="flex items-center justify-between border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3">
            <span className="text-xs text-[var(--cf-muted)] tabular-nums">
              {selectedProfiles.size}{' '}
              {selectedProfiles.size === 1 ? 'person' : 'people'} selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  submitting ||
                  !title.trim() ||
                  (groupKind === 'anonymous' && creatorAlias.trim().length < 2)
                }
                className="rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
              >
                {submitting
                  ? 'Creating...'
                  : groupKind === 'anonymous'
                    ? 'Create Anonymous'
                    : groupKind === 'channel'
                      ? 'Create Channel'
                      : 'Create Group'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
