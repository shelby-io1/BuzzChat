import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Bell,
  BellOff,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Eraser,
  ExternalLink,
  EyeOff,
  FileText,
  Flag,
  FolderOpen,
  Heart,
  Link2,
  ListPlus,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Pencil,
  Phone,
  Pin,
  Search,
  Send,
  Shield,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { contactService } from '../../services/contactService';
import { conversationService } from '../../services/conversationService';
import { storageService } from '../../services/storageService';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { AnonymousAliasModal } from '../modals/AnonymousAliasModal';
import { ReportModal } from '../modals/ReportModal';
import {
  formatConversationDate,
  formatFileSize,
  formatLastSeen,
  isSafeUrl,
} from '../../utils/formatters';
import { getAnonymousMemberDisplay } from '../../utils/anonymousHelpers';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import { isAudioAttachment } from '../../utils/voiceHelpers';
import { useToast } from '../../contexts/ToastContext';
import type {
  Attachment,
  Contact,
  Conversation,
  ConversationMember,
  Message,
  Profile,
} from '../../types/chat';

export type InfoDrawerTab = 'overview' | 'members' | 'media' | 'settings';

interface InfoDrawerProps {
  open: boolean;
  initialTab?: InfoDrawerTab;
  conversation: Conversation | null;
  conversations?: Conversation[];
  messages?: Message[];
  inspectedProfile: Profile | null;
  attachments: Attachment[];
  contactsMap: Map<string, Contact>;
  currentUserId: string;
  onlineUserIds: Set<string>;
  isBlockedByMe?: boolean;
  inCall?: boolean;
  onClose: () => void;
  onRefreshConversations: () => Promise<void>;
  onOpenAttachment: (attachment: Attachment) => void;
  onStartDirectChat: (userId: string) => Promise<void>;
  onSelectConversation?: (conversationId: string) => void;
  onCreateGroupWithContact?: () => void;
  onStartCall?: (callType: 'audio' | 'video') => void;
  onTriggerInChatSearch?: () => void;
  onToggleMute?: () => void;
  onTogglePin?: () => void;
  onToggleFavorite?: () => void;
  onToggleLock?: () => void;
  onOpenAddToList?: () => void;
  onExportChat?: () => void;
  onRequestClearChat?: () => void;
  onToggleBlockUser?: () => void;
  onReportConversation?: () => void;
  onLeftOrDeletedConversation: () => void;
}

const URL_REGEX = /https?:\/\/[^\s<>"']+/gi;

export const InfoDrawer: React.FC<InfoDrawerProps> = ({
  open,
  initialTab = 'overview',
  conversation,
  conversations = [],
  messages = [],
  inspectedProfile,
  attachments,
  contactsMap,
  currentUserId,
  onlineUserIds,
  isBlockedByMe = false,
  inCall = false,
  onClose,
  onRefreshConversations,
  onOpenAttachment,
  onStartDirectChat,
  onSelectConversation,
  onCreateGroupWithContact,
  onStartCall,
  onTriggerInChatSearch,
  onToggleMute,
  onTogglePin,
  onToggleFavorite,
  onToggleLock,
  onOpenAddToList,
  onExportChat,
  onRequestClearChat,
  onToggleBlockUser,
  onReportConversation,
  onLeftOrDeletedConversation,
}) => {
  const { showToast } = useToast();
  const groupAvatarInputRef = useRef<HTMLInputElement>(null);

  const [groupTab, setGroupTab] = useState<'members' | 'media' | 'settings'>('members');
  const [directMediaViewOpen, setDirectMediaViewOpen] = useState(false);
  const [mediaSubTab, setMediaSubTab] = useState<'media' | 'docs' | 'links'>('media');
  const [showAllCommonGroups, setShowAllCommonGroups] = useState(false);
  const [memberFilterQuery, setMemberFilterQuery] = useState('');
  const [showAllMembers, setShowAllMembers] = useState(false);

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
    if (!open) return;
    if (conversation?.type === 'group') {
      if (initialTab === 'media' || initialTab === 'settings' || initialTab === 'members') {
        setGroupTab(initialTab);
      } else {
        setGroupTab('members');
      }
      setDirectMediaViewOpen(false);
    } else {
      setDirectMediaViewOpen(initialTab === 'media');
    }
  }, [open, initialTab, conversation?.id, conversation?.type]);

  useEffect(() => {
    if (conversation) {
      setGroupTitle(conversation.title ?? '');
      setGroupDesc(conversation.description ?? '');
      setEditingGroup(false);
      setAddingMemberOpen(false);
      setMemberFilterQuery('');
      setShowAllCommonGroups(false);
      setShowAllMembers(false);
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

  const sharedLinks = useMemo(() => {
    const found: Array<{ id: string; url: string; createdAt: string; snippet: string }> = [];
    const seen = new Set<string>();
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      if (!msg.content || msg.deleted_at) continue;
      const matches = msg.content.match(URL_REGEX);
      if (!matches) continue;
      for (const raw of matches) {
        const cleaned = raw.replace(/[.,!?;:)\]]+$/, '');
        if (!isSafeUrl(cleaned) || seen.has(cleaned)) continue;
        seen.add(cleaned);
        found.push({
          id: `${msg.id}-${cleaned}`,
          url: cleaned,
          createdAt: msg.created_at,
          snippet: msg.content.slice(0, 90),
        });
      }
    }
    return found;
  }, [messages]);

  const totalStorageBytes = useMemo(
    () => attachments.reduce((sum, a) => sum + (a.file_size || 0), 0),
    [attachments]
  );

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
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="rounded-lg p-1 text-[var(--cf-ink)] hover:bg-[var(--cf-canvas)] lg:hidden"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="font-serif-editorial text-base font-semibold text-[var(--cf-ink)]">
              Profile Details
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="hidden lg:flex rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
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
  const totalMediaCount = images.length + documents.length + sharedLinks.length;

  const isMuted = display.myMembership?.is_muted ?? false;
  const isPinned = display.myMembership?.is_pinned ?? false;
  const isFavorite = display.myMembership?.is_favorite ?? false;
  const isLocked = display.myMembership?.is_locked ?? false;

  const canCall =
    Boolean(onStartCall) &&
    !display.isPendingRequest &&
    !isBlockedByMe &&
    !display.isAnonymous &&
    !display.isChannel &&
    ((display.isGroup &&
      conversation.members.some((m) => m.user_id !== currentUserId)) ||
      (!display.isGroup && Boolean(display.otherProfile)));

  // Groups shared between current user and the direct chat contact
  const commonGroups = !display.isGroup && display.otherProfile
    ? conversations.filter(
        (c) =>
          c.type === 'group' &&
          c.group_kind !== 'anonymous' &&
          c.members.some((m) => m.user_id === display.otherProfile!.id)
      )
    : [];

  const filteredGroupMembers = display.isGroup
    ? conversation.members.filter((m) => {
        const q = memberFilterQuery.trim().toLowerCase();
        if (!q) return true;
        if (display.isAnonymous) {
          return getAnonymousMemberDisplay(m).alias.toLowerCase().includes(q);
        }
        return (
          (m.profile?.full_name ?? '').toLowerCase().includes(q) ||
          (m.profile?.username ?? '').toLowerCase().includes(q)
        );
      })
    : [];

  const visibleMembers =
    showAllMembers || memberFilterQuery.trim()
      ? filteredGroupMembers
      : filteredGroupMembers.slice(0, 8);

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

  const renderMediaSection = () => (
    <div className="p-4 space-y-4">
      <div className="flex items-center gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-1">
        {(
          [
            { id: 'media', label: `Media (${images.length})` },
            { id: 'docs', label: `Docs (${documents.length})` },
            { id: 'links', label: `Links (${sharedLinks.length})` },
          ] as const
        ).map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setMediaSubTab(tabItem.id)}
            className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors ${
              mediaSubTab === tabItem.id
                ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
            }`}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5">
        <div className="flex items-center gap-2.5">
          <FolderOpen className="h-4 w-4 text-[var(--cf-accent)]" />
          <div>
            <p className="text-xs font-medium text-[var(--cf-ink)]">Shared storage</p>
            <p className="tabular-nums text-[11px] text-[var(--cf-muted)]">
              {totalStorageBytes > 0 ? formatFileSize(totalStorageBytes) : '0 B'} across{' '}
              {attachments.length} {attachments.length === 1 ? 'file' : 'files'}
            </p>
          </div>
        </div>
      </div>

      {mediaSubTab === 'media' &&
        (images.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--cf-muted)]">
            No photos or media shared yet.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-1.5">
            {images.map((img) =>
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
        ))}

      {mediaSubTab === 'docs' &&
        (documents.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--cf-muted)]">
            No documents shared yet.
          </p>
        ) : (
          <div className="space-y-2">
            {documents.map((doc) => (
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
                    void storageService.downloadAttachment(doc.storage_path, doc.file_name)
                  }
                  aria-label={`Download ${doc.file_name}`}
                  className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        ))}

      {mediaSubTab === 'links' &&
        (sharedLinks.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--cf-muted)]">
            No links shared in recent messages.
          </p>
        ) : (
          <div className="space-y-2">
            {sharedLinks.map((lnk) => (
              <a
                key={lnk.id}
                href={lnk.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 hover:bg-[var(--cf-surface-hover)] transition-colors"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Link2 className="h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                      {lnk.url.replace(/^https?:\/\//i, '')}
                    </p>
                    <p className="truncate text-[11px] text-[var(--cf-muted)]">
                      {formatConversationDate(lnk.createdAt)}
                    </p>
                  </div>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--cf-muted)]" />
              </a>
            ))}
          </div>
        ))}
    </div>
  );

  const renderToggleSwitch = (checked: boolean) => (
    <span
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
        checked ? 'bg-[var(--cf-accent)]' : 'bg-[var(--cf-border)]'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
      />
    </span>
  );

  const renderConversationControls = () => (
    <div className="divide-y divide-[var(--cf-border)]/70">
      {/* Notifications / Mute */}
      {onToggleMute && (
        <button
          type="button"
          onClick={onToggleMute}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            {isMuted ? (
              <BellOff className="h-4.5 w-4.5 shrink-0 text-[var(--cf-muted)]" />
            ) : (
              <Bell className="h-4.5 w-4.5 shrink-0 text-[var(--cf-muted)]" />
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--cf-ink)]">Notifications</p>
              <p className="text-[11px] text-[var(--cf-muted)]">
                {isMuted ? 'Muted' : 'All'}
              </p>
            </div>
          </div>
          {renderToggleSwitch(!isMuted)}
        </button>
      )}

      {/* Pin Chat */}
      {onTogglePin && (
        <button
          type="button"
          onClick={onTogglePin}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Pin className="h-4.5 w-4.5 shrink-0 text-[var(--cf-muted)]" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--cf-ink)]">Pin chat</p>
              <p className="text-[11px] text-[var(--cf-muted)]">
                Keep at top of Chats list
              </p>
            </div>
          </div>
          {renderToggleSwitch(isPinned)}
        </button>
      )}

      {/* Chat Lock */}
      {onToggleLock && (
        <button
          type="button"
          onClick={onToggleLock}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Lock className="h-4.5 w-4.5 shrink-0 text-[var(--cf-muted)]" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--cf-ink)]">Chat lock</p>
              <p className="text-[11px] text-[var(--cf-muted)]">
                Lock and hide this chat behind your PIN.
              </p>
            </div>
          </div>
          {renderToggleSwitch(isLocked)}
        </button>
      )}

      {/* Add to Favourites */}
      {onToggleFavorite && (
        <button
          type="button"
          onClick={onToggleFavorite}
          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
        >
          <Heart
            className={`h-4.5 w-4.5 shrink-0 ${
              isFavorite ? 'fill-[var(--cf-accent)] text-[var(--cf-accent)]' : 'text-[var(--cf-muted)]'
            }`}
          />
          <span className="text-xs font-medium text-[var(--cf-ink)]">
            {isFavorite ? 'Remove from Favourites' : 'Add to Favourites'}
          </span>
        </button>
      )}

      {/* Add to List */}
      {onOpenAddToList && (
        <button
          type="button"
          onClick={onOpenAddToList}
          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
        >
          <ListPlus className="h-4.5 w-4.5 shrink-0 text-[var(--cf-muted)]" />
          <span className="text-xs font-medium text-[var(--cf-ink)]">Add to list</span>
        </button>
      )}

      {/* Export Chat */}
      {onExportChat && (
        <button
          type="button"
          onClick={onExportChat}
          className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
        >
          <Download className="h-4.5 w-4.5 shrink-0 text-[var(--cf-muted)]" />
          <span className="text-xs font-medium text-[var(--cf-ink)]">Export chat</span>
        </button>
      )}
    </div>
  );

  // Sub-view for Direct Chat "Media, links and docs"
  if (!display.isGroup && directMediaViewOpen) {
    return (
      <aside
        aria-label="Shared media, links and documents"
        className="flex h-full w-full lg:w-80 shrink-0 flex-col border-l border-[var(--cf-border)] bg-[var(--cf-surface)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDirectMediaViewOpen(false)}
              aria-label="Back to contact info"
              className="rounded-lg p-1 text-[var(--cf-ink)] hover:bg-[var(--cf-canvas)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <h2 className="truncate font-serif-editorial text-base font-semibold text-[var(--cf-ink)]">
              Media, links &amp; docs
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="hidden lg:flex rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">{renderMediaSection()}</div>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Conversation details"
      className="flex h-full w-full lg:w-80 shrink-0 flex-col border-l border-[var(--cf-border)] bg-[var(--cf-surface)]"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to conversation"
            className="rounded-lg p-1 text-[var(--cf-ink)] hover:bg-[var(--cf-canvas)] lg:hidden"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h2 className="truncate font-serif-editorial text-base font-semibold text-[var(--cf-ink)]">
            {display.isAnonymous
              ? 'Anonymous Group'
              : display.isChannel
                ? 'Channel Info'
                : display.isGroup
                  ? 'Group Info'
                  : 'Contact Info'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details panel"
          className="hidden lg:flex rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Hero Identity & Quick Actions */}
        <section className="border-b border-[var(--cf-border)] p-5">
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              {display.isAnonymous && !display.avatarUrl ? (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#8B5CF6]/18 text-[#8B5CF6]">
                  <EyeOff className="h-8 w-8" />
                </div>
              ) : display.isChannel && !display.avatarUrl ? (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#F59E0B]/18 text-[#D97706] dark:text-[#FBBF24]">
                  <Megaphone className="h-8 w-8" />
                </div>
              ) : (
                <Avatar
                  name={display.title}
                  src={display.avatarUrl}
                  size="xl"
                  isGroup={display.isGroup}
                  isOnline={
                    !display.isGroup &&
                    !display.isPendingRequest &&
                    !isBlockedByMe &&
                    Boolean(display.otherProfile && onlineUserIds.has(display.otherProfile.id))
                  }
                />
              )}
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
              <form
                onSubmit={handleSaveGroupMeta}
                className="mt-4 w-full space-y-2.5 text-left"
              >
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
                  placeholder="Add group description..."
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
                <div className="mt-3 flex items-center justify-center gap-1.5">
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
                  {display.isGroup
                    ? `${display.isChannel ? 'Channel' : display.isAnonymous ? 'Anonymous group' : 'Group'} · ${conversation.members.length} ${conversation.members.length === 1 ? 'member' : 'members'}`
                    : display.subtitle}
                </p>

                {display.isGroup &&
                  (conversation.description ? (
                    <p className="mt-2 text-xs leading-relaxed text-[var(--cf-muted)]">
                      {conversation.description}
                    </p>
                  ) : display.isAdmin ? (
                    <button
                      type="button"
                      onClick={() => setEditingGroup(true)}
                      className="mt-2 text-xs font-medium text-[var(--cf-accent)] hover:underline"
                    >
                      Add group description
                    </button>
                  ) : null)}

                {/* Quick Action Circles (Voice, Video, Search — WhatsApp style) */}
                <div className="mt-4 flex items-center justify-center gap-4">
                  {canCall && onStartCall && (
                    <button
                      type="button"
                      disabled={inCall}
                      onClick={() => onStartCall('audio')}
                      className="flex flex-col items-center gap-1.5 text-[11px] font-medium text-[var(--cf-ink)] disabled:opacity-40"
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)] transition-colors">
                        <Phone className="h-4.5 w-4.5" />
                      </span>
                      <span>{display.isGroup ? 'Group call' : 'Voice'}</span>
                    </button>
                  )}

                  {canCall && onStartCall && (
                    <button
                      type="button"
                      disabled={inCall}
                      onClick={() => onStartCall('video')}
                      className="flex flex-col items-center gap-1.5 text-[11px] font-medium text-[var(--cf-ink)] disabled:opacity-40"
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)] transition-colors">
                        <Video className="h-4.5 w-4.5" />
                      </span>
                      <span>Video</span>
                    </button>
                  )}

                  {onTriggerInChatSearch && (
                    <button
                      type="button"
                      onClick={onTriggerInChatSearch}
                      className="flex flex-col items-center gap-1.5 text-[11px] font-medium text-[var(--cf-ink)]"
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)] transition-colors">
                        <Search className="h-4.5 w-4.5" />
                      </span>
                      <span>Search</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        {/* ===================== GROUP INFO (3-TAB WHATSAPP LAYOUT) ===================== */}
        {display.isGroup ? (
          <>
            <div className="sticky top-0 z-10 flex border-b border-[var(--cf-border)] bg-[var(--cf-surface)]">
              {(
                [
                  { id: 'members', label: 'Members' },
                  { id: 'media', label: 'Media' },
                  { id: 'settings', label: 'Settings' },
                ] as const
              ).map((tabItem) => {
                const active = groupTab === tabItem.id;
                return (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setGroupTab(tabItem.id)}
                    className={`relative flex-1 py-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'text-[var(--cf-ink)]'
                        : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                    }`}
                  >
                    <span>{tabItem.label}</span>
                    {active && (
                      <span className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-[var(--cf-accent)]" />
                    )}
                  </button>
                );
              })}
            </div>

            {groupTab === 'members' && (
              <div className="p-4 space-y-3">
                {/* Member count + search */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--cf-muted)]">
                    {conversation.members.length}{' '}
                    {conversation.members.length === 1 ? 'member' : 'members'}
                  </span>
                  {conversation.members.length > 5 && (
                    <div className="relative w-36">
                      <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--cf-muted)]" />
                      <input
                        type="search"
                        value={memberFilterQuery}
                        onChange={(e) => setMemberFilterQuery(e.target.value)}
                        placeholder="Find member..."
                        className="w-full rounded-md border border-[var(--cf-border)] bg-[var(--cf-canvas)] py-1 pl-6 pr-2 text-[11px] text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {/* Add Members Row (Admins) */}
                {display.isAdmin && (
                  <button
                    type="button"
                    onClick={() => setAddingMemberOpen((prev) => !prev)}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]">
                      <UserPlus className="h-4 w-4" />
                    </span>
                    <span className="text-xs font-semibold text-[var(--cf-ink)]">
                      {addingMemberOpen ? 'Done adding members' : 'Add members'}
                    </span>
                  </button>
                )}

                {addingMemberOpen && display.isAdmin && (
                  <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5 space-y-2">
                    <input
                      type="search"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Search contacts or enter @username..."
                      className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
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
                            <span className="font-semibold text-[var(--cf-accent)]">Add</span>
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
                    <div className="space-y-2.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                          <EyeOff className="h-3.5 w-3.5 text-[#8B5CF6]" />
                          <span>My Anonymous Identity</span>
                        </h4>
                        {display.lockAnonymousAliases ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cf-surface)] border border-[var(--cf-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-muted)]">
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

                      <div className="flex items-center gap-2.5">
                        <span
                          style={{ backgroundColor: myAnon.color }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base select-none"
                        >
                          {myAnon.emoji}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                            {myAnon.alias}
                          </p>
                          <p className="text-[11px] text-[var(--cf-muted)]">
                            Visible only inside this group
                          </p>
                        </div>
                      </div>

                      {display.isAdmin && (
                        <div className="flex items-center justify-between gap-3 border-t border-[var(--cf-border)] pt-2.5">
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
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to update setting.',
                                  'error'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                          >
                            {renderToggleSwitch(display.lockAnonymousAliases)}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {display.isChannel && (
                  <div className="flex items-center gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-muted)]">
                    <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#D97706] dark:text-[#FBBF24]" />
                    <span>Channel · Only admins can publish posts</span>
                  </div>
                )}

                {/* Member Rows */}
                <div className="space-y-1">
                  {visibleMembers.map((member) => {
                    const isSelf = member.user_id === currentUserId;

                    if (display.isAnonymous) {
                      const anon = getAnonymousMemberDisplay(member);
                      return (
                        <div
                          key={member.user_id}
                          className="flex items-center justify-between gap-2 rounded-xl px-2 py-2 hover:bg-[var(--cf-canvas)]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              style={{ backgroundColor: anon.color }}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm select-none"
                            >
                              {anon.emoji}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                                  {anon.alias} {isSelf ? '(You)' : ''}
                                </p>
                                {member.role === 'admin' && (
                                  <span className="shrink-0 rounded-md bg-[var(--cf-accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--cf-accent)]">
                                    Group Admin
                                  </span>
                                )}
                              </div>
                              <p className="truncate text-[11px] text-[var(--cf-muted)]">
                                {anon.hasChosenAlias ? 'Anonymous member' : 'Choosing alias...'}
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
                        className="flex items-center justify-between gap-2 rounded-xl px-2 py-2 hover:bg-[var(--cf-canvas)]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar
                            name={p.full_name}
                            src={p.avatar_url}
                            size="sm"
                            isOnline={onlineUserIds.has(p.id)}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                                {isSelf ? 'You' : p.full_name}
                              </p>
                              {member.role === 'admin' && (
                                <span className="shrink-0 rounded-md bg-[var(--cf-accent)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--cf-accent)]">
                                  Group Admin
                                </span>
                              )}
                            </div>
                            <p className="truncate text-[11px] text-[var(--cf-muted)]">
                              @{p.username}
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

                {!showAllMembers &&
                  !memberFilterQuery.trim() &&
                  filteredGroupMembers.length > 8 && (
                    <button
                      type="button"
                      onClick={() => setShowAllMembers(true)}
                      className="w-full rounded-lg py-1.5 text-left px-2 text-xs font-semibold text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)]"
                    >
                      See all ({filteredGroupMembers.length - 8} more)
                    </button>
                  )}
              </div>
            )}

            {groupTab === 'media' && renderMediaSection()}

            {groupTab === 'settings' && (
              <div className="divide-y divide-[var(--cf-border)]">
                {renderConversationControls()}

                <div className="divide-y divide-[var(--cf-border)]/70">
                  {onRequestClearChat && (
                    <button
                      type="button"
                      onClick={onRequestClearChat}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors"
                    >
                      <Eraser className="h-4.5 w-4.5 shrink-0" />
                      <span>Clear chat</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmLeaveGroup(true)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors"
                  >
                    <LogOut className="h-4.5 w-4.5 shrink-0" />
                    <span>Leave group</span>
                  </button>

                  {display.isAdmin && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteGroup(true)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors"
                    >
                      <Trash2 className="h-4.5 w-4.5 shrink-0" />
                      <span>Delete group</span>
                    </button>
                  )}

                  {onReportConversation && (
                    <button
                      type="button"
                      onClick={onReportConversation}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors"
                    >
                      <Flag className="h-4.5 w-4.5 shrink-0" />
                      <span>Report group</span>
                    </button>
                  )}
                </div>

                <div className="px-4 py-3 text-[11px] text-[var(--cf-muted)]">
                  Created{' '}
                  {new Date(conversation.created_at).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          /* ===================== DIRECT CHAT INFO (WHATSAPP LAYOUT) ===================== */
          <div className="divide-y divide-[var(--cf-border)]">
            {/* Bio / About */}
            <section className="px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                About
              </p>
              {display.isPendingRequest && display.otherProfile?.is_private_account ? (
                <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-[11px] text-[var(--cf-muted)]">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
                  <span>Private account — Bio unlocks after request is accepted.</span>
                </div>
              ) : (
                <p className="mt-1 text-xs leading-relaxed text-[var(--cf-ink)]">
                  {display.otherProfile?.bio || 'No status bio set.'}
                </p>
              )}
            </section>

            {/* Media, links and docs preview strip */}
            <section className="px-4 py-3.5 space-y-2.5">
              <button
                type="button"
                onClick={() => setDirectMediaViewOpen(true)}
                className="flex w-full items-center justify-between text-xs font-semibold text-[var(--cf-ink)] hover:text-[var(--cf-accent)] transition-colors"
              >
                <span>Media, links and docs</span>
                <span className="inline-flex items-center gap-1 tabular-nums text-[var(--cf-muted)]">
                  <span>{totalMediaCount}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </button>

              {images.length > 0 ? (
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {images.slice(0, 8).map((img) =>
                    isSafeUrl(img.signed_url) ? (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => onOpenAttachment(img)}
                        className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] hover:opacity-90"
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
              ) : (
                <p className="text-[11px] text-[var(--cf-muted)]">
                  No media, links, or documents shared yet.
                </p>
              )}

              {attachments.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDirectMediaViewOpen(true)}
                  className="flex w-full items-center gap-3 rounded-lg pt-1 text-left hover:opacity-85"
                >
                  <FolderOpen className="h-4 w-4 shrink-0 text-[var(--cf-muted)]" />
                  <div>
                    <p className="text-xs font-medium text-[var(--cf-ink)]">Shared storage</p>
                    <p className="tabular-nums text-[11px] text-[var(--cf-muted)]">
                      {formatFileSize(totalStorageBytes)}
                    </p>
                  </div>
                </button>
              )}
            </section>

            {/* Conversation Controls (Notifications, Pin, Chat lock, Favourites, Lists, Export) */}
            {renderConversationControls()}

            {/* Groups in common */}
            {display.otherProfile && (
              <section className="px-4 py-3.5 space-y-2">
                <p className="text-[11px] font-semibold text-[var(--cf-muted)]">
                  {commonGroups.length}{' '}
                  {commonGroups.length === 1 ? 'Group in common' : 'Groups in common'}
                </p>

                {onCreateGroupWithContact && (
                  <button
                    type="button"
                    onClick={onCreateGroupWithContact}
                    className="flex w-full items-center gap-3 rounded-xl px-1 py-1.5 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]">
                      <Users className="h-4 w-4" />
                    </span>
                    <span className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                      Create group with {display.title.split(' ')[0]}
                    </span>
                  </button>
                )}

                {(showAllCommonGroups ? commonGroups : commonGroups.slice(0, 3)).map(
                  (grp) => (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectConversation?.(grp.id);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-1 py-1.5 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
                    >
                      <Avatar
                        name={grp.title || 'Group'}
                        src={grp.avatar_url}
                        size="sm"
                        isGroup
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                          {grp.title || 'Untitled group'}
                        </p>
                        <p className="truncate text-[11px] text-[var(--cf-muted)]">
                          {grp.members.length}{' '}
                          {grp.members.length === 1 ? 'member' : 'members'}
                        </p>
                      </div>
                    </button>
                  )
                )}

                {!showAllCommonGroups && commonGroups.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllCommonGroups(true)}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-[var(--cf-muted)] hover:bg-[var(--cf-surface-hover)] hover:text-[var(--cf-ink)]"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                    <span>{commonGroups.length - 3} more</span>
                  </button>
                )}
              </section>
            )}

            {/* Danger Zone (Clear, Block, Report) */}
            <div className="divide-y divide-[var(--cf-border)]/70">
              {onRequestClearChat && (
                <button
                  type="button"
                  onClick={onRequestClearChat}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors"
                >
                  <Eraser className="h-4.5 w-4.5 shrink-0" />
                  <span>Clear chat</span>
                </button>
              )}

              {display.otherProfile && onToggleBlockUser && (
                <button
                  type="button"
                  onClick={onToggleBlockUser}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors"
                >
                  <Ban className="h-4.5 w-4.5 shrink-0" />
                  <span>
                    {isBlockedByMe ? `Unblock ${display.title}` : `Block ${display.title}`}
                  </span>
                </button>
              )}

              {display.otherProfile && (
                <button
                  type="button"
                  onClick={() => {
                    if (onReportConversation) {
                      onReportConversation();
                    } else {
                      setReportAccountTarget({
                        id: display.otherProfile!.id,
                        label: `${display.otherProfile!.full_name} (@${display.otherProfile!.username})`,
                      });
                    }
                  }}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors"
                >
                  <Flag className="h-4.5 w-4.5 shrink-0" />
                  <span>Report {display.title}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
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
