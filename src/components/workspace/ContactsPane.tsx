import React, { useEffect, useState } from 'react';
import {
  Check,
  MessageSquare,
  Pencil,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { contactService } from '../../services/contactService';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../../contexts/ToastContext';
import type { Contact, Profile } from '../../types/chat';

interface ContactsPaneProps {
  currentUserId: string;
  contacts: Contact[];
  onlineUserIds: Set<string>;
  onContactsUpdated: () => Promise<void>;
  onStartDirectChat: (targetUserId: string) => Promise<void>;
  onInspectProfile: (profile: Profile) => void;
}

export const ContactsPane: React.FC<ContactsPaneProps> = ({
  currentUserId,
  contacts,
  onlineUserIds,
  onContactsUpdated,
  onStartDirectChat,
  onInspectProfile,
}) => {
  const { showToast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryResults, setDirectoryResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nicknameDraft, setNicknameDraft] = useState('');
  const [contactToRemove, setContactToRemove] = useState<Contact | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const savedUserIds = new Set(contacts.map((c) => c.contact_user_id));

  const normalizedQuery = searchQuery.trim().replace(/^@+/, '');

  useEffect(() => {
    if (!normalizedQuery) {
      setDirectoryResults([]);
      setSearching(false);
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const users = await contactService.searchDirectoryUsers(
          normalizedQuery,
          currentUserId
        );
        if (active) setDirectoryResults(users);
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setSearching(false);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [normalizedQuery, currentUserId]);

  const filteredContacts = contacts.filter((c) => {
    const q = searchQuery.trim().toLowerCase().replace(/^@+/, '');
    if (!q) return true;
    return (
      (c.nickname ?? '').toLowerCase().includes(q) ||
      (c.profile?.full_name ?? '').toLowerCase().includes(q) ||
      (c.profile?.username ?? '').toLowerCase().includes(q) ||
      (c.profile?.email ?? '').toLowerCase().includes(q)
    );
  });

  const handleAddContact = async (profile: Profile) => {
    setBusyId(profile.id);
    try {
      await contactService.addContact(currentUserId, profile.id);
      await onContactsUpdated();
      showToast(`${profile.full_name} added to contacts.`, 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to add contact.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveNickname = async (contactId: string) => {
    setBusyId(contactId);
    try {
      await contactService.updateContactNickname(contactId, nicknameDraft);
      await onContactsUpdated();
      setEditingId(null);
      showToast('Contact nickname updated.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update nickname.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!contactToRemove) return;
    setBusyId(contactToRemove.id);
    try {
      await contactService.removeContact(contactToRemove.id);
      await onContactsUpdated();
      showToast('Contact removed.', 'info');
      setContactToRemove(null);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not remove contact.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      <div className="border-b border-[var(--cf-border)] px-4 py-3.5">
        <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
          Contacts
        </h1>
        <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
          Manage saved contacts or discover people on BuzzChat
        </p>
      </div>

      <div className="border-b border-[var(--cf-border)] px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search contacts or enter exact @username..."
            aria-label="Search contacts and directory"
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

      <div className="flex-1 overflow-y-auto">
        {/* Saved Contacts */}
        <section aria-label="Saved contacts" className="border-b border-[var(--cf-border)]">
          <div className="px-4 py-2 text-xs font-semibold text-[var(--cf-muted)]">
            Saved Contacts ({filteredContacts.length})
          </div>
          {filteredContacts.length === 0 ? (
            <EmptyState
              icon={Users}
              title={searchQuery ? 'No matching contacts' : 'No saved contacts'}
              description={
                searchQuery
                  ? 'Try another name or search the directory below.'
                  : 'Add people from the directory below to keep them in your address book.'
              }
            />
          ) : (
            <div className="divide-y divide-[var(--cf-border)]/70">
              {filteredContacts.map((contact) => {
                const profile = contact.profile;
                if (!profile) return null;
                const displayName = contact.nickname?.trim() || profile.full_name;
                const isOnline = onlineUserIds.has(profile.id);
                const isEditing = editingId === contact.id;

                return (
                  <div
                    key={contact.id}
                    className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-[var(--cf-surface-hover)] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectProfile(profile)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <Avatar
                        name={displayName}
                        src={profile.avatar_url}
                        size="sm"
                        isOnline={isOnline}
                      />
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <div
                            className="flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="text"
                              value={nicknameDraft}
                              onChange={(e) => setNicknameDraft(e.target.value)}
                              placeholder={profile.full_name}
                              className="w-full rounded border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2 py-1 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveNickname(contact.id)}
                              aria-label="Save nickname"
                              className="rounded p-1 text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)]"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Cancel nickname edit"
                              className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <p className="truncate text-sm font-medium text-[var(--cf-ink)]">
                              {displayName}
                            </p>
                            <p className="truncate text-xs text-[var(--cf-muted)]">
                              @{profile.username}
                            </p>
                          </>
                        )}
                      </div>
                    </button>

                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onStartDirectChat(profile.id)}
                          title="Send message"
                          aria-label={`Message ${displayName}`}
                          className="rounded-lg p-1.5 text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)] transition-colors"
                        >
                          <MessageSquare className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(contact.id);
                            setNicknameDraft(contact.nickname ?? '');
                          }}
                          title="Edit nickname"
                          aria-label={`Edit nickname for ${displayName}`}
                          className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-colors"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setContactToRemove(contact)}
                          title="Remove contact"
                          aria-label={`Remove ${displayName}`}
                          className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)] transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Directory Discovery */}
        <section aria-label="User directory">
          <div className="flex items-center justify-between px-4 py-2 text-xs font-semibold text-[var(--cf-muted)]">
            <span>Find People</span>
            {searching && <span className="font-normal">Searching...</span>}
          </div>
          {!normalizedQuery ? (
            <p className="px-4 py-3 text-xs leading-relaxed text-[var(--cf-muted)]">
              Enter a user&apos;s exact <span className="font-medium text-[var(--cf-ink)]">@username</span> to find them, or search by name if they enabled it in Privacy settings.
            </p>
          ) : (() => {
            const nonSavedMatches = directoryResults.filter((p) => !savedUserIds.has(p.id));
            if (!searching && nonSavedMatches.length === 0) {
              return (
                <p className="px-4 py-3 text-xs leading-relaxed text-[var(--cf-muted)]">
                  No new people matched &ldquo;{searchQuery.trim()}&rdquo;. Check the exact @username, or note that name search requires the user&apos;s Privacy permission.
                </p>
              );
            }
            return (
              <div className="divide-y divide-[var(--cf-border)]/70">
                {nonSavedMatches.map((user) => (
                  <div
                    key={user.id}
                    className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-[var(--cf-surface-hover)] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectProfile(user)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <Avatar
                        name={user.full_name}
                        src={user.avatar_url}
                        size="sm"
                        isOnline={onlineUserIds.has(user.id)}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[var(--cf-ink)]">
                          {user.full_name}
                        </p>
                        <p className="truncate text-xs text-[var(--cf-muted)]">
                          @{user.username}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={busyId === user.id}
                        onClick={() => handleAddContact(user)}
                        title="Save contact"
                        aria-label={`Add ${user.full_name} to contacts`}
                        className="rounded-lg p-1.5 text-[var(--cf-ink)] hover:bg-[var(--cf-canvas)] transition-colors disabled:opacity-50"
                      >
                        <UserPlus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartDirectChat(user.id)}
                        title="Start conversation"
                        aria-label={`Message ${user.full_name}`}
                        className="rounded-lg p-1.5 text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)] transition-colors"
                      >
                        <MessageSquare className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(contactToRemove)}
        title="Remove contact"
        description={`Remove ${
          contactToRemove?.nickname || contactToRemove?.profile?.full_name || 'this user'
        } from your saved contacts? Your existing message history will remain intact.`}
        confirmLabel="Remove Contact"
        destructive
        loading={Boolean(busyId && contactToRemove && busyId === contactToRemove.id)}
        onConfirm={handleConfirmRemove}
        onCancel={() => setContactToRemove(null)}
      />
    </div>
  );
};
