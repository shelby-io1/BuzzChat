import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { authService } from '../services/authService';
import { chatControlService } from '../services/chatControlService';
import { communityService } from '../services/communityService';
import { contactService } from '../services/contactService';
import { conversationService } from '../services/conversationService';
import { eventService } from '../services/eventService';
import { messageService } from '../services/messageService';
import { roomService } from '../services/roomService';
import {
  isWithinDndWindow,
  notificationService,
} from '../services/notificationService';
import { sessionService } from '../services/sessionService';
import { NavigationRail } from '../components/workspace/NavigationRail';
import {
  ConversationListPane,
  type ChatListViewMode,
} from '../components/workspace/ConversationListPane';
import { HubPane, type HubFilter } from '../components/workspace/HubPane';
import { EventDetailPanel } from '../components/workspace/EventDetailPanel';
import { RoomStagePanel } from '../components/workspace/RoomStagePanel';
import { CallsPane } from '../components/workspace/CallsPane';
import { BuzzPane } from '../components/workspace/BuzzPane';
import { SearchPane } from '../components/workspace/SearchPane';
import { ProfilePane } from '../components/workspace/ProfilePane';
import { ModerationPane } from '../components/workspace/ModerationPane';
import { ConversationPanel } from '../components/chat/ConversationPanel';
import { InfoDrawer, type InfoDrawerTab } from '../components/chat/InfoDrawer';
import { CallModal } from '../components/modals/CallModal';
import { ChatListsModal } from '../components/modals/ChatListsModal';
import { ChatLockPinModal } from '../components/modals/ChatLockPinModal';
import { CreateCommunityModal } from '../components/modals/CreateCommunityModal';
import { CreateBuzzEventModal } from '../components/modals/CreateBuzzEventModal';
import { CreateRoomModal } from '../components/modals/CreateRoomModal';
import { ForwardMessageModal } from '../components/modals/ForwardMessageModal';
import { MediaLightbox } from '../components/modals/MediaLightbox';
import { NewChatModal } from '../components/modals/NewChatModal';
import { NewGroupModal } from '../components/modals/NewGroupModal';
import { NotificationDrawer } from '../components/modals/NotificationDrawer';
import { ReportModal } from '../components/modals/ReportModal';
import { ShareHandleModal } from '../components/modals/ShareHandleModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { BuzzChatMark } from '../components/ui/BuzzChatLogo';
import { useWebRTCCall, type CallLogEvent, type CallPeer } from '../hooks/useWebRTCCall';
import {
  getAnonymousMemberDisplay,
  isAnonymousConversation,
} from '../utils/anonymousHelpers';
import { encodeCallLogMessage, formatCallLogPreview } from '../utils/callHelpers';
import { parsePollMessageMarker } from '../utils/pollHelpers';
import { getConversationDisplay } from '../utils/conversationHelpers';
import type {
  AppNotification,
  Attachment,
  BuzzEvent,
  BuzzPost,
  BuzzRoom,
  ChatList,
  Community,
  Contact,
  Conversation,
  EventMode,
  EventRecurrence,
  EventVisibility,
  GroupKind,
  Message,
  MessageReaction,
  MessageReceipt,
  PinnedMessage,
  Poll,
  PollVote,
  Profile,
  RailTab,
  ReportTargetType,
  RoomType,
  RoomVisibility,
  UserBlock,
  UserStatus,
} from '../types/chat';

interface WorkspacePageProps {
  initialTab?: RailTab;
  initialProfileSection?: 'profile' | 'settings';
  initialShowArchived?: boolean;
  initialOpenFindPeople?: boolean;
}

export const WorkspacePage: React.FC<WorkspacePageProps> = ({
  initialTab = 'chats',
  initialProfileSection = 'profile',
  initialShowArchived = false,
  initialOpenFindPeople = false,
}) => {
  const { user, profile, settings, updateUserSettings, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { conversationId: routeConversationId } = useParams<{
    conversationId?: string;
  }>();
  const initialSearchParam = searchParams.get('u') ?? '';

  const currentUserId = user?.id ?? '';

  const [activeTab, setActiveTab] = useState<RailTab>(initialTab);
  const [findPeopleOpen, setFindPeopleOpen] = useState<boolean>(initialOpenFindPeople);
  const [findPeopleQuery, setFindPeopleQuery] = useState<string>(initialSearchParam);
  const [hubFilter, setHubFilter] = useState<HubFilter>('all');
  const [events, setEvents] = useState<BuzzEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [eventsMissingTable, setEventsMissingTable] = useState(false);
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const [createEventModal, setCreateEventModal] = useState<{
    open: boolean;
    communityId: string | null;
  }>({ open: false, communityId: null });
  const [rooms, setRooms] = useState<BuzzRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [roomsMissingTable, setRoomsMissingTable] = useState(false);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [roomStageVisible, setRoomStageVisible] = useState(false);
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [showRoomsInCalls, setShowRoomsInCalls] = useState(false);
  const [chatViewMode, setChatViewMode] = useState<ChatListViewMode>(
    initialShowArchived ? 'archived' : 'chats'
  );
  const [lockedUnlocked, setLockedUnlocked] = useState(false);
  const [pinModalState, setPinModalState] = useState<{
    mode: 'setup' | 'unlock';
    pendingLockConvId?: string;
    subtitle?: string;
  } | null>(null);
  const [chatLists, setChatLists] = useState<ChatList[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<UserBlock[]>([]);
  const [conversationForList, setConversationForList] =
    useState<Conversation | null>(null);
  const [conversationToClear, setConversationToClear] =
    useState<Conversation | null>(null);
  const [clearingChat, setClearingChat] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [pinnedMessages, setPinnedMessages] = useState<PinnedMessage[]>([]);
  const [messageToForward, setMessageToForward] = useState<Message | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadedConversationId, setLoadedConversationId] = useState<string | null>(null);
  const [unreadDividerInfo, setUnreadDividerInfo] = useState<{
    firstUnreadMessageId: string;
    count: number;
  } | null>(null);
  const [drawerAttachments, setDrawerAttachments] = useState<Attachment[]>([]);

  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingByConversation, setTypingByConversation] = useState<
    Map<string, Map<string, string>>
  >(new Map());
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [realtimeStatus, setRealtimeStatus] = useState<
    'connected' | 'reconnecting' | 'disconnected'
  >('connected');

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsMissingTable, setNotificationsMissingTable] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [reportModalState, setReportModalState] = useState<{
    open: boolean;
    targetType: ReportTargetType;
    targetId: string;
    targetLabel?: string;
    communityId?: string | null;
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [messageSearchResults, setMessageSearchResults] = useState<Message[]>([]);
  const [searchingMessages, setSearchingMessages] = useState(false);
  const [jumpTargetMessageId, setJumpTargetMessageId] = useState<string | null>(null);

  const [infoOpen, setInfoOpen] = useState(false);
  const [infoDrawerTab, setInfoDrawerTab] = useState<InfoDrawerTab>('overview');
  const [inChatSearchSignal, setInChatSearchSignal] = useState(0);
  const [inspectedProfile, setInspectedProfile] = useState<Profile | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    attachment: Attachment;
    senderName?: string;
  } | null>(null);

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newGroupModal, setNewGroupModal] = useState<{
    open: boolean;
    kind: GroupKind;
    community: Community | null;
  }>({ open: false, kind: 'standard', community: null });
  const [newCommunityOpen, setNewCommunityOpen] = useState(false);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [shareHandleOpen, setShareHandleOpen] = useState(false);
  const [conversationToDelete, setConversationToDelete] =
    useState<Conversation | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [deletingConv, setDeletingConv] = useState(false);

  const activeConversationId = routeConversationId ?? null;
  const activeConversationIdRef = useRef<string | null>(activeConversationId);
  activeConversationIdRef.current = activeConversationId;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const convReloadTimerRef = useRef<number | null>(null);
  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const isCommunityModerator = useMemo(
    () =>
      communities.some((comm) =>
        comm.members.some(
          (m) =>
            m.user_id === currentUserId &&
            (m.role === 'admin' || m.role === 'moderator')
        )
      ),
    [communities, currentUserId]
  );

  const canAccessModeration = Boolean(
    profile?.app_role === 'moderator' ||
      profile?.app_role === 'admin' ||
      isCommunityModerator
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const contactsMap = useMemo(() => {
    const map = new Map<string, Contact>();
    contacts.forEach((c) => map.set(c.contact_user_id, c));
    return map;
  }, [contacts]);

  const blockedUserIds = useMemo(() => {
    const set = new Set<string>();
    blockedUsers.forEach((b) => set.add(b.blocked_id));
    return set;
  }, [blockedUsers]);

  const totalUnread = useMemo(
    () =>
      conversations.reduce((acc, c) => {
        if (c.type !== 'direct') return acc;
        const myMem = c.members.find((m) => m.user_id === currentUserId);
        if (myMem?.is_archived || myMem?.is_locked) return acc;
        if (c.request_status === 'pending' && c.requested_by !== currentUserId) {
          return acc + 1;
        }
        return acc + c.unread_count;
      }, 0),
    [conversations, currentUserId]
  );

  const hubUnread = useMemo(
    () =>
      conversations.reduce((acc, c) => {
        if (c.type !== 'group') return acc;
        const myMem = c.members.find((m) => m.user_id === currentUserId);
        if (myMem?.is_archived || myMem?.is_locked) return acc;
        return acc + c.unread_count;
      }, 0),
    [conversations, currentUserId]
  );

  const activeEvent = useMemo(
    () => (activeEventId ? events.find((e) => e.id === activeEventId) ?? null : null),
    [events, activeEventId]
  );

  const activeRoom = useMemo(
    () => (activeRoomId ? rooms.find((r) => r.id === activeRoomId) ?? null : null),
    [rooms, activeRoomId]
  );

  const loadRooms = useCallback(async () => {
    if (!currentUserId) return;
    setLoadingRooms(true);
    try {
      const res = await roomService.listRooms();
      setRooms(res.rooms);
      setRoomsMissingTable(res.missingTable);
    } catch (err) {
      console.error('Failed to load Buzz Rooms:', err);
    } finally {
      setLoadingRooms(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;
    void loadRooms();
  }, [currentUserId, loadRooms]);

  const loadEvents = useCallback(async () => {
    if (!currentUserId) return;
    setLoadingEvents(true);
    try {
      const res = await eventService.listEvents();
      setEvents(res.events);
      setEventsMissingTable(res.missingTable);
    } catch (err) {
      console.error('Failed to load Buzz Events:', err);
    } finally {
      setLoadingEvents(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;
    void loadEvents();
  }, [currentUserId, loadEvents]);

  const adminGroups = useMemo(
    () =>
      conversations.filter(
        (c) =>
          c.type === 'group' &&
          !c.community_id &&
          c.members.some((m) => m.user_id === currentUserId && m.role === 'admin')
      ),
    [conversations, currentUserId]
  );

  const activeConvChannelRef = useRef<RealtimeChannel | null>(null);
  const lastTypingEmitRef = useRef<number>(0);
  const typingTimeoutsRef = useRef<Map<string, number>>(new Map());
  const conversationsRef = useRef<Conversation[]>(conversations);
  conversationsRef.current = conversations;
  const blockedUserIdsRef = useRef<Set<string>>(blockedUserIds);
  blockedUserIdsRef.current = blockedUserIds;
  const threadLoadSeqRef = useRef<number>(0);

  const playNotificationChime = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.17);
      setTimeout(() => void ctx.close(), 250);
    } catch {
      // Audio playback blocked before user gesture
    }
  }, []);

  // Sync tab & archived state when route changes
  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setChatViewMode(initialShowArchived ? 'archived' : 'chats');
  }, [initialShowArchived]);

  // Record active browser session heartbeat once authenticated
  useEffect(() => {
    if (!currentUserId) return;
    void sessionService.recordCurrentSession();
  }, [currentUserId]);

  const loadNotifications = useCallback(async () => {
    if (!currentUserId) return;
    setNotificationsLoading(true);
    try {
      const res = await notificationService.listNotifications(50);
      setNotifications(res.notifications);
      setNotificationsMissingTable(res.missingTable);
    } catch (err) {
      console.error('Failed to load notifications:', err);
    } finally {
      setNotificationsLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const loadConversations = useCallback(async () => {
    if (!currentUserId) return;
    try {
      const list = await conversationService.listConversations(currentUserId);
      setConversations(list);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to load conversations.',
        'error'
      );
    } finally {
      setLoadingConversations(false);
    }
  }, [currentUserId, showToast]);

  // Network status & tab visibility catch-up listener
  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      void loadConversations();
      void loadNotifications();
      void messageService.markAllPendingDelivered();
    };
    const handleOffline = () => {
      setIsOffline(true);
      setRealtimeStatus('disconnected');
    };
    const handleVisibility = () => {
      if (!document.hidden && navigator.onLine) {
        void loadConversations();
        void loadNotifications();
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadConversations, loadNotifications]);

  const scheduleLoadConversations = useCallback(() => {
    if (convReloadTimerRef.current) {
      window.clearTimeout(convReloadTimerRef.current);
    }
    convReloadTimerRef.current = window.setTimeout(() => {
      convReloadTimerRef.current = null;
      void loadConversations();
    }, 280);
  }, [loadConversations]);

  useEffect(() => {
    return () => {
      if (convReloadTimerRef.current) {
        window.clearTimeout(convReloadTimerRef.current);
      }
    };
  }, []);

  const handleLogCallEvent = useCallback(
    async (event: CallLogEvent) => {
      if (!currentUserId) return;
      try {
        const messageId = crypto.randomUUID();
        const saved = await messageService.sendMessage({
          id: messageId,
          conversationId: event.conversationId,
          senderId: currentUserId,
          content: encodeCallLogMessage(event),
          messageType: 'text',
        });
        if (event.conversationId === activeConversationId) {
          setMessages((prev) =>
            prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]
          );
        }
        void loadConversations();
      } catch (err) {
        console.error('Failed to log call event in chat:', err);
      }
    },
    [currentUserId, activeConversationId, loadConversations]
  );

  const {
    callSession,
    localStream,
    remoteParticipants,
    isMuted: callMuted,
    isCameraOff: callCameraOff,
    facingMode: callFacingMode,
    flippingCamera,
    formattedDuration: callDuration,
    startCall,
    addParticipantToCall,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    toggleMute: toggleCallMute,
    toggleCamera: toggleCallCamera,
    flipCamera,
  } = useWebRTCCall({
    currentUserId,
    currentProfile: profile,
    onNotify: showToast,
    onLogCallEvent: handleLogCallEvent,
  });

  const availableUsersForCall = useMemo<CallPeer[]>(() => {
    const map = new Map<string, CallPeer>();
    for (const conv of conversations) {
      if (conv.request_status !== 'accepted') continue;
      if (isAnonymousConversation(conv)) continue;
      for (const m of conv.members) {
        if (m.user_id === currentUserId || !m.profile) continue;
        if (!map.has(m.user_id)) {
          map.set(m.user_id, {
            id: m.profile.id,
            full_name: m.profile.full_name,
            username: m.profile.username,
            avatar_url: m.profile.avatar_url,
          });
        }
      }
    }
    for (const c of contacts) {
      const p = c.profile;
      if (!p || p.id === currentUserId || map.has(p.id)) continue;
      map.set(p.id, {
        id: p.id,
        full_name: p.full_name,
        username: p.username,
        avatar_url: p.avatar_url,
      });
    }
    return Array.from(map.values()).sort((a, b) =>
      a.full_name.localeCompare(b.full_name)
    );
  }, [conversations, contacts, currentUserId]);

  const loadContacts = useCallback(async () => {
    if (!currentUserId) return;
    try {
      const list = await contactService.listContacts(currentUserId);
      setContacts(list);
    } catch (err: unknown) {
      console.error('Failed to load contacts:', err);
      showToast(
        err instanceof Error ? err.message : 'Failed to load contacts.',
        'error'
      );
    }
  }, [currentUserId, showToast]);

  const loadChatControls = useCallback(async () => {
    if (!currentUserId) return;
    try {
      const [lists, blocks, comms] = await Promise.all([
        chatControlService.listChatLists(currentUserId),
        chatControlService.listBlockedUsers(currentUserId),
        communityService.listCommunities(),
      ]);
      setChatLists(lists);
      setBlockedUsers(blocks);
      setCommunities(comms);
    } catch (err) {
      console.error('Failed to load chat lists/blocks/communities:', err);
    }
  }, [currentUserId]);

  useEffect(() => {
    void loadConversations();
    void loadContacts();
    void loadChatControls();
  }, [loadConversations, loadContacts, loadChatControls]);

  // Mark all undelivered incoming messages as delivered when online
  useEffect(() => {
    if (!currentUserId || isOffline) return;
    void messageService.markAllPendingDelivered();
  }, [currentUserId, isOffline]);

  useEffect(() => {
    const timers = typingTimeoutsRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  // Keep current user's last_seen_at accurate in Supabase (mount, heartbeat, tab hide/close)
  const touchLastSeen = useCallback(() => {
    if (!currentUserId || !navigator.onLine) return;
    void authService
      .updateProfile(currentUserId, { last_seen_at: new Date().toISOString() })
      .catch(() => undefined);
  }, [currentUserId]);

  useEffect(() => {
    if (!currentUserId) return;
    touchLastSeen();

    const intervalId = window.setInterval(() => {
      if (!document.hidden && navigator.onLine) {
        touchLastSeen();
      }
    }, 45000);

    const handleVisibility = () => {
      touchLastSeen();
    };
    const handlePageHide = () => {
      touchLastSeen();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, [currentUserId, touchLastSeen]);

  // Global Presence Channel (deduplicated + instant last_seen_at sync on leave & tab hide)
  useEffect(() => {
    const client = supabase;
    if (!client || !currentUserId) return;

    const channel = client.channel('chatflow_presence', {
      config: { presence: { key: currentUserId } },
    });

    const syncOnlineUsers = () => {
      const state = channel.presenceState();
      setOnlineUserIds(new Set(Object.keys(state)));
    };

    const handlePresenceLeave = ({ key }: { key?: string }) => {
      syncOnlineUsers();
      if (!key || key === currentUserId) return;
      const nowIso = new Date().toISOString();
      setConversations((prev) =>
        prev.map((conv) => {
          if (!conv.members.some((m) => m.user_id === key)) return conv;
          return {
            ...conv,
            members: conv.members.map((m) =>
              m.user_id === key && m.profile
                ? { ...m, profile: { ...m.profile, last_seen_at: nowIso } }
                : m
            ),
          };
        })
      );
      setContacts((prev) =>
        prev.map((c) =>
          c.contact_user_id === key && c.profile
            ? { ...c, profile: { ...c.profile, last_seen_at: nowIso } }
            : c
        )
      );
      setInspectedProfile((prev) =>
        prev && prev.id === key ? { ...prev, last_seen_at: nowIso } : prev
      );
    };

    const showOnline = settings?.show_online_status ?? true;
    let isSubscribed = false;

    const updatePresenceTrack = async () => {
      if (!isSubscribed) return;
      if (showOnline && !document.hidden) {
        await channel.track({
          user_id: currentUserId,
          online_at: new Date().toISOString(),
        });
      } else {
        await channel.untrack().catch(() => undefined);
      }
    };

    channel
      .on('presence', { event: 'sync' }, syncOnlineUsers)
      .on('presence', { event: 'join' }, syncOnlineUsers)
      .on('presence', { event: 'leave' }, handlePresenceLeave)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          isSubscribed = true;
          await updatePresenceTrack();
        }
      });

    const handleVisibilityChange = () => {
      void updatePresenceTrack();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void client.removeChannel(channel);
    };
  }, [currentUserId, settings?.show_online_status]);

  // Global Conversation & Notification Sync Channel (uses refs so switching chats never tears down the subscription)
  useEffect(() => {
    const client = supabase;
    if (!client || !currentUserId) return;

    const channel = client
      .channel(`chatflow_user_sync_${currentUserId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversation_members' },
        () => {
          scheduleLoadConversations();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        () => {
          scheduleLoadConversations();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${currentUserId}`,
        },
        () => {
          void loadNotifications();
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const newMsg = payload.new as Message;
          scheduleLoadConversations();

          const currentActiveId = activeConversationIdRef.current;
          const liveSettings = settingsRef.current;
          const isIncoming = newMsg.sender_id !== currentUserId;
          const isDifferentChat = newMsg.conversation_id !== currentActiveId;

          if (isIncoming && isDifferentChat) {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === newMsg.conversation_id
                  ? {
                      ...c,
                      unread_count: c.unread_count + 1,
                      last_message_at: newMsg.created_at,
                      last_message_preview:
                        newMsg.content ||
                        (newMsg.message_type === 'image'
                          ? 'Shared an image'
                          : 'Shared a document'),
                    }
                  : c
              )
            );
          }

          if (isIncoming && (isDifferentChat || document.hidden)) {
            const conv = conversationsRef.current.find(
              (c) => c.id === newMsg.conversation_id
            );
            const isPendingRequest =
              conv?.type === 'direct' && conv.request_status === 'pending';

            if (!isPendingRequest) {
              void messageService.markMessageDelivered(newMsg.id, currentUserId);
            }

            const myMem = conv?.members.find((m) => m.user_id === currentUserId);
            const isMutedNow =
              Boolean(myMem?.is_muted) ||
              Boolean(
                myMem?.muted_until &&
                  new Date(myMem.muted_until).getTime() > Date.now()
              );
            const isLocked = myMem?.is_locked ?? false;
            const inDnd = isWithinDndWindow(liveSettings);
            const categoryAllowed =
              conv?.type === 'group'
                ? (liveSettings?.notify_group_messages ?? true)
                : (liveSettings?.notify_direct_messages ?? true);

            if (
              !isMutedNow &&
              !inDnd &&
              categoryAllowed &&
              !blockedUserIdsRef.current.has(newMsg.sender_id)
            ) {
              if (liveSettings?.sound_enabled ?? true) {
                playNotificationChime();
              }
              if (
                (liveSettings?.desktop_notifications ?? true) &&
                'Notification' in window &&
                Notification.permission === 'granted' &&
                document.hidden
              ) {
                const showPreviews = liveSettings?.show_message_previews ?? true;
                const convTitle = conv?.title || 'BuzzChat';
                const notif = new Notification(`BuzzChat · ${convTitle}`, {
                  body:
                    isLocked || !showPreviews
                      ? 'You received a new message'
                      : formatCallLogPreview(newMsg.content) ||
                        newMsg.content ||
                        'Sent an attachment',
                  tag: `buzzchat_conv_${newMsg.conversation_id}`,
                });
                notif.onclick = () => {
                  window.focus();
                  setActiveTab('chats');
                  navigate(`/app/chat/${newMsg.conversation_id}`);
                  notif.close();
                };
              }
            }
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
          scheduleLoadConversations();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('reconnecting');
        } else if (status === 'CLOSED') {
          setRealtimeStatus('disconnected');
        }
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [
    currentUserId,
    scheduleLoadConversations,
    loadNotifications,
    playNotificationChime,
    navigate,
  ]);

  // Load Active Conversation Messages & Attachments + Mark Read
  const loadActiveThread = useCallback(async () => {
    const seq = ++threadLoadSeqRef.current;

    if (!activeConversationId || !currentUserId) {
      setMessages([]);
      setPinnedMessages([]);
      setDrawerAttachments([]);
      setLoadedConversationId(null);
      setUnreadDividerInfo(null);
      return;
    }

    setLoadingMessages(true);
    setLoadedConversationId(null);
    setUnreadDividerInfo(null);
    setMessages([]);
    setPinnedMessages([]);
    try {
      const preConv = conversationsRef.current.find(
        (c) => c.id === activeConversationId
      );
      const clearedAt =
        preConv?.members.find((m) => m.user_id === currentUserId)?.cleared_at ??
        null;

      const [msgs, atts, pins] = await Promise.all([
        messageService.listMessages(activeConversationId, currentUserId, 100, clearedAt),
        messageService.listConversationAttachments(activeConversationId, clearedAt),
        messageService.listPinnedMessages(activeConversationId),
      ]);
      if (threadLoadSeqRef.current !== seq) return;

      const activeConv = conversationsRef.current.find(
        (c) => c.id === activeConversationId
      );
      const isPendingRequest =
        activeConv?.type === 'direct' && activeConv.request_status === 'pending';
      const myMembership = activeConv?.members.find(
        (m) => m.user_id === currentUserId
      );

      // Compute WhatsApp-style "New Messages" divider before marking as read
      if (activeConv && !isPendingRequest) {
        const lastReadMs = myMembership?.last_read_at
          ? new Date(myMembership.last_read_at).getTime()
          : 0;
        const unreadIncoming = msgs.filter(
          (m) =>
            m.sender_id !== currentUserId &&
            !m.deleted_at &&
            new Date(m.created_at).getTime() > lastReadMs
        );
        if (unreadIncoming.length > 0) {
          setUnreadDividerInfo({
            firstUnreadMessageId: unreadIncoming[0].id,
            count: unreadIncoming.length,
          });
        } else {
          setUnreadDividerInfo(null);
        }
      }

      setMessages(msgs);
      setPinnedMessages(pins);
      setDrawerAttachments(atts);
      setLoadedConversationId(activeConversationId);

      if (activeConv && !isPendingRequest) {
        const unreadIncomingIds = msgs
          .filter(
            (m) =>
              m.sender_id !== currentUserId &&
              !(m.receipts ?? []).some(
                (r) => r.user_id === currentUserId && Boolean(r.read_at)
              )
          )
          .map((m) => m.id);

        await messageService.markMessagesRead(
          activeConversationId,
          currentUserId,
          unreadIncomingIds,
          settings?.show_read_receipts ?? true
        );

        const nowIso = new Date().toISOString();
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversationId
              ? {
                  ...c,
                  unread_count: 0,
                  members: c.members.map((m) =>
                    m.user_id === currentUserId
                      ? { ...m, last_read_at: nowIso }
                      : m
                  ),
                }
              : c
          )
        );
      }
    } catch (err: unknown) {
      if (threadLoadSeqRef.current === seq) {
        showToast(
          err instanceof Error ? err.message : 'Unable to load conversation.',
          'error'
        );
      }
    } finally {
      if (threadLoadSeqRef.current === seq) {
        setLoadingMessages(false);
      }
    }
  }, [activeConversationId, currentUserId, settings?.show_read_receipts, showToast]);

  useEffect(() => {
    void loadActiveThread();
  }, [loadActiveThread]);

  // Active Conversation Realtime Channel (messages, receipts, reactions, typing)
  useEffect(() => {
    const client = supabase;
    if (!client || !activeConversationId || !currentUserId) return;

    const channel = client.channel(`chatflow_conv_${activeConversationId}`, {
      config: { broadcast: { self: false } },
    });
    activeConvChannelRef.current = channel;

    channel
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${activeConversationId}`,
        },
        async (payload) => {
          const inserted = payload.new as Message;
          const hydrated = await messageService.fetchMessageById(inserted.id);
          if (!hydrated) return;

          setMessages((prev) => {
            const exists = prev.some((m) => m.id === hydrated.id);
            const withReply: Message = {
              ...hydrated,
              reply_to: hydrated.reply_to_id
                ? prev.find((m) => m.id === hydrated.reply_to_id) ?? null
                : null,
            };
            if (exists) {
              return prev.map((m) => (m.id === hydrated.id ? withReply : m));
            }
            return [...prev, withReply];
          });

          if (hydrated.attachments && hydrated.attachments.length > 0) {
            setDrawerAttachments((prev) => {
              const existingIds = new Set(prev.map((a) => a.id));
              const fresh = (hydrated.attachments ?? []).filter(
                (a) => !existingIds.has(a.id)
              );
              return [...fresh, ...prev];
            });
          } else if (hydrated.message_type !== 'text') {
            // Attachment row is inserted right after the message row; re-fetch briefly so media appears live
            window.setTimeout(async () => {
              const refreshed = await messageService.fetchMessageById(hydrated.id);
              if (!refreshed || !refreshed.attachments || refreshed.attachments.length === 0) {
                return;
              }
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === refreshed.id
                    ? { ...m, attachments: refreshed.attachments }
                    : m
                )
              );
              setDrawerAttachments((prev) => {
                const existingIds = new Set(prev.map((a) => a.id));
                const fresh = (refreshed.attachments ?? []).filter(
                  (a) => !existingIds.has(a.id)
                );
                return [...fresh, ...prev];
              });
            }, 450);
          } else if (parsePollMessageMarker(hydrated.content) && !hydrated.poll) {
            // Poll + poll_options rows are inserted right after the message row; re-fetch briefly
            window.setTimeout(async () => {
              const refreshed = await messageService.fetchMessageById(hydrated.id);
              if (!refreshed?.poll) return;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === refreshed.id ? { ...m, poll: refreshed.poll } : m
                )
              );
            }, 450);
          }

          const currentConv = conversationsRef.current.find(
            (c) => c.id === activeConversationId
          );
          const isPendingRequest =
            currentConv?.type === 'direct' && currentConv.request_status === 'pending';

          if (hydrated.sender_id !== currentUserId && !isPendingRequest) {
            await messageService.markMessagesRead(
              activeConversationId,
              currentUserId,
              [hydrated.id],
              settings?.show_read_receipts ?? true
            );
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${activeConversationId}`,
        },
        (payload) => {
          const updated = payload.new as Message;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === updated.id
                ? {
                    ...m,
                    content: updated.content,
                    edited_at: updated.edited_at,
                    deleted_at: updated.deleted_at,
                  }
                : m
            )
          );
          if (updated.deleted_at) {
            setPinnedMessages((prev) =>
              prev.filter((p) => p.message_id !== updated.id)
            );
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${activeConversationId}`,
        },
        (payload) => {
          const deleted = payload.old as Partial<Message>;
          if (!deleted?.id) return;
          setMessages((prev) =>
            prev
              .filter((m) => m.id !== deleted.id)
              .map((m) =>
                m.reply_to_id === deleted.id
                  ? { ...m, reply_to_id: null, reply_to: null }
                  : m
              )
          );
          setPinnedMessages((prev) =>
            prev.filter((p) => p.message_id !== deleted.id)
          );
          setDrawerAttachments((prev) =>
            prev.filter((att) => att.message_id !== deleted.id)
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'pinned_messages',
          filter: `conversation_id=eq.${activeConversationId}`,
        },
        () => {
          void messageService
            .listPinnedMessages(activeConversationId)
            .then((pins) => setPinnedMessages(pins))
            .catch(() => undefined);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'polls',
          filter: `conversation_id=eq.${activeConversationId}`,
        },
        (payload) => {
          const updatedPoll = payload.new as Partial<Poll>;
          if (!updatedPoll?.id) return;
          setMessages((prev) =>
            prev.map((m) =>
              m.poll && m.poll.id === updatedPoll.id
                ? {
                    ...m,
                    poll: {
                      ...m.poll,
                      is_closed: Boolean(updatedPoll.is_closed),
                    },
                  }
                : m
            )
          );
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'poll_votes' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const vote = payload.new as PollVote;
            if (!vote?.poll_id || !vote?.option_id) return;
            const conv = conversationsRef.current.find(
              (c) => c.id === activeConversationId
            );
            const voterProfile =
              conv?.members.find((mem) => mem.user_id === vote.user_id)?.profile;
            const enrichedVote: PollVote = {
              ...vote,
              voter: voterProfile,
            };
            setMessages((prev) =>
              prev.map((m) => {
                if (!m.poll || m.poll.id !== vote.poll_id) return m;
                const exists = m.poll.votes.some(
                  (v) =>
                    v.id === vote.id ||
                    (v.option_id === vote.option_id && v.user_id === vote.user_id)
                );
                if (exists) return m;
                return {
                  ...m,
                  poll: {
                    ...m.poll,
                    votes: [...m.poll.votes, enrichedVote],
                  },
                };
              })
            );
          } else if (payload.eventType === 'DELETE') {
            const removed = payload.old as Partial<PollVote>;
            if (!removed?.id && !removed?.poll_id) return;
            setMessages((prev) =>
              prev.map((m) => {
                if (!m.poll) return m;
                if (removed.poll_id && m.poll.id !== removed.poll_id) return m;
                const filtered = m.poll.votes.filter((v) => {
                  if (removed.id && v.id === removed.id) return false;
                  if (
                    removed.option_id &&
                    removed.user_id &&
                    v.option_id === removed.option_id &&
                    v.user_id === removed.user_id
                  ) {
                    return false;
                  }
                  return true;
                });
                if (filtered.length === m.poll.votes.length) return m;
                return {
                  ...m,
                  poll: { ...m.poll, votes: filtered },
                };
              })
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'message_receipts' },
        (payload) => {
          const receipt = (payload.new || payload.old) as MessageReceipt;
          if (!receipt?.message_id) return;
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== receipt.message_id) return m;
              const existing = m.receipts ?? [];
              const filtered = existing.filter((r) => r.user_id !== receipt.user_id);
              return { ...m, receipts: [...filtered, receipt] };
            })
          );
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'message_reactions' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const reaction = payload.new as MessageReaction;
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== reaction.message_id) return m;
                // Keep at most 1 reaction per user per message (prevents duplicates & multi-emoji per user)
                const filtered = (m.reactions ?? []).filter(
                  (r) => r.user_id !== reaction.user_id && r.id !== reaction.id
                );
                return { ...m, reactions: [...filtered, reaction] };
              })
            );
          } else if (payload.eventType === 'DELETE') {
            const removed = payload.old as Partial<MessageReaction>;
            setMessages((prev) =>
              prev.map((m) => ({
                ...m,
                reactions: (m.reactions ?? []).filter((r) => r.id !== removed.id),
              }))
            );
          }
        }
      )
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const { userId, fullName, isTyping } = payload as {
          userId: string;
          fullName: string;
          isTyping: boolean;
        };
        if (!userId || userId === currentUserId) return;

        const key = `${activeConversationId}:${userId}`;
        const existingTimer = typingTimeoutsRef.current.get(key);
        if (existingTimer) window.clearTimeout(existingTimer);

        setTypingByConversation((prev) => {
          const next = new Map(prev);
          const convMap = new Map(next.get(activeConversationId) ?? []);
          if (isTyping) {
            convMap.set(userId, fullName);
          } else {
            convMap.delete(userId);
          }
          next.set(activeConversationId, convMap);
          return next;
        });

        if (isTyping) {
          const timer = window.setTimeout(() => {
            setTypingByConversation((prev) => {
              const next = new Map(prev);
              const convMap = new Map(next.get(activeConversationId) ?? []);
              convMap.delete(userId);
              next.set(activeConversationId, convMap);
              return next;
            });
          }, 3000);
          typingTimeoutsRef.current.set(key, timer);
        }
      })
      .subscribe();

    return () => {
      activeConvChannelRef.current = null;
      void client.removeChannel(channel);
    };
  }, [activeConversationId, currentUserId, settings?.show_read_receipts]);

  // Global message search effect
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setMessageSearchResults([]);
      setSearchingMessages(false);
      return;
    }

    let active = true;
    setSearchingMessages(true);
    const timer = setTimeout(async () => {
      try {
        const results = await messageService.searchMessagesAcrossWorkspace(q);
        if (active) setMessageSearchResults(results);
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setSearchingMessages(false);
      }
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const handleSelectTab = (tab: RailTab) => {
    setActiveTab(tab);
    setFindPeopleOpen(false);
    if (tab !== 'hub') {
      setActiveEventId(null);
    }
    if (tab !== 'chats') {
      setLockedUnlocked(false);
    }
    if (tab === 'chats') {
      setChatViewMode('chats');
      navigate('/app');
    } else if (tab === 'hub') {
      navigate('/app/hub');
    } else if (tab === 'buzz') {
      navigate('/app/buzz');
    } else if (tab === 'calls') {
      navigate('/app/calls');
    } else if (tab === 'moderation') {
      navigate('/app/moderation');
    } else if (tab === 'profile') {
      navigate('/app/profile');
    } else {
      navigate('/app');
    }
  };

  const handleShareBuzzToConversation = async (
    conversationId: string,
    post: BuzzPost
  ) => {
    try {
      const handle = post.author?.username ? `@${post.author.username}` : 'BuzzChat';
      await messageService.sendMessage({
        id: crypto.randomUUID(),
        conversationId,
        senderId: currentUserId,
        content: `⚡ Buzz from ${handle}:\n"${post.content}"`,
        messageType: 'text',
      });
      await loadConversations();
      setActiveTab('chats');
      setChatViewMode('chats');
      navigate(`/app/chat/${conversationId}`);
      showToast('Buzz shared to chat.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to share Buzz.',
        'error'
      );
    }
  };

  const handleReplyToStatus = async (
    authorId: string,
    status: UserStatus,
    replyText: string
  ) => {
    try {
      const convId = await conversationService.createOrGetDirectConversation(authorId);
      const quote = status.content
        ? `"${status.content.slice(0, 60)}${status.content.length > 60 ? '...' : ''}"`
        : 'Photo status';
      await messageService.sendMessage({
        id: crypto.randomUUID(),
        conversationId: convId,
        senderId: currentUserId,
        content: `Replied to your status (${quote}):\n${replyText}`,
        messageType: 'text',
      });
      await loadConversations();
      setActiveTab('chats');
      navigate(`/app/chat/${convId}`);
      showToast('Reply sent.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to send reply.',
        'error'
      );
    }
  };

  const handleSelectConversation = (conversationId: string, jumpId?: string) => {
    setInspectedProfile(null);
    setActiveEventId(null);
    setRoomStageVisible(false);
    setFindPeopleOpen(false);
    if (jumpId) setJumpTargetMessageId(jumpId);
    const target = conversationsRef.current.find((c) => c.id === conversationId);
    if (target?.type === 'group') {
      setActiveTab('hub');
      navigate(`/app/hub/${conversationId}`);
    } else {
      setActiveTab('chats');
      navigate(`/app/chat/${conversationId}`);
    }
  };

  const handleStartDirectChat = async (targetUserId: string) => {
    try {
      const convId = await conversationService.createOrGetDirectConversation(targetUserId);
      await loadConversations();
      setActiveTab('chats');
      setInspectedProfile(null);
      navigate(`/app/chat/${convId}`);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to start conversation.',
        'error'
      );
    }
  };

  const handleCreateGroup = async (params: {
    title: string;
    description: string;
    memberIds: string[];
    groupKind: GroupKind;
    lockAnonymousAliases?: boolean;
    communityId?: string | null;
    creatorAlias?: string | null;
    creatorAvatar?: string | null;
  }) => {
    try {
      const convId = await conversationService.createGroupConversation(params);
      await Promise.all([loadConversations(), loadChatControls()]);
      setActiveTab('hub');
      setActiveEventId(null);
      navigate(`/app/hub/${convId}`);
      const label =
        params.groupKind === 'anonymous'
          ? 'Anonymous group'
          : params.groupKind === 'channel'
            ? 'Channel'
            : 'Group';
      showToast(`${label} "${params.title}" created.`, 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to create space.',
        'error'
      );
      throw err;
    }
  };

  const handleCreateCommunity = async (params: {
    name: string;
    description: string;
    memberIds: string[];
    groupIds: string[];
  }) => {
    try {
      await communityService.createCommunity(params);
      await Promise.all([loadConversations(), loadChatControls()]);
      setActiveTab('hub');
      setHubFilter('communities');
      setActiveEventId(null);
      navigate('/app/hub');
      showToast(`Community "${params.name}" created.`, 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to create community.',
        'error'
      );
      throw err;
    }
  };

  const handleCreateEvent = async (
    params: Parameters<typeof eventService.createEvent>[0]
  ) => {
    const eventId = await eventService.createEvent(params);
    await loadEvents();
    setActiveTab('hub');
    setHubFilter('events');
    setActiveEventId(eventId);
    navigate('/app/hub');
    showToast(`Event "${params.title}" created!`, 'success');
  };

  const handleCreateRoom = async (params: {
    title: string;
    topic: string;
    roomType: RoomType;
    visibility: RoomVisibility;
    scheduledFor: string | null;
    recurrence: EventRecurrence;
    maxParticipants: number;
    communityId: string | null;
    inviteUserIds: string[];
  }) => {
    const roomId = await roomService.createRoom(params);
    await loadRooms();
    setActiveTab('calls');
    setShowRoomsInCalls(true);
    if (!params.scheduledFor) {
      await roomService.joinRoom(roomId);
      await loadRooms();
      setActiveRoomId(roomId);
      setRoomStageVisible(true);
      setActiveEventId(null);
      if (activeConversationId) navigate('/app/calls');
      showToast(`Room "${params.title}" is now live!`, 'success');
    } else {
      showToast(`Room "${params.title}" scheduled!`, 'success');
    }
  };

  const handleJoinRoom = async (roomId: string) => {
    try {
      await roomService.joinRoom(roomId);
      await loadRooms();
      setActiveRoomId(roomId);
      setRoomStageVisible(true);
      setActiveEventId(null);
      setActiveTab('calls');
      setShowRoomsInCalls(true);
      if (activeConversationId) navigate('/app/calls');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to join room.',
        'error'
      );
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoomId) return;
    const leavingId = activeRoomId;
    setActiveRoomId(null);
    setRoomStageVisible(false);
    try {
      await roomService.leaveRoom(leavingId);
      await loadRooms();
    } catch (err) {
      console.error('Error leaving room:', err);
    }
  };

  const handleLaunchOrJoinEventRoom = async (ev: BuzzEvent) => {
    if (ev.room_id) {
      await handleJoinRoom(ev.room_id);
      return;
    }
    const isEvHost =
      ev.creator_id === currentUserId ||
      ev.hosts.some((h) => h.user_id === currentUserId);
    if (!isEvHost) {
      setActiveEventId(null);
      setActiveTab('calls');
      setShowRoomsInCalls(true);
      navigate('/app/calls');
      showToast('The host has not launched the live room yet.', 'info');
      return;
    }
    try {
      const roomId = await roomService.createRoom({
        title: ev.title,
        topic: ev.description.slice(0, 200),
        roomType: 'voice',
        visibility: ev.visibility,
        communityId: ev.community_id,
        eventId: ev.id,
        maxParticipants: Math.min(200, ev.capacity ?? 100),
      });
      await Promise.all([loadRooms(), loadEvents()]);
      await handleJoinRoom(roomId);
      showToast(`Live Room launched for "${ev.title}"!`, 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to launch room for this event.',
        'error'
      );
    }
  };

  const handleUpdateAnonymousIdentity = async (params: {
    alias: string;
    avatar: string;
  }) => {
    if (!activeConversationId) return;
    await conversationService.updateMyAnonymousIdentity({
      conversationId: activeConversationId,
      alias: params.alias,
      avatar: params.avatar,
    });
    await loadConversations();
    showToast(`Now chatting anonymously as ${params.alias}.`, 'success');
  };

  const handleTyping = useCallback(() => {
    const channel = activeConvChannelRef.current;
    if (!channel || !profile) return;
    if (!(settingsRef.current?.show_typing_indicators ?? true)) return;
    const now = Date.now();
    if (now - lastTypingEmitRef.current < 1500) return;
    lastTypingEmitRef.current = now;

    const currentConv = conversationsRef.current.find(
      (c) => c.id === activeConversationId
    );
    let typingName = profile.full_name;
    if (currentConv && isAnonymousConversation(currentConv)) {
      const myMem = currentConv.members.find((m) => m.user_id === currentUserId);
      typingName = getAnonymousMemberDisplay(myMem).alias;
    }

    void channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: {
        userId: currentUserId,
        fullName: typingName,
        isTyping: true,
      },
    });
  }, [currentUserId, profile, activeConversationId]);

  const handleSendMessage = async (params: {
    content: string;
    file: File | null;
    replyToId: string | null;
  }) => {
    if (!activeConversationId || !currentUserId || !profile) return;
    const messageId = crypto.randomUUID();
    const messageType = params.file
      ? params.file.type.startsWith('image/')
        ? 'image'
        : 'document'
      : 'text';

    const replyTarget = params.replyToId
      ? messages.find((m) => m.id === params.replyToId) ?? null
      : null;

    const optimistic: Message = {
      id: messageId,
      client_id: messageId,
      conversation_id: activeConversationId,
      sender_id: currentUserId,
      reply_to_id: params.replyToId,
      reply_to: replyTarget,
      content: params.content,
      message_type: messageType,
      edited_at: null,
      deleted_at: null,
      created_at: new Date().toISOString(),
      sender: profile,
      attachments: [],
      receipts: [],
      reactions: [],
      optimistic_status: 'sending',
      failed_payload: {
        content: params.content,
        file: params.file,
        replyToId: params.replyToId,
      },
    };

    setUnreadDividerInfo(null);
    setMessages((prev) => [...prev, optimistic]);

    try {
      const saved = await messageService.sendMessage({
        id: messageId,
        clientId: messageId,
        conversationId: activeConversationId,
        senderId: currentUserId,
        content: params.content,
        messageType,
        replyToId: params.replyToId,
        file: params.file,
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...saved,
                reply_to: replyTarget,
                optimistic_status: undefined,
                optimistic_error: null,
                failed_payload: undefined,
              }
            : m
        )
      );
      if (saved.attachments && saved.attachments.length > 0) {
        setDrawerAttachments((prev) => [...(saved.attachments ?? []), ...prev]);
      }
      scheduleLoadConversations();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Message failed to send.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, optimistic_status: 'failed', optimistic_error: errMsg }
            : m
        )
      );
      showToast(errMsg, 'error');
    }
  };

  const handleRetryFailedMessage = async (failedMsg: Message) => {
    if (!currentUserId || !failedMsg.failed_payload) return;
    const payload = failedMsg.failed_payload;
    const replyTarget = failedMsg.reply_to ?? null;

    setMessages((prev) =>
      prev.map((m) =>
        m.id === failedMsg.id
          ? { ...m, optimistic_status: 'sending', optimistic_error: null }
          : m
      )
    );

    try {
      const saved = await messageService.sendMessage({
        id: failedMsg.id,
        clientId: failedMsg.client_id ?? failedMsg.id,
        conversationId: failedMsg.conversation_id,
        senderId: currentUserId,
        content: payload.content,
        messageType: failedMsg.message_type,
        replyToId: payload.replyToId ?? null,
        file: payload.file ?? null,
      });

      setMessages((prev) =>
        prev.map((m) =>
          m.id === failedMsg.id
            ? {
                ...saved,
                reply_to: replyTarget,
                optimistic_status: undefined,
                optimistic_error: null,
                failed_payload: undefined,
              }
            : m
        )
      );
      scheduleLoadConversations();
      showToast('Message sent.', 'success');
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Retry failed.';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === failedMsg.id
            ? { ...m, optimistic_status: 'failed', optimistic_error: errMsg }
            : m
        )
      );
      showToast(errMsg, 'error');
    }
  };

  const handleDismissFailedMessage = (messageId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  };

  const handleEditMessage = async (messageId: string, content: string) => {
    try {
      const updated = await messageService.editMessage(messageId, content);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, content: updated.content, edited_at: updated.edited_at }
            : m
        )
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not edit message.',
        'error'
      );
    }
  };

  const handleDeleteMessageForMe = async (messageId: string) => {
    try {
      await messageService.deleteMessageForMe(messageId, currentUserId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      showToast('Message removed for you.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not delete message.',
        'error'
      );
    }
  };

  const handleDeleteMessageForEveryone = async (messageId: string) => {
    try {
      const showNotice = settings?.show_deleted_notice ?? true;
      const result = await messageService.deleteMessageForEveryone(
        messageId,
        showNotice
      );
      if (result.mode === 'silent') {
        setMessages((prev) =>
          prev
            .filter((m) => m.id !== messageId)
            .map((m) =>
              m.reply_to_id === messageId
                ? { ...m, reply_to_id: null, reply_to: null }
                : m
            )
        );
        setPinnedMessages((prev) =>
          prev.filter((p) => p.message_id !== messageId)
        );
        setDrawerAttachments((prev) =>
          prev.filter((att) => att.message_id !== messageId)
        );
        void loadConversations();
        showToast('Message silently deleted for everyone.', 'info');
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? { ...m, content: '', deleted_at: result.updated.deleted_at }
              : m
          )
        );
        setPinnedMessages((prev) =>
          prev.filter((p) => p.message_id !== messageId)
        );
        showToast('Message deleted for everyone.', 'info');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not delete message.',
        'error'
      );
    }
  };

  const handleTogglePinMessage = async (
    messageId: string,
    currentlyPinned: boolean
  ) => {
    if (!activeConversationId || !currentUserId) return;
    try {
      if (currentlyPinned) {
        await messageService.unpinMessage(activeConversationId, messageId);
        setPinnedMessages((prev) => prev.filter((p) => p.message_id !== messageId));
        showToast('Message unpinned.', 'info');
      } else {
        await messageService.pinMessage(activeConversationId, messageId, currentUserId);
        const refreshed = await messageService.listPinnedMessages(activeConversationId);
        setPinnedMessages(refreshed);
        showToast('Message pinned to conversation.', 'success');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update pinned message.',
        'error'
      );
    }
  };

  const handleConfirmForward = async (targetConversationIds: string[]) => {
    if (!messageToForward || !currentUserId || targetConversationIds.length === 0) return;
    try {
      const forwarded = await messageService.forwardMessage({
        sourceMessage: messageToForward,
        targetConversationIds,
        senderId: currentUserId,
        showForwardedLabel: settings?.show_forwarded_label ?? true,
      });

      if (activeConversationId) {
        const forCurrent = forwarded.filter(
          (m) => m.conversation_id === activeConversationId
        );
        if (forCurrent.length > 0) {
          setMessages((prev) => {
            const existing = new Set(prev.map((m) => m.id));
            const fresh = forCurrent.filter((m) => !existing.has(m.id));
            return fresh.length > 0 ? [...prev, ...fresh] : prev;
          });
        }
      }
      void loadConversations();
      showToast(
        `Forwarded to ${targetConversationIds.length} ${
          targetConversationIds.length === 1 ? 'chat' : 'chats'
        }.`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to forward message.',
        'error'
      );
      throw err;
    }
  };

  const handleCreatePoll = async (params: {
    question: string;
    options: string[];
    allowMultiple: boolean;
    replyToId: string | null;
  }) => {
    if (!activeConversationId || !currentUserId) return;
    const replyTarget = params.replyToId
      ? messages.find((m) => m.id === params.replyToId) ?? null
      : null;

    const saved = await messageService.createPollMessage({
      conversationId: activeConversationId,
      senderId: currentUserId,
      question: params.question,
      options: params.options,
      allowMultiple: params.allowMultiple,
      replyToId: params.replyToId,
    });

    setUnreadDividerInfo(null);
    setMessages((prev) => {
      const exists = prev.some((m) => m.id === saved.id);
      const withReply: Message = { ...saved, reply_to: replyTarget };
      if (exists) {
        return prev.map((m) => (m.id === saved.id ? withReply : m));
      }
      return [...prev, withReply];
    });
    void loadConversations();
  };

  const handleVotePoll = async (params: {
    pollId: string;
    optionId: string;
    allowMultiple: boolean;
    alreadyVoted: boolean;
  }) => {
    if (!currentUserId) return;
    try {
      const savedVote = await messageService.votePoll({
        ...params,
        userId: currentUserId,
      });

      setMessages((prev) =>
        prev.map((m) => {
          if (!m.poll || m.poll.id !== params.pollId) return m;
          let nextVotes = m.poll.votes;
          if (params.alreadyVoted) {
            nextVotes = nextVotes.filter(
              (v) => !(v.option_id === params.optionId && v.user_id === currentUserId)
            );
          } else {
            if (!params.allowMultiple) {
              nextVotes = nextVotes.filter((v) => v.user_id !== currentUserId);
            }
            if (savedVote) {
              const alreadyPresent = nextVotes.some((v) => v.id === savedVote.id);
              if (!alreadyPresent) {
                nextVotes = [
                  ...nextVotes,
                  { ...savedVote, voter: savedVote.voter ?? profile ?? undefined },
                ];
              }
            }
          }
          return {
            ...m,
            poll: { ...m.poll, votes: nextVotes },
          };
        })
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to submit vote.',
        'error'
      );
    }
  };

  const handleClosePoll = async (pollId: string) => {
    try {
      await messageService.closePoll(pollId);
      setMessages((prev) =>
        prev.map((m) =>
          m.poll && m.poll.id === pollId
            ? { ...m, poll: { ...m.poll, is_closed: true } }
            : m
        )
      );
      showToast('Poll closed.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to close poll.',
        'error'
      );
    }
  };

  const handleToggleReaction = async (
    messageId: string,
    emoji: string,
    alreadyReacted: boolean
  ) => {
    try {
      const saved = await messageService.toggleReaction(
        messageId,
        currentUserId,
        emoji,
        alreadyReacted
      );
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const withoutMine = (m.reactions ?? []).filter(
            (r) => r.user_id !== currentUserId
          );
          return {
            ...m,
            reactions: saved ? [...withoutMine, saved] : withoutMine,
          };
        })
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update reaction.',
        'error'
      );
    }
  };

  const handleTogglePin = async (conversationId: string, current: boolean) => {
    try {
      await conversationService.updateMemberPreferences(conversationId, currentUserId, {
        is_pinned: !current,
      });
      await loadConversations();
      showToast(!current ? 'Conversation pinned.' : 'Conversation unpinned.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleToggleArchive = async (conversationId: string, current: boolean) => {
    try {
      await conversationService.updateMemberPreferences(conversationId, currentUserId, {
        is_archived: !current,
      });
      await loadConversations();
      showToast(!current ? 'Conversation archived.' : 'Moved back to Inbox.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleToggleMute = async (conversationId: string, current: boolean) => {
    try {
      await conversationService.updateMemberPreferences(conversationId, currentUserId, {
        is_muted: !current,
      });
      await loadConversations();
      showToast(!current ? 'Notifications muted.' : 'Notifications enabled.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleToggleFavorite = async (conversationId: string, current: boolean) => {
    try {
      await conversationService.updateMemberPreferences(conversationId, currentUserId, {
        is_favorite: !current,
      });
      await loadConversations();
      showToast(
        !current ? 'Added to Favourites.' : 'Removed from Favourites.',
        'info'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Could not update Favourites. Run the latest SQL migration in Supabase.',
        'error'
      );
    }
  };

  const applyLockChange = async (conversationId: string, nextLocked: boolean) => {
    try {
      await conversationService.updateMemberPreferences(conversationId, currentUserId, {
        is_locked: nextLocked,
        ...(nextLocked ? { is_archived: false } : {}),
      });
      if (nextLocked && activeConversationId === conversationId && chatViewMode !== 'locked') {
        navigate('/app', { replace: true });
      }
      await loadConversations();
      showToast(
        nextLocked ? 'Chat moved to Locked chats.' : 'Chat unlocked.',
        'info'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Could not lock chat. Run the latest SQL migration in Supabase.',
        'error'
      );
    }
  };

  const handleToggleLock = (conversationId: string, current: boolean) => {
    if (!current && !settings?.chat_lock_pin_hash) {
      setPinModalState({
        mode: 'setup',
        pendingLockConvId: conversationId,
        subtitle: 'Set a 4–6 digit PIN to lock this chat and hide it from All Chats.',
      });
      return;
    }
    void applyLockChange(conversationId, !current);
  };

  const handleRequestOpenLocked = () => {
    if (lockedUnlocked || !settings?.chat_lock_pin_hash) {
      setLockedUnlocked(true);
      setChatViewMode('locked');
      return;
    }
    setPinModalState({ mode: 'unlock' });
  };

  const handleRelockChats = () => {
    setLockedUnlocked(false);
    setChatViewMode('chats');
    const currentMem = activeConversation?.members.find(
      (m) => m.user_id === currentUserId
    );
    if (currentMem?.is_locked) {
      navigate('/app', { replace: true });
    }
    showToast('Locked chats hidden.', 'info');
  };

  const handleCreateChatList = async (name: string): Promise<ChatList | null> => {
    try {
      const created = await chatControlService.createChatList(currentUserId, name);
      setChatLists((prev) => [...prev, created]);
      showToast(`List "${created.name}" created.`, 'success');
      return created;
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to create list.',
        'error'
      );
      return null;
    }
  };

  const handleDeleteChatList = async (listId: string) => {
    try {
      await chatControlService.deleteChatList(listId);
      setChatLists((prev) => prev.filter((l) => l.id !== listId));
      showToast('List deleted.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete list.',
        'error'
      );
    }
  };

  const handleToggleConversationInList = async (
    listId: string,
    conversationId: string,
    currentlyInList: boolean
  ) => {
    try {
      await chatControlService.toggleConversationInList(
        listId,
        conversationId,
        currentlyInList
      );
      setChatLists((prev) =>
        prev.map((l) => {
          if (l.id !== listId) return l;
          return {
            ...l,
            conversation_ids: currentlyInList
              ? l.conversation_ids.filter((id) => id !== conversationId)
              : [...l.conversation_ids, conversationId],
          };
        })
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not update list.',
        'error'
      );
    }
  };

  const handleConfirmClearChat = async () => {
    if (!conversationToClear) return;
    setClearingChat(true);
    try {
      await conversationService.clearChatForMe(conversationToClear.id, currentUserId);
      if (activeConversationId === conversationToClear.id) {
        setMessages([]);
        setDrawerAttachments([]);
        setUnreadDividerInfo(null);
      }
      setConversationToClear(null);
      await loadConversations();
      showToast('Chat cleared for you.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not clear chat.',
        'error'
      );
    } finally {
      setClearingChat(false);
    }
  };

  const handleToggleBlockUser = async (
    targetUserId: string,
    targetName: string,
    currentlyBlocked: boolean
  ) => {
    try {
      if (currentlyBlocked) {
        await chatControlService.unblockUser(currentUserId, targetUserId);
        setBlockedUsers((prev) => prev.filter((b) => b.blocked_id !== targetUserId));
        showToast(`${targetName} unblocked.`, 'success');
      } else {
        await chatControlService.blockUser(currentUserId, targetUserId);
        await loadChatControls();
        showToast(`${targetName} blocked.`, 'info');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Could not update block status. Run the latest SQL migration in Supabase.',
        'error'
      );
    }
  };

  const handleAcceptRequest = async () => {
    if (!activeConversation) return;
    try {
      await conversationService.acceptRequest(activeConversation.id);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? { ...c, request_status: 'accepted' }
            : c
        )
      );
      await loadConversations();
      const unreadIncomingIds = messages
        .filter(
          (m) =>
            m.sender_id !== currentUserId &&
            !(m.receipts ?? []).some(
              (r) => r.user_id === currentUserId && Boolean(r.read_at)
            )
        )
        .map((m) => m.id);
      await messageService.markMessagesRead(
        activeConversation.id,
        currentUserId,
        unreadIncomingIds,
        settings?.show_read_receipts ?? true
      );
      showToast('Message request accepted. You can now chat freely.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to accept message request.',
        'error'
      );
    }
  };

  const handleDeclineRequest = async () => {
    if (!activeConversation) return;
    const isOutgoing = activeConversation.requested_by === currentUserId;
    try {
      await conversationService.declineRequest(activeConversation.id);
      setInfoOpen(false);
      navigate('/app', { replace: true });
      await loadConversations();
      showToast(
        isOutgoing ? 'Message request cancelled.' : 'Message request declined.',
        'info'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to decline message request.',
        'error'
      );
    }
  };

  const handleConfirmDeleteConversation = async () => {
    if (!conversationToDelete) return;
    setDeletingConv(true);
    try {
      const target = conversationToDelete;
      const targetDisplay = getConversationDisplay(target, currentUserId, contactsMap);

      if (target.type === 'direct') {
        // Direct chat: delete the whole chat for me only
        await conversationService.deleteDirectChatForMe(target.id, currentUserId);
      } else if (targetDisplay.isAdmin) {
        await conversationService.deleteConversation(target.id);
      } else {
        await conversationService.removeMember(target.id, currentUserId);
      }

      if (activeConversationId === target.id) {
        setMessages([]);
        setDrawerAttachments([]);
        navigate('/app', { replace: true });
      }
      setConversationToDelete(null);
      await loadConversations();
      showToast(
        target.type === 'direct'
          ? 'Chat deleted for you.'
          : targetDisplay.isAdmin
            ? 'Group deleted.'
            : 'You left the group.',
        'info'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not delete conversation.',
        'error'
      );
    } finally {
      setDeletingConv(false);
    }
  };

  const typingListMap = useMemo(() => {
    const out = new Map<string, string[]>();
    typingByConversation.forEach((userMap, convId) => {
      out.set(convId, Array.from(userMap.values()));
    });
    return out;
  }, [typingByConversation]);

  const activeTypingNames = activeConversationId
    ? typingListMap.get(activeConversationId) ?? []
    : [];

  const activeDisplay = activeConversation
    ? getConversationDisplay(activeConversation, currentUserId, contactsMap)
    : null;

  const handleStartActiveCall = (callType: 'audio' | 'video') => {
    if (!activeConversation || !activeDisplay) return;
    if (activeDisplay.isGroup) {
      const groupPeers: CallPeer[] = activeConversation.members
        .filter((m) => m.user_id !== currentUserId && Boolean(m.profile))
        .map((m) => ({
          id: m.profile!.id,
          full_name: m.profile!.full_name,
          username: m.profile!.username,
          avatar_url: m.profile!.avatar_url,
        }));
      if (groupPeers.length === 0) return;
      void startCall({
        conversationId: activeConversation.id,
        callType,
        isGroupCall: true,
        title: activeDisplay.title,
        peers: groupPeers,
      });
      return;
    }
    const peerProfile = activeDisplay.otherProfile;
    if (!peerProfile) return;
    void startCall({
      conversationId: activeConversation.id,
      callType,
      peer: {
        id: peerProfile.id,
        full_name: peerProfile.full_name,
        username: peerProfile.username,
        avatar_url: peerProfile.avatar_url,
      },
    });
  };

  const handleExportActiveChat = () => {
    if (!activeConversation || !activeDisplay) return;
    const exportable = messages.filter((m) => !m.deleted_at);
    if (exportable.length === 0) {
      showToast('No messages to export in this chat yet.', 'info');
      return;
    }
    const lines = [
      `BuzzChat Conversation Export — ${activeDisplay.title}`,
      `Exported on ${new Date().toLocaleString()}`,
      '----------------------------------------',
      ...exportable.map((m) => {
        const ts = new Date(m.created_at).toLocaleString();
        const sender = activeDisplay.isAnonymous
          ? getAnonymousMemberDisplay(
              activeConversation.members.find((mem) => mem.user_id === m.sender_id)
            ).alias
          : m.sender?.full_name || (m.sender_id === currentUserId ? 'You' : 'Member');
        const body =
          formatCallLogPreview(m.content) ||
          m.content ||
          (m.attachments && m.attachments.length > 0
            ? `[Attachment: ${m.attachments.map((a) => a.file_name).join(', ')}]`
            : '[Message]');
        return `[${ts}] ${sender}: ${body}`;
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName =
      activeDisplay.title.replace(/[^a-z0-9_-]+/gi, '_').slice(0, 40) || 'chat';
    a.href = url;
    a.download = `BuzzChat_${safeName}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Chat transcript exported.', 'success');
  };

  const handleReportActiveConversation = () => {
    if (!activeConversation || !activeDisplay) return;
    if (!activeDisplay.isGroup) {
      const peer = activeDisplay.otherProfile;
      if (!peer) return;
      setReportModalState({
        open: true,
        targetType: 'account',
        targetId: peer.id,
        targetLabel: `${peer.full_name} (@${peer.username})`,
      });
      return;
    }
    if (activeConversation.community_id) {
      setReportModalState({
        open: true,
        targetType: 'community',
        targetId: activeConversation.community_id,
        targetLabel: activeDisplay.title,
        communityId: activeConversation.community_id,
      });
      return;
    }
    const recentOtherMsg = [...messages]
      .reverse()
      .find((m) => !m.deleted_at && m.sender_id !== currentUserId);
    const latestMsg =
      recentOtherMsg ?? [...messages].reverse().find((m) => !m.deleted_at);
    if (latestMsg) {
      setReportModalState({
        open: true,
        targetType: 'message',
        targetId: latestMsg.id,
        targetLabel: `Group "${activeDisplay.title}"`,
      });
      return;
    }
    const otherAdmin =
      activeConversation.members.find(
        (m) => m.user_id !== currentUserId && m.role === 'admin'
      ) ?? activeConversation.members.find((m) => m.user_id !== currentUserId);
    if (otherAdmin) {
      setReportModalState({
        open: true,
        targetType: 'account',
        targetId: otherAdmin.user_id,
        targetLabel: `Group "${activeDisplay.title}"`,
      });
      return;
    }
    showToast('No other members or messages in this group to report.', 'info');
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--cf-canvas)] text-[var(--cf-ink)]">
      {/* Offline / Realtime Reconnecting Banner */}
      {(isOffline || realtimeStatus === 'reconnecting') && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 border-b border-[var(--cf-border)] bg-[var(--cf-danger-bg)] px-4 py-1.5 text-xs font-medium text-[var(--cf-danger)]"
        >
          <WifiOff className="h-3.5 w-3.5" />
          <span>
            {isOffline
              ? 'You appear offline. Reconnecting automatically when network returns.'
              : 'Realtime connection interrupted. Reconnecting and syncing messages...'}
          </span>
        </div>
      )}

      {/* Docked Live Buzz Room Mini-Bar (when user navigates away from Stage while still in a room) */}
      {activeRoom && !roomStageVisible && (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--cf-border)] bg-[var(--cf-rail)] px-4 py-2 text-xs text-[var(--cf-rail-ink)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
              LIVE
            </span>
            <span className="truncate font-semibold">{activeRoom.title}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveEventId(null);
                setRoomStageVisible(true);
                setActiveTab('calls');
                setShowRoomsInCalls(true);
                if (activeConversationId) navigate('/app/calls');
              }}
              className="rounded-md bg-[var(--cf-accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--cf-accent-ink)]"
            >
              Return to Stage
            </button>
            <button
              type="button"
              onClick={() => void handleLeaveRoom()}
              className="rounded-md border border-white/20 px-2.5 py-1 text-[11px] font-medium hover:bg-white/10"
            >
              Leave
            </button>
          </div>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Far-Left Desktop Rail */}
        <div className="hidden md:flex">
          <NavigationRail
            variant="rail"
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            totalUnread={totalUnread}
            hubUnread={hubUnread}
            notificationsUnread={unreadNotificationsCount}
            onOpenNotifications={() => setNotificationsOpen(true)}
            showModerationTab={canAccessModeration}
            profile={profile}
            onSignOutRequest={() => setConfirmSignOut(true)}
          />
        </div>

        {/* Left Sidebar Pane (expands full-width on Buzz/Moderation tabs, hidden on mobile when a chat or event is active) */}
        <aside
          aria-label={
            activeTab === 'buzz'
              ? 'Buzz timeline'
              : activeTab === 'moderation'
                ? 'Moderation dashboard'
                : activeTab === 'hub'
                  ? 'Hub sidebar'
                  : 'Workspace sidebar'
          }
          className={`${
            activeConversation || activeEvent || (activeRoom && roomStageVisible)
              ? 'hidden md:flex'
              : 'flex flex-1'
          } ${
            (activeTab === 'buzz' || activeTab === 'moderation') &&
            !activeConversation &&
            !activeEvent &&
            !(activeRoom && roomStageVisible)
              ? 'w-full flex-1'
              : 'w-full md:flex-none md:w-80 lg:w-[340px] shrink-0 md:border-r border-[var(--cf-border)]'
          } flex-col min-h-0`}
        >
          <div className="min-h-0 flex-1 flex flex-col">
            {activeTab === 'chats' &&
              (findPeopleOpen ? (
                <SearchPane
                  currentUserId={currentUserId}
                  initialQuery={findPeopleQuery}
                  conversations={conversations}
                  onlineUserIds={onlineUserIds}
                  onStartDirectChat={handleStartDirectChat}
                  onOpenConversation={handleSelectConversation}
                  onOpenShareHandle={() => setShareHandleOpen(true)}
                  onBack={() => setFindPeopleOpen(false)}
                  onInspectProfile={(p) => {
                    setInspectedProfile(p);
                    setInfoOpen(true);
                    if (activeConversationId) navigate('/app');
                  }}
                />
              ) : (
                <ConversationListPane
                  viewMode={chatViewMode}
                  onChangeViewMode={(next) => {
                    if (chatViewMode === 'locked' && next !== 'locked') {
                      setLockedUnlocked(false);
                    }
                    setChatViewMode(next);
                  }}
                  onRequestOpenLocked={handleRequestOpenLocked}
                  onRelockChats={handleRelockChats}
                  conversations={conversations}
                  chatLists={chatLists}
                  blockedUserIds={blockedUserIds}
                  contactsMap={contactsMap}
                  currentUserId={currentUserId}
                  activeConversationId={activeConversationId}
                  onlineUserIds={onlineUserIds}
                  typingByConversation={typingListMap}
                  loading={loadingConversations}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  messageSearchResults={messageSearchResults}
                  searchingMessages={searchingMessages}
                  onSelectConversation={handleSelectConversation}
                  onStartDirectChat={handleStartDirectChat}
                  onInspectProfile={(p) => {
                    setInspectedProfile(p);
                    setInfoOpen(true);
                    if (activeConversationId) navigate('/app');
                  }}
                  onOpenTab={(targetTab) => handleSelectTab(targetTab)}
                  onOpenFindPeople={() => {
                    setFindPeopleQuery('');
                    setFindPeopleOpen(true);
                  }}
                  notificationsUnread={unreadNotificationsCount}
                  onOpenNotifications={() => setNotificationsOpen(true)}
                  onOpenInfo={(convId) => {
                    handleSelectConversation(convId);
                    setInfoOpen(true);
                  }}
                  onNewChat={() => setNewChatOpen(true)}
                  onTogglePin={handleTogglePin}
                  onToggleFavorite={handleToggleFavorite}
                  onOpenAddToList={setConversationForList}
                  onToggleMute={handleToggleMute}
                  onToggleArchive={handleToggleArchive}
                  onToggleLock={handleToggleLock}
                  onRequestClearChat={setConversationToClear}
                  onToggleBlockUser={(uid, name, blocked) =>
                    void handleToggleBlockUser(uid, name, blocked)
                  }
                  onRequestDeleteConversation={setConversationToDelete}
                />
              ))}

            {activeTab === 'hub' && (
              <HubPane
                conversations={conversations}
                communities={communities}
                events={events}
                eventsMissingTable={eventsMissingTable}
                loading={loadingConversations}
                loadingEvents={loadingEvents}
                activeConversationId={activeConversationId}
                activeEventId={activeEventId}
                contactsMap={contactsMap}
                currentUserId={currentUserId}
                initialFilter={hubFilter}
                onSelectConversation={(convId) => {
                  setInspectedProfile(null);
                  setActiveEventId(null);
                  navigate(`/app/hub/${convId}`);
                }}
                onSelectEvent={(eventId) => {
                  setInspectedProfile(null);
                  setActiveEventId(eventId);
                  if (activeConversationId) navigate('/app/hub');
                }}
                onOpenNewSpace={(kind, community) =>
                  setNewGroupModal({
                    open: true,
                    kind,
                    community: community ?? null,
                  })
                }
                onOpenNewCommunity={() => setNewCommunityOpen(true)}
                onOpenCreateEvent={(communityId) =>
                  setCreateEventModal({
                    open: true,
                    communityId: communityId ?? null,
                  })
                }
              />
            )}

            {activeTab === 'buzz' && (
              <BuzzPane
                currentUserId={currentUserId}
                currentProfile={profile}
                isPrivateAccount={settings?.is_private_account ?? false}
                conversations={conversations}
                chatLists={chatLists}
                contactsMap={contactsMap}
                onReplyToStatus={handleReplyToStatus}
                onShareBuzzToConversation={handleShareBuzzToConversation}
                onOpenUserSearch={(uname) => {
                  setActiveTab('chats');
                  setFindPeopleQuery(uname);
                  setFindPeopleOpen(true);
                  navigate('/app');
                }}
                onStartDirectChat={handleStartDirectChat}
              />
            )}

            {activeTab === 'calls' && (
              <CallsPane
                currentUserId={currentUserId}
                conversations={conversations}
                rooms={rooms}
                roomsMissingTable={roomsMissingTable}
                loadingRooms={loadingRooms}
                activeRoomId={activeRoomId}
                initialShowRooms={showRoomsInCalls}
                contactsMap={contactsMap}
                onlineUserIds={onlineUserIds}
                inCall={Boolean(callSession)}
                onOpenConversation={handleSelectConversation}
                onJoinRoom={handleJoinRoom}
                onOpenCreateRoom={() => setCreateRoomOpen(true)}
                onStartCall={({ conversation, callType }) => {
                  const disp = getConversationDisplay(
                    conversation,
                    currentUserId,
                    contactsMap
                  );
                  if (disp.isGroup) {
                    const groupPeers: CallPeer[] = conversation.members
                      .filter((m) => m.user_id !== currentUserId && Boolean(m.profile))
                      .map((m) => ({
                        id: m.profile!.id,
                        full_name: m.profile!.full_name,
                        username: m.profile!.username,
                        avatar_url: m.profile!.avatar_url,
                      }));
                    if (groupPeers.length === 0) return;
                    void startCall({
                      conversationId: conversation.id,
                      callType,
                      isGroupCall: true,
                      title: disp.title,
                      peers: groupPeers,
                    });
                    return;
                  }
                  if (!disp.otherProfile) return;
                  void startCall({
                    conversationId: conversation.id,
                    callType,
                    peer: {
                      id: disp.otherProfile.id,
                      full_name: disp.otherProfile.full_name,
                      username: disp.otherProfile.username,
                      avatar_url: disp.otherProfile.avatar_url,
                    },
                  });
                }}
                onSendScheduledInvite={async ({
                  conversationId,
                  title,
                  callType,
                  scheduledFor,
                }) => {
                  const formatted = new Date(scheduledFor).toLocaleString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  await messageService.sendMessage({
                    id: crypto.randomUUID(),
                    conversationId,
                    senderId: currentUserId,
                    content: `📅 Scheduled ${
                      callType === 'video' ? 'Video' : 'Voice'
                    } Call: "${title}" on ${formatted}`,
                    messageType: 'text',
                  });
                  await loadConversations();
                }}
              />
            )}

            {activeTab === 'moderation' && (
              <ModerationPane
                currentProfile={profile}
                isCommunityModerator={isCommunityModerator}
              />
            )}

            {activeTab === 'profile' && (
              <ProfilePane
                initialSection={initialProfileSection}
                onSignOutRequest={() => setConfirmSignOut(true)}
                onOpenShareHandle={() => setShareHandleOpen(true)}
                onOpenArchived={() => {
                  setActiveTab('chats');
                  setChatViewMode('archived');
                  navigate('/app/archived');
                }}
                onRefreshConversations={loadConversations}
                blockedUsers={blockedUsers}
                onUnblockUser={(blockedId, name) =>
                  handleToggleBlockUser(blockedId, name, true)
                }
                onOpenChangeLockPin={() =>
                  setPinModalState({
                    mode: 'setup',
                    subtitle: settings?.chat_lock_pin_hash
                      ? 'Choose a new 4–6 digit PIN for your locked chats.'
                      : 'Create a 4–6 digit PIN to protect locked chats.',
                  })
                }
              />
            )}
          </div>

          {/* Mobile Bottom Nav (only when sidebar is visible) */}
          <div className="md:hidden">
            <NavigationRail
              variant="bottom"
              activeTab={activeTab}
              onSelectTab={handleSelectTab}
              totalUnread={totalUnread}
              hubUnread={hubUnread}
              notificationsUnread={unreadNotificationsCount}
              onOpenNotifications={() => setNotificationsOpen(true)}
              showModerationTab={canAccessModeration}
              profile={profile}
              onSignOutRequest={() => setConfirmSignOut(true)}
            />
          </div>
        </aside>

        {/* Center Conversation, Event, or Live Room Stage Panel */}
        <main
          className={`${
            activeConversation || activeEvent || (activeRoom && roomStageVisible)
              ? 'flex'
              : activeTab === 'buzz' || activeTab === 'moderation'
                ? 'hidden'
                : 'hidden md:flex'
          } min-h-0 min-w-0 flex-1 flex-col bg-[var(--cf-canvas)]`}
        >
          {activeConversation ? (
            <ConversationPanel
              conversation={activeConversation}
              messages={messages}
              pinnedMessages={pinnedMessages}
              loadingMessages={loadingMessages}
              isThreadLoaded={loadedConversationId === activeConversation.id && !loadingMessages}
              unreadDividerInfo={unreadDividerInfo}
              contactsMap={contactsMap}
              currentUserId={currentUserId}
              currentUserUsername={profile?.username}
              onlineUserIds={onlineUserIds}
              typingNames={activeTypingNames}
              enterToSend={settings?.enter_to_send ?? true}
              showReadReceipts={settings?.show_read_receipts ?? true}
              showDeletedNotice={settings?.show_deleted_notice ?? true}
              infoOpen={infoOpen}
              openSearchSignal={inChatSearchSignal}
              jumpTargetMessageId={jumpTargetMessageId}
              onClearJumpTarget={() => setJumpTargetMessageId(null)}
              onBackMobile={() =>
                navigate(activeTab === 'hub' ? '/app/hub' : '/app')
              }
              onToggleInfo={() => {
                setInfoDrawerTab('overview');
                setInfoOpen((prev) => !prev);
              }}
              onOpenMedia={() => {
                setInfoDrawerTab('media');
                setInfoOpen(true);
              }}
              onToggleMute={() =>
                void handleToggleMute(
                  activeConversation.id,
                  activeDisplay?.myMembership?.is_muted ?? false
                )
              }
              onToggleFavorite={() =>
                void handleToggleFavorite(
                  activeConversation.id,
                  activeDisplay?.myMembership?.is_favorite ?? false
                )
              }
              onToggleLock={() =>
                void handleToggleLock(
                  activeConversation.id,
                  activeDisplay?.myMembership?.is_locked ?? false
                )
              }
              onOpenAddToList={() => setConversationForList(activeConversation)}
              onRequestClearChat={() => setConversationToClear(activeConversation)}
              onExportChat={handleExportActiveChat}
              onReportConversation={handleReportActiveConversation}
              onToggleBlockUser={
                !activeDisplay?.isGroup && activeDisplay?.otherProfile
                  ? () => {
                      const peer = activeDisplay.otherProfile!;
                      void handleToggleBlockUser(
                        peer.id,
                        activeDisplay.title,
                        blockedUserIds.has(peer.id)
                      );
                    }
                  : undefined
              }
              onRequestDeleteConversation={() =>
                setConversationToDelete(activeConversation)
              }
              onTyping={handleTyping}
              onSendMessage={handleSendMessage}
              onCreatePoll={handleCreatePoll}
              onVotePoll={handleVotePoll}
              onClosePoll={handleClosePoll}
              onTogglePinMessage={handleTogglePinMessage}
              onRequestForward={setMessageToForward}
              onUpdateAnonymousIdentity={handleUpdateAnonymousIdentity}
              onEditMessage={handleEditMessage}
              onRetryFailedMessage={(msg) => void handleRetryFailedMessage(msg)}
              onDismissFailedMessage={handleDismissFailedMessage}
              onReportMessage={(msg) =>
                setReportModalState({
                  open: true,
                  targetType: 'message',
                  targetId: msg.id,
                  targetLabel: msg.content
                    ? `"${msg.content.slice(0, 60)}"`
                    : 'Message attachment',
                  communityId: activeConversation.community_id ?? null,
                })
              }
              onDeleteMessageForMe={handleDeleteMessageForMe}
              onDeleteMessageForEveryone={handleDeleteMessageForEveryone}
              onToggleReaction={handleToggleReaction}
              onOpenAttachment={(attachment, msg) =>
                setLightboxState({
                  attachment,
                  senderName: activeDisplay?.isAnonymous
                    ? getAnonymousMemberDisplay(
                        activeConversation.members.find(
                          (m) => m.user_id === msg.sender_id
                        )
                      ).alias
                    : msg.sender?.full_name,
                })
              }
              onAcceptRequest={handleAcceptRequest}
              onDeclineRequest={handleDeclineRequest}
              inCall={Boolean(callSession)}
              isBlockedByMe={Boolean(
                !activeDisplay?.isGroup &&
                  activeDisplay?.otherProfile &&
                  blockedUserIds.has(activeDisplay.otherProfile.id)
              )}
              onUnblockUser={() => {
                const peer = activeDisplay?.otherProfile;
                if (!peer) return;
                void handleToggleBlockUser(peer.id, activeDisplay.title, true);
              }}
              onStartCall={handleStartActiveCall}
            />
          ) : activeRoom && roomStageVisible ? (
            <RoomStagePanel
              room={activeRoom}
              currentUserId={currentUserId}
              onBackMobile={() => setRoomStageVisible(false)}
              onLeaveRoom={handleLeaveRoom}
              onRefreshRooms={loadRooms}
              onReportParticipant={(uid, label) =>
                setReportModalState({
                  open: true,
                  targetType: 'account',
                  targetId: uid,
                  targetLabel: label,
                })
              }
            />
          ) : activeEvent ? (
            <EventDetailPanel
              event={activeEvent}
              allEvents={events}
              currentUserId={currentUserId}
              contacts={contacts}
              onBackMobile={() => setActiveEventId(null)}
              onRefreshEvents={loadEvents}
              onSelectEvent={(eventId) => setActiveEventId(eventId)}
              onLaunchOrJoinRoom={handleLaunchOrJoinEventRoom}
              onOpenConversation={async (conversationId) => {
                await loadConversations();
                setActiveEventId(null);
                setActiveTab('chats');
                navigate(`/app/chats/${conversationId}`);
              }}
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
              <BuzzChatMark size={52} className="mb-4" />
              <h2 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)] text-balance">
                Welcome to BuzzChat
              </h2>
              <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-[var(--cf-muted)]">
                Feel the buzz, join the chat. Select a conversation from the sidebar, start a new direct thread, or organize a group space.
              </p>
              <button
                type="button"
                onClick={() => setNewChatOpen(true)}
                className="mt-5 whitespace-nowrap shrink-0 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-sm font-medium text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cf-accent)]"
              >
                Start a Conversation
              </button>
            </div>
          )}
        </main>

        {/* Collapsible Right Information Panel */}
        {infoOpen && (activeConversation || inspectedProfile) && (
          <div
            onClick={() => {
              setInfoOpen(false);
              setInspectedProfile(null);
            }}
            className="fixed inset-0 z-40 flex justify-end bg-black/35 lg:static lg:z-auto lg:bg-transparent"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="h-full w-full sm:max-w-sm lg:w-80"
            >
              <InfoDrawer
                open={infoOpen}
                initialTab={infoDrawerTab}
                conversation={activeConversation}
                conversations={conversations}
                messages={messages}
                inspectedProfile={inspectedProfile}
                attachments={drawerAttachments}
                contactsMap={contactsMap}
                currentUserId={currentUserId}
                onlineUserIds={onlineUserIds}
                isBlockedByMe={Boolean(
                  !activeDisplay?.isGroup &&
                    activeDisplay?.otherProfile &&
                    blockedUserIds.has(activeDisplay.otherProfile.id)
                )}
                inCall={Boolean(callSession)}
                onClose={() => {
                  setInfoOpen(false);
                  setInspectedProfile(null);
                }}
                onRefreshConversations={loadConversations}
                onOpenAttachment={(attachment) =>
                  setLightboxState({ attachment })
                }
                onStartDirectChat={handleStartDirectChat}
                onSelectConversation={(convId) => {
                  setInfoOpen(false);
                  handleSelectConversation(convId);
                }}
                onCreateGroupWithContact={() => {
                  setInfoOpen(false);
                  setNewGroupModal({
                    open: true,
                    kind: 'standard',
                    community: null,
                  });
                }}
                onStartCall={handleStartActiveCall}
                onTriggerInChatSearch={() => {
                  setInfoOpen(false);
                  setInChatSearchSignal((n) => n + 1);
                }}
                onToggleMute={
                  activeConversation
                    ? () =>
                        void handleToggleMute(
                          activeConversation.id,
                          activeDisplay?.myMembership?.is_muted ?? false
                        )
                    : undefined
                }
                onTogglePin={
                  activeConversation
                    ? () =>
                        void handleTogglePin(
                          activeConversation.id,
                          activeDisplay?.myMembership?.is_pinned ?? false
                        )
                    : undefined
                }
                onToggleFavorite={
                  activeConversation
                    ? () =>
                        void handleToggleFavorite(
                          activeConversation.id,
                          activeDisplay?.myMembership?.is_favorite ?? false
                        )
                    : undefined
                }
                onToggleLock={
                  activeConversation
                    ? () =>
                        void handleToggleLock(
                          activeConversation.id,
                          activeDisplay?.myMembership?.is_locked ?? false
                        )
                    : undefined
                }
                onOpenAddToList={
                  activeConversation
                    ? () => setConversationForList(activeConversation)
                    : undefined
                }
                onExportChat={handleExportActiveChat}
                onRequestClearChat={
                  activeConversation
                    ? () => setConversationToClear(activeConversation)
                    : undefined
                }
                onToggleBlockUser={
                  !activeDisplay?.isGroup && activeDisplay?.otherProfile
                    ? () => {
                        const peer = activeDisplay.otherProfile!;
                        void handleToggleBlockUser(
                          peer.id,
                          activeDisplay.title,
                          blockedUserIds.has(peer.id)
                        );
                      }
                    : undefined
                }
                onReportConversation={handleReportActiveConversation}
                onLeftOrDeletedConversation={() => {
                  setInfoOpen(false);
                  navigate('/app', { replace: true });
                  void loadConversations();
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <CallModal
        session={callSession}
        localStream={localStream}
        remoteParticipants={remoteParticipants}
        availableUsers={availableUsersForCall}
        isMuted={callMuted}
        isCameraOff={callCameraOff}
        facingMode={callFacingMode}
        flippingCamera={flippingCamera}
        formattedDuration={callDuration}
        onAccept={acceptIncomingCall}
        onDecline={declineIncomingCall}
        onEnd={endCall}
        onToggleMute={toggleCallMute}
        onToggleCamera={toggleCallCamera}
        onFlipCamera={flipCamera}
        onAddParticipant={addParticipantToCall}
      />

      <MediaLightbox
        attachment={lightboxState?.attachment ?? null}
        senderName={lightboxState?.senderName}
        onClose={() => setLightboxState(null)}
      />

      <ForwardMessageModal
        open={Boolean(messageToForward)}
        message={messageToForward}
        conversations={conversations}
        contactsMap={contactsMap}
        currentUserId={currentUserId}
        blockedUserIds={blockedUserIds}
        onClose={() => setMessageToForward(null)}
        onConfirmForward={handleConfirmForward}
      />

      <ShareHandleModal
        open={shareHandleOpen}
        profile={profile}
        onClose={() => setShareHandleOpen(false)}
      />

      <NewChatModal
        open={newChatOpen}
        currentUserId={currentUserId}
        contacts={contacts}
        onlineUserIds={onlineUserIds}
        onClose={() => setNewChatOpen(false)}
        onSelectUser={handleStartDirectChat}
        onOpenShareHandle={() => setShareHandleOpen(true)}
      />

      <NewGroupModal
        open={newGroupModal.open}
        initialKind={newGroupModal.kind}
        communityId={newGroupModal.community?.id ?? null}
        communityName={newGroupModal.community?.name ?? null}
        currentUserId={currentUserId}
        contacts={contacts}
        onClose={() =>
          setNewGroupModal((prev) => ({ ...prev, open: false }))
        }
        onCreateGroup={handleCreateGroup}
      />

      <CreateCommunityModal
        open={newCommunityOpen}
        currentUserId={currentUserId}
        contacts={contacts}
        adminGroups={adminGroups}
        onClose={() => setNewCommunityOpen(false)}
        onCreateCommunity={handleCreateCommunity}
      />

      <ChatListsModal
        open={Boolean(conversationForList)}
        conversationId={conversationForList?.id ?? null}
        conversationTitle={
          conversationForList
            ? getConversationDisplay(conversationForList, currentUserId, contactsMap).title
            : ''
        }
        chatLists={chatLists}
        onToggleInList={handleToggleConversationInList}
        onCreateList={handleCreateChatList}
        onDeleteList={handleDeleteChatList}
        onClose={() => setConversationForList(null)}
      />

      <ChatLockPinModal
        open={Boolean(pinModalState)}
        mode={pinModalState?.mode ?? 'unlock'}
        expectedPinHash={settings?.chat_lock_pin_hash}
        subtitle={pinModalState?.subtitle}
        onClose={() => setPinModalState(null)}
        onSuccess={async (newPinHash) => {
          const pending = pinModalState;
          if (!pending) return;
          if (pending.mode === 'setup' && newPinHash) {
            await updateUserSettings({ chat_lock_pin_hash: newPinHash });
            showToast('Chat Lock PIN saved.', 'success');
            if (pending.pendingLockConvId) {
              await applyLockChange(pending.pendingLockConvId, true);
            }
          } else {
            setLockedUnlocked(true);
            setChatViewMode('locked');
          }
          setPinModalState(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(conversationToClear)}
        title="Clear chat"
        description="Clear all messages in this chat for you? The other person will still keep their messages."
        confirmLabel="Clear Chat"
        destructive
        loading={clearingChat}
        onConfirm={handleConfirmClearChat}
        onCancel={() => setConversationToClear(null)}
      />

      <ConfirmDialog
        open={Boolean(conversationToDelete)}
        title={
          conversationToDelete?.type === 'group'
            ? getConversationDisplay(conversationToDelete, currentUserId, contactsMap).isAdmin
              ? 'Delete group conversation'
              : 'Exit group'
            : 'Delete chat'
        }
        description={
          conversationToDelete?.type === 'group'
            ? getConversationDisplay(conversationToDelete, currentUserId, contactsMap).isAdmin
              ? 'This permanently deletes the group and all shared messages for every member.'
              : 'Leave this group? You will stop receiving messages from it unless re-invited.'
            : 'Delete this chat and its message history for you? The other person will still keep their copy.'
        }
        confirmLabel={
          conversationToDelete?.type === 'group'
            ? getConversationDisplay(conversationToDelete, currentUserId, contactsMap).isAdmin
              ? 'Delete Group'
              : 'Exit Group'
            : 'Delete Chat'
        }
        destructive
        loading={deletingConv}
        onConfirm={handleConfirmDeleteConversation}
        onCancel={() => setConversationToDelete(null)}
      />

      <NotificationDrawer
        open={notificationsOpen}
        notifications={notifications}
        loading={notificationsLoading}
        missingTable={notificationsMissingTable}
        onClose={() => setNotificationsOpen(false)}
        onSelectNotification={(notif) => {
          setNotificationsOpen(false);
          if (notif.conversation_id) {
            handleSelectConversation(notif.conversation_id);
          } else if (notif.type === 'event_invite') {
            setActiveTab('hub');
            setHubFilter('events');
            if (notif.entity_id) setActiveEventId(notif.entity_id);
            navigate('/app/hub');
          } else if (notif.type === 'support_feedback' && canAccessModeration) {
            setActiveTab('moderation');
            navigate('/app/moderation');
          } else if (
            notif.type === 'moderation_warning' ||
            notif.type === 'support_reply'
          ) {
            setActiveTab('profile');
            navigate('/app/settings');
          }
        }}
        onMarkRead={async (id) => {
          await notificationService.markRead(id);
          setNotifications((prev) =>
            prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
          );
        }}
        onMarkAllRead={async () => {
          await notificationService.markAllRead(currentUserId);
          setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
        }}
        onDelete={async (id) => {
          await notificationService.deleteNotification(id);
          setNotifications((prev) => prev.filter((n) => n.id !== id));
        }}
      />

      <CreateBuzzEventModal
        open={createEventModal.open}
        communities={communities}
        contacts={contacts}
        defaultCommunityId={createEventModal.communityId}
        onClose={() => setCreateEventModal({ open: false, communityId: null })}
        onCreate={handleCreateEvent}
      />

      <CreateRoomModal
        open={createRoomOpen}
        communities={communities}
        contacts={contacts}
        onClose={() => setCreateRoomOpen(false)}
        onCreate={handleCreateRoom}
      />

      {reportModalState && (
        <ReportModal
          open={reportModalState.open}
          targetType={reportModalState.targetType}
          targetId={reportModalState.targetId}
          targetLabel={reportModalState.targetLabel}
          communityId={reportModalState.communityId}
          onClose={() => setReportModalState(null)}
        />
      )}

      <ConfirmDialog
        open={confirmSignOut}
        title="Sign out"
        description="Sign out of BuzzChat on this browser?"
        confirmLabel="Sign Out"
        onConfirm={async () => {
          setConfirmSignOut(false);
          await signOut();
          navigate('/login', { replace: true });
        }}
        onCancel={() => setConfirmSignOut(false)}
      />
    </div>
  );
};
