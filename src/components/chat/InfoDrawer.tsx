import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  EyeOff,
  FileText,
  Flag,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Pencil,
  Send,
  Shield,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { contactService } from '../../services/contactService';
import { conversationService } from '../../services/conversationService';
import { storageService } from '../../services/storageService';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { AnonymousAliasModal } from '../modals/AnonymousAliasModal';
import { ReportModal } from '../modals/ReportModal';
import { formatConversationDate, formatFileSize, formatLastSeen, isSafeUrl } from '../../utils/formatters';
import { getAnonymousMemberDisplay } from '../../utils/anonymousHelpers';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import { isAudioAttachment } from '../../utils/voiceHelpers';
import { useToast } from '../../contexts/ToastContext';
import type { Attachment, Contact, Conversation, ConversationMember, Profile } from '../../types/chat';

interface InfoDrawerProps {
  open: boolean;
  conversation: Conversation | null;
  conversations?: Conversation[];
  inspectedProfile: Profile | null;
  attachments: Attachment[];
  contactsMap: Map<string, Contact>;
  currentUserId: string;
  onlineUserIds: Set<string>;
  onClose: () => void;
  onRefreshConversations: () => Promise<void>;
  onOpenAttachment: (attachment: Attachment) => void;
  onStartDirectChat: (userId: string) => Promise<void>;
  onLeftOrDeletedConversation: () => void;
}

export const InfoDrawer: React.FC<InfoDrawerProps> = ({
  open,
  conversation,
  conversations = [],
  inspectedProfile,
  attachments,
  contactsMap,
  currentUserId,
  onlineUserIds,
  onClose,
  onRefreshConversations,
  onOpenAttachment,
  onStartDirectChat,
  onLeftOrDeletedConversation,
}) => {
  const { showToast } = useToast();
  const groupAvatarInputRef = useRef<HTMLInputElement>(null);

  const [editingGroup, setEditingGroup] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);

  const [addingMemberOpen, setAddingMemberOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [candidateUsers, setCandidateUsers] = useState<Profile[]>([]);

  const [memberToRemove, setMemberToRemove] = useState<ConversationMember | null>(null);
  const [confirmLeaveGroup, setConfirmLeaveGroup] = useState(false);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);
  const [aliasModalOpen, setAliasModalOpen] = useState(false);
  const [reportAccountTarget, setReportAccountTarget] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (conversation) {
      setGroupTitle(conversation.title ?? '');
      setGroupDesc(conversation.description ?? '');
      setEditingGroup(false);
      setAddingMemberOpen(false);
    }
  }, [conversation?.id, conversation?.title, conversation?.description]);

  useEffect(() => {
    if (!addingMemberOpen || !conversation) return;
    let active = true;
    const existingIds = new Set(conversation.members.map((m) => m.user_id));
    const clean = memberSearch.trim().replace(/^@+/, '');
    const q = clean.toLowerCase();

    const matchingContacts: Profile[] = [];
    const seen = new Set<string>();
    contactsMap.forEach((contact) => {
      const p = contact.profile;
      if (!p || existingIds.has(p.id)) return;
      if (
        !q ||
        (contact.nickname ?? '').toLowerCase().includes(q) ||
        p.full_name.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q)
      ) {
        seen.add(p.id);
        matchingContacts.push(p);
      }
    });

    if (!clean) {
      setCandidateUsers(matchingContacts);
      return;
    }

    const timer = setTimeout(() => {
      contactService
        .searchDirectoryUsers(clean, currentUserId)
        .then((users) => {
          if (!active) return;
          const merged = [...matchingContacts];
          for (const u of users) {
            if (!existingIds.has(u.id) && !seen.has(u.id)) {
              seen.add(u.id);
              merged.push(u);
            }
          }
          setCandidateUsers(merged);
        })
        .catch((err) => {
          console.error(err);
          if (active) setCandidateUsers(matchingContacts);
        });
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [addingMemberOpen, memberSearch, conversation, currentUserId, contactsMap]);

  if (!open) return null;

  // Profile Inspection Mode (e.g. from Search pane when no conversation is targeted)
  if (!conversation && inspectedProfile) {
    const existingDirect = conversations.find(
      (c) =>
        c.type === 'direct' &&
        c.members.some((m) => m.user_id === inspectedProfile.id)
    );
    const isConnected = Boolean(
      existingDirect && existingDirect.request_status === 'accepted'
    );
    const isPending = Boolean(
      existingDirect && existingDirect.request_status === 'pending'
    );
    const isPrivateAccount = Boolean(inspectedProfile.is_private_account);
    const isPrivateLocked = isPrivateAccount && !isConnected;
    const isOnline = !isPrivateLocked && onlineUserIds.has(inspectedProfile.id);

    return (
      <aside
        aria-label="Profile details"
        className="flex h-full w-full lg:w-80 shrink-0 flex-col border-l border-[var(--cf-border)] bg-[var(--cf-surface)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
          <h2 className="font-serif-editorial text-base font-semibold text-[var(--cf-ink)]">
            Profile Details
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          <div className="flex flex-col items-center text-center">
            <Avatar
              name={inspectedProfile.full_name}
              src={inspectedProfile.avatar_url}
              size="xl"
              isOnline={isOnline}
            />
            <div className="mt-3 flex items-center justify-center gap-1.5">
              <h3 className="font-serif-editorial text-lg font-semibold text-[var(--cf-ink)]">
                {inspectedProfile.full_name}
              </h3>
              {isPrivateAccount && (
                <Lock
                  className="h-3.5 w-3.5 text-[var(--cf-muted)]"
                  aria-label="Private account"
                />
              )}
            </div>
            <p className="text-xs text-[var(--cf-muted)]">
              @{inspectedProfile.username}
              {isPrivateLocked
                ? ' · Private account'
                : ` · ${
                    isOnline ? 'Online' : formatLastSeen(inspectedProfile.last_seen_at)
                  }`}
            </p>
            <button
              type="button"
              onClick={() => void onStartDirectChat(inspectedProfile.id)}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-medium text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors"
            >
              {isPrivateLocked ? (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>{isPending ? 'View Request' : 'Send Request'}</span>
                </>
              ) : (
                <>
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Send Message</span>
                </>
              )}
            </button>
          </div>

          {isPrivateLocked ? (
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 text-center space-y-2">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cf-surface)] text-[var(--cf-accent)]">
                <Lock className="h-4 w-4" />
              </div>
              <p className="text-xs font-semibold text-[var(--cf-ink)]">
                This account is private
              </p>
              <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                Send a message request to chat and view their bio, online status, and 24h status updates once accepted.
              </p>
            </div>
          ) : (
            <div className="border-t border-[var(--cf-border)] pt-4">
              <h4 className="text-xs font-semibold text-[var(--cf-muted)]">About</h4>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--cf-ink)]">
                {inspectedProfile.bio || 'No status bio set.'}
              </p>
            </div>
          )}

          {inspectedProfile.id !== currentUserId && (
            <button
              type="button"
              onClick={() =>
                setReportAccountTarget({
                  id: inspectedProfile.id,
                  label: `${inspectedProfile.full_name} (@${inspectedProfile.username})`,
                })
              }
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--cf-danger)] hover:opacity-90"
            >
              <Flag className="h-3.5 w-3.5" />
              <span>Report Account</span>
            </button>
          )}
        </div>
        {reportAccountTarget && (
          <ReportModal
            open
            targetType="account"
            targetId={reportAccountTarget.id}
            targetLabel={reportAccountTarget.label}
            onClose={() => setReportAccountTarget(null)}
          />
        )}
      </aside>
    );
  }

  if (!conversation) return null;

  const display = getConversationDisplay(conversation, currentUserId, contactsMap);
  const images = attachments.filter((a) => a.kind === 'image');
  const documents = attachments.filter(
    (a) => a.kind === 'document' && !isAudioAttachment(a)
  );

  const handleSaveGroupMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupTitle.trim()) return;
    setSavingGroup(true);
    try {
      await conversationService.updateGroupMetadata(conversation.id, {
        title: groupTitle,
        description: groupDesc,
      });
      await onRefreshConversations();
      setEditingGroup(false);
      showToast('Group information updated.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update group.',
        'error'
      );
    } finally {
      setSavingGroup(false);
    }
  };

  const handleGroupAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const url = await storageService.uploadAvatar(`group_${conversation.id}`, file);
      await conversationService.updateGroupMetadata(conversation.id, {
        avatar_url: url,
      });
      await onRefreshConversations();
      showToast('Group photo updated.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to upload group photo.',
        'error'
      );
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleAddMember = async (userId: string) => {
    setBusy(true);
    try {
      await conversationService.addGroupMembers(conversation.id, [userId]);
      await onRefreshConversations();
      showToast('Participant added.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to add member.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRole = async (member: ConversationMember) => {
    const nextRole = member.role === 'admin' ? 'member' : 'admin';
    setBusy(true);
    try {
      await conversationService.updateMemberRole(
        conversation.id,
        member.user_id,
        nextRole
      );
      await onRefreshConversations();
      showToast(
        nextRole === 'admin' ? 'Promoted to group admin.' : 'Admin role removed.',
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not update role.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!memberToRemove) return;
    setBusy(true);
    try {
      await conversationService.removeMember(conversation.id, memberToRemove.user_id);
      await onRefreshConversations();
      setMemberToRemove(null);
      showToast('Participant removed.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to remove participant.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveGroup = async () => {
    setBusy(true);
    try {
      await conversationService.removeMember(conversation.id, currentUserId);
      setConfirmLeaveGroup(false);
      onLeftOrDeletedConversation();
      showToast('You left the group.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to leave group.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteGroup = async () => {
    setBusy(true);
    try {
      await conversationService.deleteConversation(conversation.id);
      setConfirmDeleteGroup(false);
      onLeftOrDeletedConversation();
      showToast('Group deleted.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete group.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside
      aria-label="Conversation details"
      className="flex h-full w-full lg:w-80 shrink-0 flex-col border-l border-[var(--cf-border)] bg-[var(--cf-surface)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <h2 className="font-serif-editorial text-base font-semibold text-[var(--cf-ink)]">
          {display.isAnonymous
            ? 'Anonymous Group'
            : display.isChannel
              ? 'Channel Details'
              : display.isGroup
                ? 'Group Details'
                : 'Contact Info'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details panel"
          className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--cf-border)]">
        {/* Identity Summary */}
        <section className="p-5">
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <Avatar
                name={display.title}
                src={display.avatarUrl}
                size="xl"
                isGroup={display.isGroup}
                isOnline={
                  !display.isGroup &&
                  !display.isPendingRequest &&
                  Boolean(display.otherProfile && onlineUserIds.has(display.otherProfile.id))
                }
              />
              {display.isGroup && display.isAdmin && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => groupAvatarInputRef.current?.click()}
                    aria-label="Change group photo"
                    className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-[var(--cf-border)] bg-[var(--cf-accent)] text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                  </button>
                  <input
                    ref={groupAvatarInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleGroupAvatarChange}
                    className="hidden"
                  />
                </>
              )}
            </div>

            {editingGroup ? (
              <form onSubmit={handleSaveGroupMeta} className="mt-4 w-full space-y-2.5 text-left">
                <input
                  type="text"
                  required
                  value={groupTitle}
                  onChange={(e) => setGroupTitle(e.target.value)}
                  className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 text-sm text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                />
                <textarea
                  rows={2}
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Group description..."
                  className="w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingGroup(false)}
                    className="rounded px-2.5 py-1 text-xs text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingGroup}
                    className="inline-flex items-center gap-1 rounded bg-[var(--cf-accent)] px-3 py-1 text-xs font-medium text-[#F5F0E5]"
                  >
                    <Check className="h-3 w-3" />
                    <span>{savingGroup ? 'Saving...' : 'Save'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="mt-3 flex items-center gap-1.5">
                  <h3 className="font-serif-editorial text-lg font-semibold text-[var(--cf-ink)]">
                    {display.title}
                  </h3>
                  {display.isGroup && display.isAdmin && (
                    <button
                      type="button"
                      onClick={() => setEditingGroup(true)}
                      aria-label="Edit group info"
                      className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
                  {display.subtitle}
                </p>
                {display.isGroup ? (
                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--cf-muted)]">
                    {conversation.description || 'No group description provided.'}
                  </p>
                ) : display.isPendingRequest && display.otherProfile?.is_private_account ? (
                  <div className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-[11px] text-[var(--cf-muted)]">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
                    <span>Private account — Bio unlocks after request is accepted.</span>
                  </div>
                ) : (
                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--cf-muted)]">
                    {display.otherProfile?.bio || 'No status bio set.'}
                  </p>
                )}
                {display.otherProfile && (
                  <button
                    type="button"
                    onClick={() =>
                      setReportAccountTarget({
                        id: display.otherProfile!.id,
                        label: `${display.otherProfile!.full_name} (@${display.otherProfile!.username})`,
                      })
                    }
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-danger)]/35 bg-[var(--cf-danger-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--cf-danger)] hover:opacity-90"
                  >
                    <Flag className="h-3 w-3" />
                    <span>Report Account</span>
                  </button>
                )}
              </>
            )}
          </div>
        </section>

        {/* Shared Media Grid */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--cf-muted)]">
            <span>Shared Media</span>
            <span className="tabular-nums">{images.length}</span>
          </div>
          {images.length === 0 ? (
            <p className="text-xs text-[var(--cf-muted)]">No images shared yet.</p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {images.slice(0, 9).map((img) =>
                isSafeUrl(img.signed_url) ? (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => onOpenAttachment(img)}
                    className="aspect-square overflow-hidden rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] hover:opacity-90"
                  >
                    <img
                      src={img.signed_url}
                      alt={img.file_name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </button>
                ) : null
              )}
            </div>
          )}
        </section>

        {/* Shared Documents */}
        <section className="p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--cf-muted)]">
            <span>Shared Documents</span>
            <span className="tabular-nums">{documents.length}</span>
          </div>
          {documents.length === 0 ? (
            <p className="text-xs text-[var(--cf-muted)]">No documents shared yet.</p>
          ) : (
            <div className="space-y-2">
              {documents.slice(0, 8).map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText className="h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                        {doc.file_name}
                      </p>
                      <p className="tabular-nums text-[11px] text-[var(--cf-muted)]">
                        {formatFileSize(doc.file_size)} ·{' '}
                        {formatConversationDate(doc.created_at)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void storageService.downloadAttachment(
                        doc.storage_path,
                        doc.file_name
                      )
                    }
                    aria-label={`Download ${doc.file_name}`}
                    className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Group Members & Admin Controls */}
        {display.isGroup && (
          <section className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--cf-muted)]">
                Participants ({conversation.members.length})
              </span>
              {display.isAdmin && (
                <button
                  type="button"
                  onClick={() => setAddingMemberOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--cf-accent)] hover:bg-[var(--cf-canvas)]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{addingMemberOpen ? 'Done' : 'Add'}</span>
                </button>
              )}
            </div>

            {addingMemberOpen && display.isAdmin && (
              <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5 space-y-2">
                <input
                  type="search"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search contacts or enter exact @username..."
                  className="w-full rounded border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                />
                <div className="max-h-36 overflow-y-auto divide-y divide-[var(--cf-border)]/60">
                  {candidateUsers.length === 0 ? (
                    <p className="py-2 text-center text-[11px] text-[var(--cf-muted)]">
                      No additional users found
                    </p>
                  ) : (
                    candidateUsers.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAddMember(u.id)}
                        className="flex w-full items-center justify-between gap-2 py-1.5 px-1 text-left text-xs hover:bg-[var(--cf-surface)]"
                      >
                        <span className="truncate font-medium">{u.full_name}</span>
                        <span className="text-[var(--cf-accent)]">Add</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

        {/* Anonymous Identity Card (Anonymous Groups only) */}
        {display.isAnonymous && (() => {
          const myAnon = getAnonymousMemberDisplay(display.myMembership);
          return (
            <div className="space-y-3 pb-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  <EyeOff className="h-3.5 w-3.5 text-[#8B5CF6]" />
                  <span>My Anonymous Identity</span>
                </h4>
                {display.lockAnonymousAliases ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cf-canvas)] border border-[var(--cf-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-muted)]">
                    <Lock className="h-2.5 w-2.5" />
                    <span>Locked</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAliasModalOpen(true)}
                    className="text-xs font-semibold text-[var(--cf-accent)] hover:underline"
                  >
                    Edit alias
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3">
                <span
                  style={{ backgroundColor: myAnon.color }}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg select-none"
                >
                  {myAnon.emoji}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                    {myAnon.alias}
                  </p>
                  <p className="text-[11px] text-[var(--cf-muted)]">
                    Visible only inside this group
                  </p>
                </div>
              </div>

              {display.isAdmin && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5">
                  <div>
                    <p className="text-xs font-medium text-[var(--cf-ink)]">
                      Lock anonymous aliases
                    </p>
                    <p className="text-[10.5px] text-[var(--cf-muted)]">
                      Prevent members from changing their alias
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    disabled={busy}
                    aria-checked={display.lockAnonymousAliases}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await conversationService.updateGroupMetadata(conversation.id, {
                          lock_anonymous_aliases: !display.lockAnonymousAliases,
                        });
                        await onRefreshConversations();
                        showToast(
                          !display.lockAnonymousAliases
                            ? 'Anonymous aliases locked.'
                            : 'Members can now edit their anonymous aliases.',
                          'success'
                        );
                      } catch (err: unknown) {
                        showToast(
                          err instanceof Error ? err.message : 'Unable to update setting.',
                          'error'
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                      display.lockAnonymousAliases
                        ? 'bg-[var(--cf-accent)]'
                        : 'bg-[var(--cf-border)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        display.lockAnonymousAliases ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        {display.isChannel && (
          <div className="pb-1">
            <div className="flex items-center gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-muted)]">
              <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#D97706] dark:text-[#FBBF24]" />
              <span>Channel · Only admins can publish posts</span>
            </div>
          </div>
        )}

            <div className="space-y-1.5">
              {conversation.members.map((member) => {
                const isSelf = member.user_id === currentUserId;

                // Full anonymity: even admins only see masked aliases & badges
                if (display.isAnonymous) {
                  const anon = getAnonymousMemberDisplay(member);
                  return (
                    <div
                      key={member.user_id}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--cf-canvas)]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          style={{ backgroundColor: anon.color }}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm select-none"
                        >
                          {anon.emoji}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                            {anon.alias} {isSelf ? '(You)' : ''}
                          </p>
                          <p className="truncate text-[11px] text-[var(--cf-muted)]">
                            {anon.hasChosenAlias ? 'Anonymous member' : 'Choosing alias...'}
                            {member.role === 'admin' ? ' · Admin' : ''}
                          </p>
                        </div>
                      </div>

                      {display.isAdmin && !isSelf && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleRole(member)}
                            title={
                              member.role === 'admin'
                                ? 'Remove admin role'
                                : 'Make group admin'
                            }
                            aria-label={
                              member.role === 'admin'
                                ? `Demote ${anon.alias}`
                                : `Promote ${anon.alias}`
                            }
                            className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
                          >
                            {member.role === 'admin' ? (
                              <ShieldOff className="h-3.5 w-3.5" />
                            ) : (
                              <Shield className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setMemberToRemove(member)}
                            title="Remove from group"
                            aria-label={`Remove ${anon.alias}`}
                            className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)]"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                const p = member.profile;
                if (!p) return null;
                return (
                  <div
                    key={member.user_id}
                    className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-[var(--cf-canvas)]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar
                        name={p.full_name}
                        src={p.avatar_url}
                        size="xs"
                        isOnline={onlineUserIds.has(p.id)}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                          {p.full_name} {isSelf ? '(You)' : ''}
                        </p>
                        <p className="truncate text-[11px] text-[var(--cf-muted)]">
                          @{p.username}
                          {member.role === 'admin' ? ' · Admin' : ''}
                        </p>
                      </div>
                    </div>

                    {display.isAdmin && !isSelf && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleRole(member)}
                          title={
                            member.role === 'admin'
                              ? 'Remove admin role'
                              : 'Make group admin'
                          }
                          aria-label={
                            member.role === 'admin'
                              ? `Demote ${p.full_name}`
                              : `Promote ${p.full_name}`
                          }
                          className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
                        >
                          {member.role === 'admin' ? (
                            <ShieldOff className="h-3.5 w-3.5" />
                          ) : (
                            <Shield className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setMemberToRemove(member)}
                          title="Remove from group"
                          aria-label={`Remove ${p.full_name}`}
                          className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)]"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-2 space-y-2">
              <button
                type="button"
                onClick={() => setConfirmLeaveGroup(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Leave Group</span>
              </button>

              {display.isAdmin && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteGroup(true)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--cf-danger)] hover:opacity-90"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Group</span>
                </button>
              )}
            </div>
          </section>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title="Remove participant"
        description={`Remove ${
          display.isAnonymous
            ? getAnonymousMemberDisplay(memberToRemove).alias
            : memberToRemove?.profile?.full_name || 'this member'
        } from ${display.title}?`}
        confirmLabel="Remove"
        destructive
        loading={busy}
        onConfirm={handleConfirmRemoveMember}
        onCancel={() => setMemberToRemove(null)}
      />

      {display.isAnonymous && (
        <AnonymousAliasModal
          open={aliasModalOpen}
          groupTitle={display.title}
          initialAlias={display.myMembership?.anonymous_alias}
          initialAvatar={display.myMembership?.anonymous_avatar}
          isFirstJoin={false}
          isLockedByAdmin={display.lockAnonymousAliases}
          onClose={() => setAliasModalOpen(false)}
          onSave={async ({ alias, avatar }) => {
            await conversationService.updateMyAnonymousIdentity({
              conversationId: conversation.id,
              alias,
              avatar,
            });
            await onRefreshConversations();
            showToast(`Anonymous identity updated to ${alias}.`, 'success');
          }}
        />
      )}

      <ConfirmDialog
        open={confirmLeaveGroup}
        title="Leave group"
        description={`Leave ${display.title}? You will no longer receive messages from this group unless re-invited by an admin.`}
        confirmLabel="Leave Group"
        destructive
        loading={busy}
        onConfirm={handleLeaveGroup}
        onCancel={() => setConfirmLeaveGroup(false)}
      />

      <ConfirmDialog
        open={confirmDeleteGroup}
        title="Delete group"
        description={`Permanently delete ${display.title} and all messages for every participant? This cannot be undone.`}
        confirmLabel="Delete Group"
        destructive
        loading={busy}
        onConfirm={handleDeleteGroup}
        onCancel={() => setConfirmDeleteGroup(false)}
      />

      {reportAccountTarget && (
        <ReportModal
          open
          targetType="account"
          targetId={reportAccountTarget.id}
          targetLabel={reportAccountTarget.label}
          onClose={() => setReportAccountTarget(null)}
        />
      )}
    </aside>
  );
};
