import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Camera,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  Hash,
  Heart,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Repeat2,
  Search,
  Send,
  Star,
  Trash2,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { buzzService } from '../../services/buzzService';
import { statusService, type RecordStatusViewResult } from '../../services/statusService';
import { Avatar } from '../ui/Avatar';
import { StatusViewerModal } from '../modals/StatusViewerModal';
import { useToast } from '../../contexts/ToastContext';
import { parseAnonymousAvatar } from '../../utils/anonymousHelpers';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import type {
  BuzzPost,
  BuzzVisibility,
  ChatList,
  Contact,
  Conversation,
  Profile,
  UserStatus,
} from '../../types/chat';

interface BuzzPaneProps {
  currentUserId: string;
  currentProfile: Profile | null;
  isPrivateAccount: boolean;
  conversations: Conversation[];
  chatLists: ChatList[];
  contactsMap: Map<string, Contact>;
  onReplyToStatus: (
    authorId: string,
    status: UserStatus,
    replyText: string
  ) => Promise<void>;
  onShareBuzzToConversation: (
    conversationId: string,
    post: BuzzPost
  ) => Promise<void>;
  onOpenUserSearch: (username: string) => void;
  onStartDirectChat: (targetUserId: string) => Promise<void>;
  notificationsUnread?: number;
  onOpenNotifications?: () => void;
}

const STATUS_BG_COLORS = [
  '#303D32',
  '#4A5D46',
  '#3D4B59',
  '#5C433B',
  '#4A3F57',
  '#232A24',
];

const MAX_BUZZ_LENGTH = 280;

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return 'now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function renderBuzzRichText(
  text: string,
  onClickHashtag: (tag: string) => void,
  onClickMention: (username: string) => void
): React.ReactNode[] {
  const tokenRegex =
    /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+|#[a-zA-Z0-9_]{1,40}|@[a-zA-Z0-9_]{2,32})/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (/^(https?:\/\/|www\.)/i.test(part)) {
      const cleaned = part.replace(/[.,!?;:)\]]+$/, '');
      const trailing = part.slice(cleaned.length);
      const href = /^https?:\/\//i.test(cleaned)
        ? cleaned
        : `https://${cleaned}`;
      return (
        <React.Fragment key={idx}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[#0EA5E9] underline decoration-[#0EA5E9]/50 underline-offset-2 hover:text-[#38BDF8]"
          >
            {cleaned}
          </a>
          {trailing}
        </React.Fragment>
      );
    }

    if (part.startsWith('#') && part.length > 1) {
      const tag = part.slice(1).toLowerCase();
      return (
        <button
          key={idx}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClickHashtag(tag);
          }}
          className="font-medium text-[var(--cf-accent)] hover:underline"
        >
          {part}
        </button>
      );
    }

    if (part.startsWith('@') && part.length > 2) {
      const uname = part.slice(1).toLowerCase();
      return (
        <button
          key={idx}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClickMention(uname);
          }}
          className="font-medium text-[var(--cf-accent)] hover:underline"
        >
          {part}
        </button>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const BuzzPane: React.FC<BuzzPaneProps> = ({
  currentUserId,
  currentProfile,
  isPrivateAccount,
  conversations,
  chatLists,
  contactsMap,
  onReplyToStatus,
  onShareBuzzToConversation,
  onOpenUserSearch,
  onStartDirectChat,
  notificationsUnread = 0,
  onOpenNotifications,
}) => {
  const { showToast } = useToast();
  const { settings, updateUserSettings } = useAuth();
  const navigate = useNavigate();
  const statusImageInputRef = useRef<HTMLInputElement>(null);

  const anonymousViewingEnabled = Boolean(settings?.anonymous_status_viewing);
  const [togglingAnonView, setTogglingAnonView] = useState(false);

  const secretIdentity = useMemo(() => {
    const name = settings?.anonymous_status_name?.trim() || 'Silent Fox';
    const parsed = parseAnonymousAvatar(settings?.anonymous_status_avatar, name);
    return { name, emoji: parsed.emoji, color: parsed.color };
  }, [settings?.anonymous_status_name, settings?.anonymous_status_avatar]);

  // --- 24h Status State ---
  const [statuses, setStatuses] = useState<UserStatus[]>([]);
  const [statusMissingTable, setStatusMissingTable] = useState(false);
  const [statusComposerMode, setStatusComposerMode] = useState<
    'text' | 'image' | null
  >(null);
  const [statusTextDraft, setStatusTextDraft] = useState('');
  const [statusBgColor, setStatusBgColor] = useState(STATUS_BG_COLORS[0]);
  const [statusImageFile, setStatusImageFile] = useState<File | null>(null);
  const [statusImagePreview, setStatusImagePreview] = useState<string | null>(
    null
  );
  const [postingStatus, setPostingStatus] = useState(false);
  const [viewerUserId, setViewerUserId] = useState<string | null>(null);
  const [statusAddOpen, setStatusAddOpen] = useState(false);

  useEffect(() => {
    if (!statusAddOpen) return;
    const handleClose = () => setStatusAddOpen(false);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStatusAddOpen(false);
    };
    window.addEventListener('click', handleClose);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', handleClose);
      window.removeEventListener('keydown', handleKey);
    };
  }, [statusAddOpen]);

  // --- X-Style Buzz Feed State ---
  const [posts, setPosts] = useState<BuzzPost[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [buzzMissingTable, setBuzzMissingTable] = useState(false);
  const [feedFilter, setFeedFilter] = useState<'for_you' | 'connections' | 'mine'>(
    'for_you'
  );
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [postVisibility, setPostVisibility] = useState<BuzzVisibility>(
    isPrivateAccount ? 'connections' : 'public'
  );
  const [audienceMenuOpen, setAudienceMenuOpen] = useState(false);
  const [controlledModalOpen, setControlledModalOpen] = useState(false);
  const [selectedAudienceUserIds, setSelectedAudienceUserIds] = useState<string[]>([]);
  const [selectedAudienceLabel, setSelectedAudienceLabel] = useState<string>('');
  const [audienceSearch, setAudienceSearch] = useState('');
  const [postingBuzz, setPostingBuzz] = useState(false);

  useEffect(() => {
    setPostVisibility(isPrivateAccount ? 'connections' : 'public');
  }, [isPrivateAccount]);

  useEffect(() => {
    if (!audienceMenuOpen) return;
    const handleClose = () => setAudienceMenuOpen(false);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAudienceMenuOpen(false);
    };
    window.addEventListener('click', handleClose);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('click', handleClose);
      window.removeEventListener('keydown', handleKey);
    };
  }, [audienceMenuOpen]);

  // Inline replies
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [repliesByPost, setRepliesByPost] = useState<Record<string, BuzzPost[]>>(
    {}
  );
  const [loadingRepliesId, setLoadingRepliesId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [postingReplyId, setPostingReplyId] = useState<string | null>(null);

  // Share Buzz to Chat modal
  const [buzzToShare, setBuzzToShare] = useState<BuzzPost | null>(null);
  const [sharingToConvId, setSharingToConvId] = useState<string | null>(null);

  const loadStatuses = useCallback(async () => {
    try {
      const res = await statusService.listActiveStatuses(currentUserId);
      setStatuses(res.statuses);
      setStatusMissingTable(res.missingTable);
    } catch (err) {
      console.error('Failed to load statuses:', err);
    }
  }, [currentUserId]);

  const handleToggleAnonymousViewing = async () => {
    if (togglingAnonView) return;
    const next = !anonymousViewingEnabled;
    setTogglingAnonView(true);
    try {
      await updateUserSettings({ anonymous_status_viewing: next });
      void loadStatuses();
      showToast(
        next
          ? `Anonymous status viewing ON (as ${secretIdentity.name}).`
          : 'Anonymous status viewing OFF (normal profile mode).',
        'info'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update anonymous viewing.',
        'error'
      );
    } finally {
      setTogglingAnonView(false);
    }
  };

  const loadFeed = useCallback(
    async (silent = false) => {
      if (!currentUserId) return;
      if (silent) setRefreshing(true);
      else setLoadingFeed(true);
      try {
        const res = await buzzService.listFeed(currentUserId, 50);
        setPosts(res.posts);
        setBuzzMissingTable(res.missingTable);
      } catch (err: unknown) {
        showToast(
          err instanceof Error ? err.message : 'Unable to load Buzz feed.',
          'error'
        );
      } finally {
        setLoadingFeed(false);
        setRefreshing(false);
      }
    },
    [currentUserId, showToast]
  );

  useEffect(() => {
    void loadStatuses();
    void loadFeed(false);
  }, [loadStatuses, loadFeed]);

  // Realtime listener for 24h statuses & status views
  useEffect(() => {
    const client = supabase;
    if (!client || !currentUserId) return;
    const channel = client
      .channel(`buzzchat_statuses_${currentUserId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_statuses' },
        () => {
          void loadStatuses();
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'status_views' },
        () => {
          void loadStatuses();
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [currentUserId, loadStatuses]);

  useEffect(() => {
    if (!statusImageFile) {
      setStatusImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(statusImageFile);
    setStatusImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [statusImageFile]);

  // Connected user IDs (accepted conversations)
  const connectedUserIds = useMemo(() => {
    const set = new Set<string>([currentUserId]);
    for (const c of conversations) {
      if (c.request_status !== 'accepted') continue;
      for (const m of c.members) {
        set.add(m.user_id);
      }
    }
    return set;
  }, [conversations, currentUserId]);

  // Connected people available for Controlled List audience selection
  const availablePeople = useMemo<Profile[]>(() => {
    const map = new Map<string, Profile>();
    for (const c of conversations) {
      if (c.request_status !== 'accepted') continue;
      for (const m of c.members) {
        if (m.user_id !== currentUserId && m.profile && !map.has(m.user_id)) {
          map.set(m.user_id, m.profile);
        }
      }
    }
    contactsMap.forEach((contact) => {
      if (
        contact.profile &&
        contact.profile.id !== currentUserId &&
        !map.has(contact.profile.id)
      ) {
        map.set(contact.profile.id, contact.profile);
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.full_name.localeCompare(b.full_name)
    );
  }, [conversations, contactsMap, currentUserId]);

  const favouriteCount = useMemo(() => {
    const ids = new Set<string>();
    for (const c of conversations) {
      if (c.request_status !== 'accepted') continue;
      const myMem = c.members.find((m) => m.user_id === currentUserId);
      if (!myMem?.is_favorite) continue;
      for (const m of c.members) {
        if (m.user_id !== currentUserId) ids.add(m.user_id);
      }
    }
    return ids.size;
  }, [conversations, currentUserId]);

  const filteredAudiencePeople = useMemo(() => {
    const q = audienceSearch.trim().toLowerCase();
    if (!q) return availablePeople;
    return availablePeople.filter(
      (p) =>
        p.full_name.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q)
    );
  }, [availablePeople, audienceSearch]);

  const resolveListMemberIds = useCallback(
    (list: ChatList): string[] => {
      const convSet = new Set(list.conversation_ids);
      const userIds = new Set<string>();
      for (const c of conversations) {
        if (!convSet.has(c.id)) continue;
        for (const m of c.members) {
          if (m.user_id !== currentUserId) userIds.add(m.user_id);
        }
      }
      return Array.from(userIds);
    },
    [conversations, currentUserId]
  );

  // Shareable accepted conversations
  const shareableConversations = useMemo(
    () =>
      conversations.filter((c) => {
        const myMem = c.members.find((m) => m.user_id === currentUserId);
        return c.request_status === 'accepted' && !myMem?.is_archived;
      }),
    [conversations, currentUserId]
  );

  // --- Status Grouping ---
  const myStatuses = useMemo(
    () => statuses.filter((s) => s.user_id === currentUserId),
    [statuses, currentUserId]
  );

  const groupedOthers = useMemo(() => {
    const byUser = new Map<
      string,
      { author: Profile; items: UserStatus[]; hasUnviewed: boolean }
    >();
    for (const s of statuses) {
      if (s.user_id === currentUserId || !s.author) continue;
      if (anonymousViewingEnabled && s.allow_anonymous_views === false) continue;
      const viewed = Boolean(s.views?.some((v) => v.viewer_id === currentUserId));
      const existing = byUser.get(s.user_id);
      if (existing) {
        existing.items.push(s);
        if (!viewed) existing.hasUnviewed = true;
      } else {
        byUser.set(s.user_id, {
          author: s.author,
          items: [s],
          hasUnviewed: !viewed,
        });
      }
    }
    const sorted = Array.from(byUser.values()).sort((a, b) => {
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      const aLatest = new Date(a.items[a.items.length - 1].created_at).getTime();
      const bLatest = new Date(b.items[b.items.length - 1].created_at).getTime();
      return bLatest - aLatest;
    });
    return sorted;
  }, [statuses, currentUserId, anonymousViewingEnabled]);

  const viewerGroup = useMemo(() => {
    if (!viewerUserId) return null;
    if (viewerUserId === currentUserId && currentProfile) {
      return { author: currentProfile, items: myStatuses };
    }
    const found = groupedOthers.find((g) => g.author.id === viewerUserId);
    return found ? { author: found.author, items: found.items } : null;
  }, [viewerUserId, currentUserId, currentProfile, myStatuses, groupedOthers]);

  // --- Filtered Buzz Feed ---
  const visiblePosts = useMemo(() => {
    return posts.filter((item) => {
      const displayPost = item.repost_of ?? item;
      if (feedFilter === 'connections') {
        if (
          !connectedUserIds.has(item.author_id) &&
          !connectedUserIds.has(displayPost.author_id)
        ) {
          return false;
        }
      } else if (feedFilter === 'mine') {
        if (item.author_id !== currentUserId) return false;
      }

      if (activeHashtag) {
        const regex = new RegExp(`#${activeHashtag}\\b`, 'i');
        if (!regex.test(displayPost.content)) return false;
      }

      return true;
    });
  }, [posts, feedFilter, connectedUserIds, currentUserId, activeHashtag]);

  // --- Status Actions ---
  const handlePickStatusPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusImageFile(file);
    setStatusTextDraft('');
    setStatusComposerMode('image');
  };

  const handlePostStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (postingStatus) return;
    setPostingStatus(true);
    try {
      if (statusComposerMode === 'image' && statusImageFile) {
        await statusService.createImageStatus({
          userId: currentUserId,
          file: statusImageFile,
          caption: statusTextDraft,
        });
      } else {
        await statusService.createTextStatus({
          userId: currentUserId,
          content: statusTextDraft,
          bgColor: statusBgColor,
        });
      }
      setStatusComposerMode(null);
      setStatusTextDraft('');
      setStatusImageFile(null);
      await loadStatuses();
      showToast('Status posted for 24 hours.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to post status.',
        'error'
      );
    } finally {
      setPostingStatus(false);
    }
  };

  const handleStatusViewed = useCallback(
    async (statusId: string): Promise<RecordStatusViewResult> => {
      const result = await statusService.markStatusViewed(statusId);

      if (result.outcome === 'recorded' || result.outcome === 'already_viewed') {
        setStatuses((prev) =>
          prev.map((s) => {
            if (s.id !== statusId) return s;
            const existing = s.views ?? [];
            if (existing.some((v) => v.viewer_id === currentUserId)) return s;
            return {
              ...s,
              views: [
                ...existing,
                {
                  status_id: statusId,
                  viewer_id: currentUserId,
                  viewed_at: new Date().toISOString(),
                  is_anonymous: Boolean(result.isAnonymous),
                },
              ],
            };
          })
        );
      }

      return result;
    },
    [currentUserId]
  );

  const handleDisableAnonymousViewing = useCallback(async () => {
    try {
      await updateUserSettings({ anonymous_status_viewing: false });
      void loadStatuses();
      showToast('Anonymous status viewing OFF (normal profile mode).', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update anonymous viewing.',
        'error'
      );
      throw err;
    }
  }, [updateUserSettings, loadStatuses, showToast]);

  const handleDeleteStatus = async (statusId: string) => {
    try {
      await statusService.deleteStatus(statusId);
      setStatuses((prev) => prev.filter((s) => s.id !== statusId));
      showToast('Status deleted.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not delete status.',
        'error'
      );
    }
  };

  // --- Buzz Actions ---
  const handleCreateBuzz = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || postingBuzz || trimmed.length > MAX_BUZZ_LENGTH) return;
    if (postVisibility === 'custom' && selectedAudienceUserIds.length === 0) {
      showToast('Select at least 1 person in your Controlled list.', 'error');
      setControlledModalOpen(true);
      return;
    }
    setPostingBuzz(true);
    try {
      const label =
        postVisibility === 'custom'
          ? selectedAudienceLabel ||
            `${selectedAudienceUserIds.length} ${
              selectedAudienceUserIds.length === 1 ? 'person' : 'people'
            }`
          : null;
      const created = await buzzService.createPost(currentUserId, trimmed, {
        visibility: postVisibility,
        allowedUserIds:
          postVisibility === 'custom' ? selectedAudienceUserIds : null,
        audienceLabel: label,
      });
      setPosts((prev) => [created, ...prev]);
      setDraft('');
      showToast('Buzz posted!', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to post Buzz.',
        'error'
      );
    } finally {
      setPostingBuzz(false);
    }
  };

  const handleToggleLike = async (targetPost: BuzzPost) => {
    const currentlyLiked = Boolean(
      targetPost.likes?.some((l) => l.user_id === currentUserId)
    );
    const optimisticPatch = (p: BuzzPost): BuzzPost => {
      if (p.id !== targetPost.id) return p;
      const likes = p.likes ?? [];
      return {
        ...p,
        likes: currentlyLiked
          ? likes.filter((l) => l.user_id !== currentUserId)
          : [
              ...likes,
              {
                post_id: p.id,
                user_id: currentUserId,
                created_at: new Date().toISOString(),
              },
            ],
      };
    };

    setPosts((prev) =>
      prev.map((item) =>
        item.repost_of
          ? { ...item, repost_of: optimisticPatch(item.repost_of) }
          : optimisticPatch(item)
      )
    );
    setRepliesByPost((prev) => {
      const next: Record<string, BuzzPost[]> = {};
      for (const [k, list] of Object.entries(prev)) {
        next[k] = list.map(optimisticPatch);
      }
      return next;
    });

    try {
      await buzzService.toggleLike(targetPost.id, currentUserId, currentlyLiked);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not update like.',
        'error'
      );
      void loadFeed(true);
    }
  };

  const handleToggleRepost = async (targetPost: BuzzPost) => {
    const existingRepostId = targetPost.my_repost_id ?? null;
    try {
      const nextRepostId = await buzzService.toggleRepost(
        targetPost.id,
        currentUserId,
        existingRepostId
      );
      showToast(nextRepostId ? 'Reposted to your Buzz feed.' : 'Repost removed.', 'info');
      await loadFeed(true);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not update repost.',
        'error'
      );
    }
  };

  const handleToggleReplies = async (postId: string) => {
    if (expandedPostId === postId) {
      setExpandedPostId(null);
      return;
    }
    setExpandedPostId(postId);
    setLoadingRepliesId(postId);
    try {
      const list = await buzzService.listReplies(postId);
      setRepliesByPost((prev) => ({ ...prev, [postId]: list }));
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to load replies.',
        'error'
      );
    } finally {
      setLoadingRepliesId(null);
    }
  };

  const handleSendReply = async (e: React.FormEvent, parentId: string) => {
    e.preventDefault();
    const text = (replyDrafts[parentId] ?? '').trim();
    if (!text || postingReplyId) return;
    setPostingReplyId(parentId);
    try {
      const created = await buzzService.createReply(
        currentUserId,
        parentId,
        text
      );
      setRepliesByPost((prev) => ({
        ...prev,
        [parentId]: [...(prev[parentId] ?? []), created],
      }));
      setReplyDrafts((prev) => ({ ...prev, [parentId]: '' }));
      setPosts((prev) =>
        prev.map((item) => {
          if (item.repost_of && item.repost_of.id === parentId) {
            return {
              ...item,
              repost_of: {
                ...item.repost_of,
                reply_count: (item.repost_of.reply_count ?? 0) + 1,
              },
            };
          }
          if (item.id === parentId) {
            return { ...item, reply_count: (item.reply_count ?? 0) + 1 };
          }
          return item;
        })
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to send reply.',
        'error'
      );
    } finally {
      setPostingReplyId(null);
    }
  };

  const handleDeletePost = async (postId: string, parentId?: string | null) => {
    try {
      await buzzService.deletePost(postId);
      if (parentId) {
        setRepliesByPost((prev) => ({
          ...prev,
          [parentId]: (prev[parentId] ?? []).filter((r) => r.id !== postId),
        }));
        setPosts((prev) =>
          prev.map((item) => {
            if (item.repost_of && item.repost_of.id === parentId) {
              return {
                ...item,
                repost_of: {
                  ...item.repost_of,
                  reply_count: Math.max(0, (item.repost_of.reply_count ?? 1) - 1),
                },
              };
            }
            if (item.id === parentId) {
              return {
                ...item,
                reply_count: Math.max(0, (item.reply_count ?? 1) - 1),
              };
            }
            return item;
          })
        );
      } else {
        setPosts((prev) =>
          prev.filter((p) => p.id !== postId && p.repost_of_id !== postId)
        );
      }
      showToast('Deleted.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete post.',
        'error'
      );
    }
  };

  const remaining = MAX_BUZZ_LENGTH - draft.length;
  const ringProgress = Math.min(1, draft.length / MAX_BUZZ_LENGTH);
  const ringCircumference = 2 * Math.PI * 9;

  const myBuzzStats = useMemo(() => {
    const seen = new Set<string>();
    let count = 0;
    let likes = 0;
    for (const item of posts) {
      const target = item.repost_of ?? item;
      if (target.author_id !== currentUserId || seen.has(target.id)) continue;
      seen.add(target.id);
      count += 1;
      likes += target.likes?.length ?? 0;
    }
    return { count, likes };
  }, [posts, currentUserId]);

  const trendingHashtags = useMemo(() => {
    const counts = new Map<string, number>();
    const seenPostIds = new Set<string>();
    for (const item of posts) {
      const target = item.repost_of ?? item;
      if (seenPostIds.has(target.id)) continue;
      seenPostIds.add(target.id);
      const matches = target.content.match(/#[a-zA-Z0-9_]{2,32}/g);
      if (!matches) continue;
      const uniqueInPost = new Set(matches.map((m) => m.slice(1).toLowerCase()));
      uniqueInPost.forEach((tag) => {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      });
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8);
  }, [posts]);

  return (
    <div className="flex h-full w-full flex-col bg-[var(--cf-surface)]">
      <div className="flex h-full w-full flex-col bg-[var(--cf-surface)]">
        {/* Sticky Top Header */}
        <header className="flex min-h-[65px] shrink-0 items-center justify-between border-b border-[var(--cf-border)] px-4 lg:px-6 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
              <Zap className="h-4 w-4" />
            </span>
            <div>
              <h1 className="font-serif-editorial text-xl font-semibold leading-tight text-[var(--cf-ink)]">
                Buzz
              </h1>
              <p className="text-[11px] text-[var(--cf-muted)]">
                24h status updates &amp; live thoughts
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {!statusMissingTable && (
              <input
                ref={statusImageInputRef}
                type="file"
                accept="image/*"
                onChange={handlePickStatusPhoto}
                className="hidden"
              />
            )}
            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                title="Notifications"
                aria-label="Open notifications"
                className="relative flex md:hidden h-9 w-9 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
              >
                <Bell className="h-4 w-4" />
                {notificationsUnread > 0 && (
                  <span className="tabular-nums absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--cf-accent)] px-1 text-[10px] font-semibold text-[var(--cf-accent-ink)]">
                    {notificationsUnread > 99 ? '99+' : notificationsUnread}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              disabled={refreshing}
              onClick={() => {
                void loadStatuses();
                void loadFeed(true);
              }}
              title="Refresh Buzz feed"
              aria-label="Refresh Buzz feed"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        {/* Body: Mobile stacked vertical scroll | Laptop full-width Status top + Left Add Post + Right Feed */}
        <div className="min-h-0 flex-1 flex flex-col overflow-y-auto lg:overflow-hidden">
          {/* 1. Full-Width Horizontal 24h Status Strip */}
          {!statusMissingTable && (
            <section
              aria-label="24-hour status updates"
              className="shrink-0 border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 lg:px-6 py-2"
            >
              {/* Global Anonymous Viewing Toggle Bar */}
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                    Status
                  </span>
                  {anonymousViewingEnabled && (
                    <button
                      type="button"
                      onClick={() => navigate('/app/settings')}
                      title="Customize secret identity in Settings → Privacy"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#8B5CF6]/35 bg-[#8B5CF6]/12 px-2 py-0.5 text-[11px] font-medium text-[#7C3AED] dark:text-[#DDD6FE] hover:bg-[#8B5CF6]/20 transition-colors"
                    >
                      <span
                        style={{ backgroundColor: secretIdentity.color }}
                        className="flex h-4 w-4 items-center justify-center rounded-full text-[10px]"
                      >
                        {secretIdentity.emoji}
                      </span>
                      <span className="max-w-32 truncate">{secretIdentity.name}</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={anonymousViewingEnabled}
                  disabled={togglingAnonView}
                  onClick={() => void handleToggleAnonymousViewing()}
                  title={
                    anonymousViewingEnabled
                      ? `Anonymous viewing ON (viewing as ${secretIdentity.name})`
                      : 'Anonymous viewing OFF (viewing with your normal profile)'
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60 ${
                    anonymousViewingEnabled
                      ? 'border-[#8B5CF6] bg-[#8B5CF6] text-white'
                      : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                  }`}
                >
                  {anonymousViewingEnabled ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                  <span>
                    Anonymous View: {anonymousViewingEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>
              </div>

              <div
                onWheel={(e) => {
                  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                    e.currentTarget.scrollLeft += e.deltaY;
                  }
                }}
                className="no-scrollbar flex items-start gap-3.5 overflow-x-auto px-1 py-1.5"
              >
                {/* My Status Circle + Sliding Camera & Write Actions */}
                <div
                  className="flex shrink-0 items-start"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex w-16 shrink-0 flex-col items-center gap-1">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          if (myStatuses.length > 0) {
                            setStatusAddOpen(false);
                            void loadStatuses();
                            setViewerUserId(currentUserId);
                          } else {
                            setStatusAddOpen((prev) => !prev);
                          }
                        }}
                        className={`flex h-12 w-12 items-center justify-center rounded-full p-0.5 leading-none transition-transform active:scale-95 ${
                          myStatuses.length > 0
                            ? 'ring-2 ring-[var(--cf-accent)]'
                            : 'ring-1 ring-[var(--cf-border)]'
                        }`}
                        aria-label={
                          myStatuses.length > 0 ? 'View your status' : 'Add a status'
                        }
                      >
                        <Avatar
                          name={currentProfile?.full_name || 'Me'}
                          src={currentProfile?.avatar_url}
                          size="md"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setStatusAddOpen((prev) => !prev)}
                        title={statusAddOpen ? 'Close options' : 'Add status'}
                        aria-label={statusAddOpen ? 'Close status options' : 'Add new status'}
                        aria-expanded={statusAddOpen}
                        className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--cf-accent)] text-[var(--cf-accent-ink)] ring-2 ring-[var(--cf-surface)] hover:bg-[var(--cf-accent-hover)] transition-colors"
                      >
                        <Plus
                          className={`h-3 w-3 transition-transform duration-200 ${
                            statusAddOpen ? 'rotate-45' : ''
                          }`}
                        />
                      </button>
                    </div>
                    <span className="w-full truncate text-center text-[11px] font-medium text-[var(--cf-ink)]">
                      My Status
                    </span>
                  </div>

                  {/* Sliding Camera & Write Options */}
                  <div
                    aria-hidden={!statusAddOpen}
                    className={`flex items-start overflow-hidden transition-all duration-200 ease-out ${
                      statusAddOpen
                        ? 'ml-2 max-w-[148px] gap-2.5 px-0.5 py-0.5 -my-0.5 opacity-100 translate-x-0'
                        : 'ml-0 max-w-0 gap-0 opacity-0 -translate-x-3 pointer-events-none'
                    }`}
                  >
                    <button
                      type="button"
                      tabIndex={statusAddOpen ? 0 : -1}
                      onClick={() => {
                        setStatusAddOpen(false);
                        statusImageInputRef.current?.click();
                      }}
                      className="flex w-14 shrink-0 flex-col items-center gap-1 group"
                    >
                      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--cf-accent)]/40 bg-[var(--cf-accent)]/12 text-[var(--cf-accent)] transition-all group-hover:scale-105 group-hover:bg-[var(--cf-accent)] group-hover:text-[var(--cf-accent-ink)]">
                        <Camera className="h-5 w-5" />
                      </span>
                      <span className="text-[11px] font-medium text-[var(--cf-ink)]">
                        Camera
                      </span>
                    </button>

                    <button
                      type="button"
                      tabIndex={statusAddOpen ? 0 : -1}
                      onClick={() => {
                        setStatusAddOpen(false);
                        setStatusTextDraft('');
                        setStatusImageFile(null);
                        setStatusComposerMode('text');
                      }}
                      className="flex w-14 shrink-0 flex-col items-center gap-1 group"
                    >
                      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--cf-accent)]/40 bg-[var(--cf-accent)]/12 text-[var(--cf-accent)] transition-all group-hover:scale-105 group-hover:bg-[var(--cf-accent)] group-hover:text-[var(--cf-accent-ink)]">
                        <Pencil className="h-5 w-5" />
                      </span>
                      <span className="text-[11px] font-medium text-[var(--cf-ink)]">
                        Write
                      </span>
                    </button>
                  </div>
                </div>

                {/* Other Users' Status Circles */}
                {groupedOthers.map((group) => (
                  <button
                    key={group.author.id}
                    type="button"
                    onClick={() => setViewerUserId(group.author.id)}
                    className="flex w-16 shrink-0 flex-col items-center gap-1 group"
                  >
                    <div
                      className={`flex h-12 w-12 items-center justify-center rounded-full p-0.5 leading-none transition-transform group-hover:scale-105 ${
                        group.hasUnviewed
                          ? 'ring-2 ring-[#22C55E]'
                          : 'ring-2 ring-[var(--cf-border)]'
                      }`}
                    >
                      <Avatar
                        name={group.author.full_name}
                        src={group.author.avatar_url}
                        size="md"
                      />
                    </div>
                    <span className="w-full truncate text-center text-[11px] text-[var(--cf-ink)]">
                      {group.author.full_name.split(' ')[0]}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Split Workspace on Laptop: Left = Add Post + Stats + Trending | Right = Feed */}
          <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row">
            {/* Left Column: Add Post Composer + Desktop Stats & Trending #hashtags */}
            <aside
              aria-label="Create Buzz and trends"
              className="lg:w-[360px] xl:w-[390px] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-[var(--cf-border)] lg:bg-[var(--cf-canvas)]/45 lg:p-5 lg:space-y-4"
            >
              {/* 2. X-Style Text-Only Buzz Composer */}
              <form
                onSubmit={handleCreateBuzz}
                className="border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-3.5 lg:rounded-2xl lg:border lg:p-4 lg:shadow-xs"
              >
                <div className="hidden lg:flex items-center justify-between mb-3">
                  <h2 className="font-serif-editorial text-sm font-semibold text-[var(--cf-ink)]">
                    Add Post
                  </h2>
                  <span className="text-[11px] text-[var(--cf-muted)] tabular-nums">
                    {draft.length}/{MAX_BUZZ_LENGTH}
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <Avatar
                    name={currentProfile?.full_name || 'Me'}
                    src={currentProfile?.avatar_url}
                    size="md"
                  />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <textarea
                      rows={3}
                      maxLength={MAX_BUZZ_LENGTH}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      void handleCreateBuzz();
                    }
                  }}
                  disabled={buzzMissingTable || postingBuzz}
                  placeholder="What's buzzing? Share a thought, #topic, or @mention..."
                  className="w-full resize-none bg-transparent text-sm leading-relaxed text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:outline-none disabled:opacity-50"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cf-border)]/70 pt-2.5">
                  <div
                    className="relative"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setAudienceMenuOpen((prev) => !prev)}
                      aria-haspopup="menu"
                      aria-expanded={audienceMenuOpen}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
                    >
                      {postVisibility === 'connections' ? (
                        <>
                          <Users className="h-3 w-3 text-[var(--cf-accent)]" />
                          <span>Connections only</span>
                        </>
                      ) : postVisibility === 'favorites' ? (
                        <>
                          <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                          <span>Favourites</span>
                        </>
                      ) : postVisibility === 'custom' ? (
                        <>
                          <UserCheck className="h-3 w-3 text-[var(--cf-accent)]" />
                          <span>
                            {selectedAudienceLabel
                              ? `${selectedAudienceLabel} (${selectedAudienceUserIds.length})`
                              : `Controlled (${selectedAudienceUserIds.length})`}
                          </span>
                        </>
                      ) : (
                        <>
                          <Globe className="h-3 w-3 text-[var(--cf-accent)]" />
                          <span>Public · Everyone</span>
                        </>
                      )}
                      <ChevronDown className="h-3 w-3 text-[var(--cf-muted)]" />
                    </button>

                    {audienceMenuOpen && (
                      <div
                        role="menu"
                        className="absolute left-0 top-8 z-30 w-64 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-1.5 shadow-xl"
                      >
                        <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                          Who can see this Buzz?
                        </p>

                        {(
                          [
                            {
                              id: 'public',
                              label: 'Public · Everyone',
                              desc: 'Visible to all BuzzChat users',
                              icon: Globe,
                            },
                            {
                              id: 'connections',
                              label: 'Connections only',
                              desc: 'Only people in your accepted chats',
                              icon: Users,
                            },
                            {
                              id: 'favorites',
                              label: 'Favourites',
                              desc:
                                favouriteCount > 0
                                  ? `Only your ${favouriteCount} starred favourite ${
                                      favouriteCount === 1 ? 'person' : 'people'
                                    }`
                                  : 'Only people from your Favourite chats',
                              icon: Star,
                            },
                          ] as const
                        ).map((opt) => {
                          const Icon = opt.icon;
                          const selected = postVisibility === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setPostVisibility(opt.id);
                                setAudienceMenuOpen(false);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--cf-surface)] transition-colors"
                            >
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
                                <Icon className="h-3.5 w-3.5" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-[var(--cf-ink)]">
                                  {opt.label}
                                </p>
                                <p className="text-[10px] text-[var(--cf-muted)]">
                                  {opt.desc}
                                </p>
                              </div>
                              {selected && (
                                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
                              )}
                            </button>
                          );
                        })}

                        <div className="my-1 border-t border-[var(--cf-border)]" />

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAudienceMenuOpen(false);
                            setAudienceSearch('');
                            setControlledModalOpen(true);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--cf-surface)] transition-colors"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
                            <UserCheck className="h-3.5 w-3.5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[var(--cf-ink)]">
                              Controlled list...
                            </p>
                            <p className="text-[10px] text-[var(--cf-muted)]">
                              Pick a custom list or select exact people
                            </p>
                          </div>
                          {postVisibility === 'custom' && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5">
                    {draft.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <svg
                          width="22"
                          height="22"
                          viewBox="0 0 22 22"
                          className="-rotate-90"
                          aria-hidden="true"
                        >
                          <circle
                            cx="11"
                            cy="11"
                            r="9"
                            fill="none"
                            stroke="var(--cf-border)"
                            strokeWidth="2.2"
                          />
                          <circle
                            cx="11"
                            cy="11"
                            r="9"
                            fill="none"
                            stroke={
                              remaining <= 15
                                ? 'var(--cf-danger)'
                                : remaining <= 40
                                  ? '#D97706'
                                  : 'var(--cf-accent)'
                            }
                            strokeWidth="2.2"
                            strokeDasharray={ringCircumference}
                            strokeDashoffset={
                              ringCircumference * (1 - ringProgress)
                            }
                            strokeLinecap="round"
                          />
                        </svg>
                        {remaining <= 40 && (
                          <span
                            className={`tabular-nums text-[11px] font-medium ${
                              remaining <= 15
                                ? 'text-[var(--cf-danger)]'
                                : 'text-[var(--cf-muted)]'
                            }`}
                          >
                            {remaining}
                          </span>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={
                        buzzMissingTable ||
                        postingBuzz ||
                        !draft.trim() ||
                        draft.length > MAX_BUZZ_LENGTH
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--cf-accent)] px-4 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-45"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      <span>{postingBuzz ? 'Posting...' : 'Buzz'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </form>

              {/* Desktop-only: Your Buzz Stats */}
              <div className="hidden lg:block rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                    Your Activity
                  </h3>
                  <button
                    type="button"
                    onClick={() => setFeedFilter('mine')}
                    className="text-[11px] font-semibold text-[var(--cf-accent)] hover:underline"
                  >
                    View mine
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <button
                    type="button"
                    onClick={() => setFeedFilter('mine')}
                    className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2 py-2.5 hover:bg-[var(--cf-surface-hover)] transition-colors"
                  >
                    <p className="text-base font-bold text-[var(--cf-ink)] tabular-nums">
                      {myBuzzStats.count}
                    </p>
                    <p className="text-[10.5px] text-[var(--cf-muted)]">Buzzes</p>
                  </button>
                  <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2 py-2.5">
                    <p className="text-base font-bold text-[var(--cf-ink)] tabular-nums">
                      {myBuzzStats.likes}
                    </p>
                    <p className="text-[10.5px] text-[var(--cf-muted)]">Likes</p>
                  </div>
                  <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2 py-2.5">
                    <p className="text-base font-bold text-[var(--cf-ink)] tabular-nums">
                      {myStatuses.length}
                    </p>
                    <p className="text-[10.5px] text-[var(--cf-muted)]">Statuses</p>
                  </div>
                </div>
              </div>

              {/* Desktop-only: Trending #hashtags */}
              <div className="hidden lg:block rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                    <Hash className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                    <span>Trending Topics</span>
                  </h3>
                  {activeHashtag && (
                    <button
                      type="button"
                      onClick={() => setActiveHashtag(null)}
                      className="text-[11px] font-semibold text-[var(--cf-accent)] hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {trendingHashtags.length === 0 ? (
                  <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                    Add <span className="font-medium text-[var(--cf-ink)]">#topics</span> to your Buzz posts and trending hashtags will appear here.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {trendingHashtags.map(([tag, count]) => {
                      const isSelected = activeHashtag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() =>
                            setActiveHashtag((prev) => (prev === tag ? null : tag))
                          }
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                            isSelected
                              ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                              : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:border-[var(--cf-accent)]/50 hover:bg-[var(--cf-surface-hover)]'
                          }`}
                        >
                          <span>#{tag}</span>
                          <span
                            className={`text-[10px] tabular-nums ${
                              isSelected ? 'opacity-85' : 'text-[var(--cf-muted)]'
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>

            {/* Right Column: Feed Filter Tabs + Independent Scroll Timeline */}
            <div className="min-w-0 flex-1 lg:min-h-0 lg:overflow-y-auto bg-[var(--cf-surface)]">
              {/* 3. Feed Filter Tabs */}
              <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--cf-border)] bg-[var(--cf-surface)]/95 px-4 lg:px-6 py-2.5 backdrop-blur-xs">
            <div className="flex items-center gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-1">
              {(
                [
                  { id: 'for_you', label: 'For You' },
                  { id: 'connections', label: 'Connections' },
                  { id: 'mine', label: 'My Buzzes' },
                ] as const
              ).map((tab) => {
                const active = feedFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFeedFilter(tab.id)}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                        : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeHashtag && (
              <button
                type="button"
                onClick={() => setActiveHashtag(null)}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--cf-accent)]/15 px-2.5 py-1 text-xs font-medium text-[var(--cf-accent)] hover:bg-[var(--cf-accent)]/25"
              >
                <Hash className="h-3 w-3" />
                <span>{activeHashtag}</span>
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* 4. X-Style Timeline */}
          {buzzMissingTable ? (
            <div className="p-6">
              <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 space-y-2">
                <p className="text-sm font-semibold text-[var(--cf-ink)]">
                  Buzz feed database table not set up yet
                </p>
                <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                  Run the latest Buzz SQL migration (`buzz_posts` &amp; `buzz_likes`) in your Supabase SQL Editor to enable the X-style Buzz feed.
                </p>
              </div>
            </div>
          ) : loadingFeed ? (
            <div className="divide-y divide-[var(--cf-border)]">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex gap-3 p-4 animate-pulse">
                  <div className="h-10 w-10 shrink-0 rounded-full bg-[var(--cf-canvas)]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-36 rounded bg-[var(--cf-canvas)]" />
                    <div className="h-3 w-full rounded bg-[var(--cf-canvas)]" />
                    <div className="h-3 w-2/3 rounded bg-[var(--cf-canvas)]" />
                  </div>
                </div>
              ))}
            </div>
          ) : visiblePosts.length === 0 ? (
            <div className="px-6 py-14 text-center space-y-2">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--cf-canvas)] text-[var(--cf-accent)]">
                <Zap className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-[var(--cf-ink)]">
                {activeHashtag
                  ? `No Buzzes tagged #${activeHashtag}`
                  : feedFilter === 'connections'
                    ? 'No Buzzes from connections yet'
                    : feedFilter === 'mine'
                      ? "You haven't posted a Buzz yet"
                      : 'Nothing buzzing yet'}
              </p>
              <p className="mx-auto max-w-xs text-xs leading-relaxed text-[var(--cf-muted)]">
                Write a quick thought above to kick off the conversation.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--cf-border)]">
              {visiblePosts.map((item) => {
                const isRepost = Boolean(item.repost_of);
                const post = item.repost_of ?? item;
                const author = post.author;
                const isOwnPost = post.author_id === currentUserId;
                const canDeleteItem = item.author_id === currentUserId;
                const likeCount = post.likes?.length ?? 0;
                const isLiked = Boolean(
                  post.likes?.some((l) => l.user_id === currentUserId)
                );
                const isRepostedByMe = Boolean(post.my_repost_id);
                const replyCount = post.reply_count ?? 0;
                const repostCount = post.repost_count ?? 0;
                const isExpanded = expandedPostId === post.id;
                const replies = repliesByPost[post.id] ?? [];

                return (
                  <article
                    key={item.id}
                    className="px-4 lg:px-6 py-3.5 transition-colors hover:bg-[var(--cf-surface-hover)]/45"
                  >
                    {isRepost && (
                      <div className="mb-1.5 flex items-center gap-1.5 pl-9 text-[11px] font-medium text-[var(--cf-muted)]">
                        <Repeat2 className="h-3.5 w-3.5 text-[#22C55E]" />
                        <span>
                          {item.author_id === currentUserId
                            ? 'You reposted'
                            : `${item.author?.full_name || 'Someone'} reposted`}
                        </span>
                      </div>
                    )}

                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (author && author.id !== currentUserId) {
                            void onStartDirectChat(author.id);
                          }
                        }}
                        title={
                          author && author.id !== currentUserId
                            ? `Chat with ${author.full_name}`
                            : undefined
                        }
                        className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
                      >
                        <Avatar
                          name={author?.full_name || 'User'}
                          src={author?.avatar_url}
                          size="md"
                        />
                      </button>

                      <div className="min-w-0 flex-1">
                        {/* Author Meta Row */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                              {author?.full_name || 'BuzzChat Member'}
                            </span>
                            {author?.is_private_account && (
                              <Lock
                                className="h-3 w-3 shrink-0 text-[var(--cf-muted)]"
                                aria-label="Private account"
                              />
                            )}
                            <span className="truncate text-xs text-[var(--cf-muted)]">
                              @{author?.username || 'member'}
                            </span>
                            <span className="text-xs text-[var(--cf-muted)]">·</span>
                            <time
                              dateTime={post.created_at}
                              className="shrink-0 text-xs text-[var(--cf-muted)] tabular-nums"
                            >
                              {formatRelativeTime(post.created_at)}
                            </time>
                            {post.visibility === 'connections' && (
                              <span
                                title="Visible to connections only"
                                className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--cf-muted)]"
                              >
                                <Users className="h-2.5 w-2.5" />
                                <span>Connections</span>
                              </span>
                            )}
                            {post.visibility === 'favorites' && (
                              <span
                                title="Visible to favourites only"
                                className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-300"
                              >
                                <Star className="h-2.5 w-2.5 fill-current" />
                                <span>Favourites</span>
                              </span>
                            )}
                            {post.visibility === 'custom' && (
                              <span
                                title="Controlled audience"
                                className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--cf-accent)]/40 bg-[var(--cf-accent)]/10 px-1.5 py-0.5 text-[10px] font-medium text-[var(--cf-accent)]"
                              >
                                <UserCheck className="h-2.5 w-2.5" />
                                <span>
                                  {isOwnPost && post.audience_label
                                    ? post.audience_label
                                    : 'Close Circle'}
                                </span>
                              </span>
                            )}
                          </div>

                          {canDeleteItem && (
                            <button
                              type="button"
                              onClick={() => void handleDeletePost(item.id)}
                              title={isRepost ? 'Undo repost' : 'Delete Buzz'}
                              aria-label={isRepost ? 'Undo repost' : 'Delete Buzz'}
                              className="rounded-md p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)] transition-colors"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        {/* Text-Only Buzz Content */}
                        <p className="mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[14.5px] leading-relaxed text-[var(--cf-ink)]">
                          {renderBuzzRichText(
                            post.content,
                            (tag) => setActiveHashtag(tag),
                            (uname) => onOpenUserSearch(uname)
                          )}
                        </p>

                        {/* X-Style Action Bar */}
                        <div className="mt-2.5 flex items-center justify-between max-w-md text-xs text-[var(--cf-muted)]">
                          <button
                            type="button"
                            onClick={() => void handleToggleReplies(post.id)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition-colors hover:bg-[var(--cf-accent)]/12 hover:text-[var(--cf-accent)] ${
                              isExpanded ? 'text-[var(--cf-accent)]' : ''
                            }`}
                            aria-label="Reply"
                          >
                            <MessageCircle className="h-4 w-4" />
                            <span className="tabular-nums">
                              {replyCount > 0 ? replyCount : ''}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleToggleRepost(post)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition-colors hover:bg-[#22C55E]/15 hover:text-[#22C55E] ${
                              isRepostedByMe ? 'text-[#22C55E] font-medium' : ''
                            }`}
                            aria-label="Repost"
                          >
                            <Repeat2 className="h-4 w-4" />
                            <span className="tabular-nums">
                              {repostCount > 0 ? repostCount : ''}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleToggleLike(post)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition-colors hover:bg-rose-500/15 hover:text-rose-500 ${
                              isLiked ? 'text-rose-500 font-medium' : ''
                            }`}
                            aria-label={isLiked ? 'Unlike' : 'Like'}
                          >
                            <Heart
                              className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`}
                            />
                            <span className="tabular-nums">
                              {likeCount > 0 ? likeCount : ''}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setBuzzToShare(post)}
                            title="Send Buzz to a chat"
                            aria-label="Send Buzz to a chat"
                            className="inline-flex items-center gap-1 rounded-full px-2 py-1 transition-colors hover:bg-[var(--cf-accent)]/12 hover:text-[var(--cf-accent)]"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline text-[11px]">
                              Chat
                            </span>
                          </button>
                        </div>

                        {/* Inline Reply Thread */}
                        {isExpanded && (
                          <div className="mt-3 space-y-2.5 border-l-2 border-[var(--cf-border)] pl-3">
                            {loadingRepliesId === post.id ? (
                              <p className="text-xs text-[var(--cf-muted)]">
                                Loading replies...
                              </p>
                            ) : replies.length === 0 ? (
                              <p className="text-xs text-[var(--cf-muted)]">
                                No replies yet. Be the first to reply!
                              </p>
                            ) : (
                              <div className="space-y-2.5">
                                {replies.map((reply) => {
                                  const replyLiked = Boolean(
                                    reply.likes?.some(
                                      (l) => l.user_id === currentUserId
                                    )
                                  );
                                  const replyLikeCount = reply.likes?.length ?? 0;
                                  return (
                                    <div
                                      key={reply.id}
                                      className="flex items-start gap-2 rounded-xl border border-[var(--cf-border)]/70 bg-[var(--cf-canvas)] p-2.5"
                                    >
                                      <Avatar
                                        name={reply.author?.full_name || 'User'}
                                        src={reply.author?.avatar_url}
                                        size="xs"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex min-w-0 items-center gap-1.5 text-xs">
                                            <span className="truncate font-semibold text-[var(--cf-ink)]">
                                              {reply.author?.full_name || 'Member'}
                                            </span>
                                            <span className="truncate text-[var(--cf-muted)]">
                                              @{reply.author?.username || 'member'}
                                            </span>
                                            <span className="text-[var(--cf-muted)]">·</span>
                                            <span className="shrink-0 text-[11px] text-[var(--cf-muted)]">
                                              {formatRelativeTime(reply.created_at)}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void handleToggleLike(reply)
                                              }
                                              className={`inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] ${
                                                replyLiked
                                                  ? 'text-rose-500'
                                                  : 'text-[var(--cf-muted)] hover:text-rose-500'
                                              }`}
                                              aria-label="Like reply"
                                            >
                                              <Heart
                                                className={`h-3 w-3 ${
                                                  replyLiked ? 'fill-current' : ''
                                                }`}
                                              />
                                              {replyLikeCount > 0 && (
                                                <span className="tabular-nums">
                                                  {replyLikeCount}
                                                </span>
                                              )}
                                            </button>
                                            {reply.author_id === currentUserId && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  void handleDeletePost(
                                                    reply.id,
                                                    post.id
                                                  )
                                                }
                                                aria-label="Delete reply"
                                                className="rounded p-0.5 text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                                              >
                                                <Trash2 className="h-3 w-3" />
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                        <p className="mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-[var(--cf-ink)]">
                                          {renderBuzzRichText(
                                            reply.content,
                                            (tag) => setActiveHashtag(tag),
                                            (uname) => onOpenUserSearch(uname)
                                          )}
                                        </p>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Quick Reply Input */}
                            <form
                              onSubmit={(e) => void handleSendReply(e, post.id)}
                              className="flex items-center gap-2 pt-0.5"
                            >
                              <input
                                type="text"
                                maxLength={MAX_BUZZ_LENGTH}
                                value={replyDrafts[post.id] ?? ''}
                                onChange={(e) =>
                                  setReplyDrafts((prev) => ({
                                    ...prev,
                                    [post.id]: e.target.value,
                                  }))
                                }
                                placeholder={
                                  isOwnPost
                                    ? 'Add to your thread...'
                                    : `Reply to @${author?.username || 'member'}...`
                                }
                                className="min-w-0 flex-1 rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3.5 py-1.5 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                              />
                              <button
                                type="submit"
                                disabled={
                                  postingReplyId === post.id ||
                                  !(replyDrafts[post.id] ?? '').trim()
                                }
                                className="shrink-0 rounded-full bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-45"
                              >
                                Reply
                              </button>
                            </form>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
            </div>
          </div>
        </div>
      </div>

      {/* Create Status Modal (Preserves full Text & Photo 24h Status) */}
      {statusComposerMode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create status update"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!postingStatus) setStatusComposerMode(null);
          }}
        >
          <form
            onSubmit={handlePostStatus}
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#1B211C] text-[#F5F0E5] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2">
                {statusComposerMode === 'image' ? (
                  <ImageIcon className="h-4 w-4 text-[#A7C496]" />
                ) : (
                  <Pencil className="h-4 w-4 text-[#A7C496]" />
                )}
                <h2 className="font-serif-editorial text-base font-semibold">
                  {statusComposerMode === 'image' ? 'Photo Status' : 'Text Status'}
                </h2>
              </div>
              <button
                type="button"
                disabled={postingStatus}
                onClick={() => setStatusComposerMode(null)}
                aria-label="Close status composer"
                className="rounded-lg p-1.5 text-[#E9E2D0]/80 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {statusComposerMode === 'image' && statusImagePreview ? (
              <div className="flex h-72 items-center justify-center bg-black p-3">
                <img
                  src={statusImagePreview}
                  alt="Status preview"
                  className="max-h-full max-w-full rounded-lg object-contain"
                />
              </div>
            ) : (
              <div
                className="flex h-72 flex-col items-center justify-center p-6 transition-colors"
                style={{ backgroundColor: statusBgColor }}
              >
                <textarea
                  rows={4}
                  maxLength={280}
                  autoFocus
                  value={statusTextDraft}
                  onChange={(e) => setStatusTextDraft(e.target.value)}
                  placeholder="Share a 24-hour status..."
                  className="w-full resize-none bg-transparent text-center font-serif-editorial text-xl font-medium text-[#F5F0E5] placeholder:text-[#F5F0E5]/55 focus:outline-none"
                />
                <div className="mt-4 flex items-center gap-2">
                  {STATUS_BG_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setStatusBgColor(color)}
                      aria-label={`Select color ${color}`}
                      className={`h-6 w-6 rounded-full border-2 transition-transform ${
                        statusBgColor === color
                          ? 'scale-110 border-[#F5F0E5]'
                          : 'border-white/30'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 border-t border-white/10 px-4 py-3">
              {statusComposerMode === 'image' ? (
                <input
                  type="text"
                  maxLength={200}
                  value={statusTextDraft}
                  onChange={(e) => setStatusTextDraft(e.target.value)}
                  placeholder="Add a caption (optional)..."
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/35 px-3 py-2 text-xs text-[#F5F0E5] placeholder:text-[#A6A17F] focus:border-[#6E8462] focus:outline-none"
                />
              ) : (
                <span className="flex-1 text-[11px] text-[#A6A17F] tabular-nums">
                  {statusTextDraft.length}/280 · Visible for 24h
                </span>
              )}
              <button
                type="submit"
                disabled={
                  postingStatus ||
                  (statusComposerMode === 'text' && !statusTextDraft.trim()) ||
                  (statusComposerMode === 'image' && !statusImageFile)
                }
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{postingStatus ? 'Posting...' : 'Post Status'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Controlled List Audience Picker Modal */}
      {controlledModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Choose controlled Buzz audience"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setControlledModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[82vh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[var(--cf-accent)]" />
                <h2 className="font-serif-editorial text-base font-semibold">
                  Controlled Audience
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setControlledModalOpen(false)}
                aria-label="Close"
                className="rounded-lg p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick-pick from Custom Chat Lists */}
            {chatLists.length > 0 && (
              <div className="border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-2.5 space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Pick from your lists
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {chatLists.map((list) => {
                    const memberIds = resolveListMemberIds(list);
                    const active = selectedAudienceLabel === list.name;
                    return (
                      <button
                        key={list.id}
                        type="button"
                        onClick={() => {
                          setSelectedAudienceUserIds(memberIds);
                          setSelectedAudienceLabel(list.name);
                        }}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                            : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
                        }`}
                      >
                        <span>{list.name}</span>
                        <span className="opacity-75 text-[10px]">
                          ({memberIds.length})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Search & Hand-pick People */}
            <div className="border-b border-[var(--cf-border)] px-4 py-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-muted)]" />
                <input
                  type="search"
                  value={audienceSearch}
                  onChange={(e) => setAudienceSearch(e.target.value)}
                  placeholder="Search people to allow..."
                  className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--cf-border)]/70">
              {filteredAudiencePeople.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--cf-muted)]">
                  No matching people found from your chats or contacts.
                </p>
              ) : (
                filteredAudiencePeople.map((person) => {
                  const checked = selectedAudienceUserIds.includes(person.id);
                  return (
                    <button
                      key={person.id}
                      type="button"
                      onClick={() => {
                        setSelectedAudienceLabel('');
                        setSelectedAudienceUserIds((prev) =>
                          checked
                            ? prev.filter((id) => id !== person.id)
                            : [...prev, person.id]
                        );
                      }}
                      className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[var(--cf-surface)] transition-colors"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar
                          name={person.full_name}
                          src={person.avatar_url}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                            {person.full_name}
                          </p>
                          <p className="truncate text-[11px] text-[var(--cf-muted)]">
                            @{person.username}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          checked
                            ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                            : 'border-[var(--cf-border)] bg-[var(--cf-surface)]'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-3">
              <span className="text-xs text-[var(--cf-muted)] tabular-nums">
                {selectedAudienceUserIds.length}{' '}
                {selectedAudienceUserIds.length === 1 ? 'person' : 'people'} selected
              </span>
              <button
                type="button"
                disabled={selectedAudienceUserIds.length === 0}
                onClick={() => {
                  setPostVisibility('custom');
                  setControlledModalOpen(false);
                }}
                className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-45"
              >
                Apply Audience
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Buzz to Chat Modal */}
      {buzzToShare && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Send Buzz to chat"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!sharingToConvId) setBuzzToShare(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[75vh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-4 py-3">
              <h2 className="font-serif-editorial text-base font-semibold">
                Send Buzz to Chat
              </h2>
              <button
                type="button"
                onClick={() => setBuzzToShare(null)}
                aria-label="Close"
                className="rounded-lg p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-2.5">
              <p className="text-[11px] font-medium text-[var(--cf-muted)]">
                @{buzzToShare.author?.username || 'member'}
              </p>
              <p className="mt-0.5 line-clamp-2 text-xs text-[var(--cf-ink)]">
                {buzzToShare.content}
              </p>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--cf-border)]/70">
              {shareableConversations.length === 0 ? (
                <p className="p-6 text-center text-xs text-[var(--cf-muted)]">
                  No active chats yet. Start a conversation first to share a Buzz.
                </p>
              ) : (
                shareableConversations.map((conv) => {
                  const disp = getConversationDisplay(
                    conv,
                    currentUserId,
                    contactsMap
                  );
                  const busy = sharingToConvId === conv.id;
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      disabled={Boolean(sharingToConvId)}
                      onClick={async () => {
                        setSharingToConvId(conv.id);
                        try {
                          await onShareBuzzToConversation(conv.id, buzzToShare);
                          setBuzzToShare(null);
                        } finally {
                          setSharingToConvId(null);
                        }
                      }}
                      className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[var(--cf-surface)] transition-colors disabled:opacity-50"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar
                          name={disp.title}
                          src={disp.avatarUrl}
                          size="sm"
                          isGroup={disp.isGroup}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                            {disp.title}
                          </p>
                          <p className="truncate text-[11px] text-[var(--cf-muted)]">
                            {disp.subtitle}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-[var(--cf-accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--cf-accent-ink)]">
                        {busy ? 'Sending...' : 'Send'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen 24h Status Viewer */}
      <StatusViewerModal
        open={Boolean(viewerGroup && viewerGroup.items.length > 0)}
        statuses={viewerGroup?.items ?? []}
        author={viewerGroup?.author ?? null}
        currentUserId={currentUserId}
        anonymousViewingEnabled={anonymousViewingEnabled}
        secretIdentity={secretIdentity}
        onClose={() => setViewerUserId(null)}
        onViewed={handleStatusViewed}
        onDisableAnonymousViewing={handleDisableAnonymousViewing}
        onRefreshViews={loadStatuses}
        onDelete={handleDeleteStatus}
        onReplyToStatus={onReplyToStatus}
      />
    </div>
  );
};
