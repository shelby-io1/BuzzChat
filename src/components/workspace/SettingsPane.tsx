import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  AtSign,
  Ban,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  Info,
  LifeBuoy,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Monitor,
  Moon,
  Palette,
  QrCode,
  Send,
  Share2,
  Shield,
  ShieldAlert,
  Shuffle,
  Sun,
  Trash2,
  UserPlus,
  Volume2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { authService } from '../../services/authService';
import { feedbackService } from '../../services/feedbackService';
import { sessionService } from '../../services/sessionService';
import { formatConversationDate } from '../../utils/formatters';
import { Avatar } from '../ui/Avatar';
import { BuzzChatMark } from '../ui/BuzzChatLogo';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CustomThemeEditor } from './CustomThemeEditor';
import { SecuritySettingsPanel } from './SecuritySettingsPanel';
import {
  ANONYMOUS_COLORS,
  ANONYMOUS_EMOJIS,
  encodeAnonymousAvatar,
  generateSecretStatusName,
  parseAnonymousAvatar,
} from '../../utils/anonymousHelpers';
import type {
  CustomThemeConfig,
  FeedbackCategory,
  PrivacyScope,
  StatusAudience,
  ThemePreference,
  UserBlock,
  UserFeedback,
} from '../../types/chat';

type SettingsSection =
  | 'account'
  | 'security'
  | 'privacy'
  | 'chats'
  | 'appearance'
  | 'notifications'
  | 'help'
  | 'invite';

type ChatFontSize = 'small' | 'default' | 'large';

const FONT_SIZE_KEY = 'buzzchat_msg_font_size';

const FONT_SIZE_PX: Record<ChatFontSize, string> = {
  small: '13px',
  default: '14.5px',
  large: '16.5px',
};

const HELP_FAQS: Array<{ id: string; q: string; a: string }> = [
  {
    id: 'requests',
    q: 'How do Message Requests work?',
    a: 'When someone new starts a chat with you, their thread lands in your Requests tab. They can send 1 introductory message until you tap Accept. Read receipts stay hidden until you accept.',
  },
  {
    id: 'ticks',
    q: 'What do the message ticks mean?',
    a: 'A single tick means your message was sent. Double grey ticks mean it was delivered to the recipient. Double blue ticks mean they have read it (when read receipts are enabled).',
  },
  {
    id: 'themes',
    q: 'How are Custom Themes saved?',
    a: 'Your Custom Theme and chat wallpaper are saved directly to your BuzzChat account. Signing out restores the default Light/Dark login screen, and your custom theme reloads automatically when you sign back in.',
  },
  {
    id: 'calls',
    q: 'How do voice & video calls work?',
    a: 'Open any accepted direct chat and tap the Phone or Video button in the top bar. BuzzChat connects calls peer-to-peer with WebRTC, and you can mute, toggle video, or flip front/back cameras mid-call.',
  },
];

function readSavedFontSize(): ChatFontSize {
  try {
    const val = localStorage.getItem(FONT_SIZE_KEY);
    if (val === 'small' || val === 'default' || val === 'large') return val;
  } catch {
    // Ignore storage errors
  }
  return 'default';
}

function playPreviewChime() {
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
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.17);
    window.setTimeout(() => void ctx.close(), 250);
  } catch {
    // Ignore audio context failure
  }
}

interface SettingsPaneProps {
  onSignOutRequest?: () => void;
  onOpenShareHandle?: () => void;
  onOpenArchived?: () => void;
  onRefreshConversations?: () => Promise<void>;
  blockedUsers?: UserBlock[];
  onUnblockUser?: (blockedId: string, name: string) => Promise<void>;
  onOpenChangeLockPin?: () => void;
  embedded?: boolean;
}

export const SettingsPane: React.FC<SettingsPaneProps> = ({
  onSignOutRequest,
  onOpenShareHandle,
  onOpenArchived,
  onRefreshConversations,
  blockedUsers = [],
  onUnblockUser,
  onOpenChangeLockPin,
  embedded = false,
}) => {
  const { user, profile, settings, updateUserSettings } = useAuth();
  const { preference, customTheme, setThemePreference } = useTheme();
  const { showToast } = useToast();

  const [activeSection, setActiveSection] = useState<SettingsSection | null>(null);

  // Account state
  const [currentPasswordForPw, setCurrentPasswordForPw] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [newEmailDraft, setNewEmailDraft] = useState('');
  const [currentPasswordForEmail, setCurrentPasswordForEmail] = useState('');
  const [updatingEmail, setUpdatingEmail] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [confirmDeleteAccountOpen, setConfirmDeleteAccountOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [copiedAccountHandle, setCopiedAccountHandle] = useState(false);

  // Privacy section unified draft state (applied when Save Privacy Settings is pressed)
  const [privacyDraft, setPrivacyDraft] = useState(() => ({
    is_private_account: settings?.is_private_account ?? false,
    show_online_status: settings?.show_online_status ?? true,
    show_last_seen: settings?.show_last_seen ?? true,
    show_read_receipts: settings?.show_read_receipts ?? true,
    show_typing_indicators: settings?.show_typing_indicators ?? true,
    who_can_message: (settings?.who_can_message ?? 'everyone') as PrivacyScope,
    who_can_add_to_groups: (settings?.who_can_add_to_groups ?? 'everyone') as PrivacyScope,
    status_audience: (settings?.status_audience ?? 'public') as StatusAudience,
    allow_anonymous_status_views: settings?.allow_anonymous_status_views ?? true,
    anonymous_status_viewing: settings?.anonymous_status_viewing ?? false,
    allow_search_by_name: settings?.allow_search_by_name ?? false,
    show_deleted_notice: settings?.show_deleted_notice ?? true,
    show_forwarded_label: settings?.show_forwarded_label ?? true,
  }));
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [savedPrivacySnapshot, setSavedPrivacySnapshot] = useState<{
    is_private_account: boolean;
    show_online_status: boolean;
    show_read_receipts: boolean;
    allow_anonymous_status_views: boolean;
    anonymous_status_viewing: boolean;
    allow_search_by_name: boolean;
    show_deleted_notice: boolean;
    show_forwarded_label: boolean;
    secretName: string;
    secretEmoji: string;
    secretColor: string;
  } | null>(null);

  // Chats state
  const [chatFontSize, setChatFontSize] = useState<ChatFontSize>(readSavedFontSize);

  // Notifications state
  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );

  // Help & Feedback state (persisted in Supabase public.user_feedback)
  const [openFaqId, setOpenFaqId] = useState<string | null>(HELP_FAQS[0].id);
  const [feedbackCategory, setFeedbackCategory] =
    useState<FeedbackCategory>('help');
  const [feedbackSubject, setFeedbackSubject] = useState('');
  const [feedbackText, setFeedbackText] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [feedbackMissingTable, setFeedbackMissingTable] = useState(false);
  const [feedbackHistory, setFeedbackHistory] = useState<UserFeedback[]>([]);

  // Anonymous Status Secret Identity state
  const [secretName, setSecretName] = useState(
    () => settings?.anonymous_status_name?.trim() || 'Silent Fox'
  );
  const [secretEmoji, setSecretEmoji] = useState(
    () =>
      parseAnonymousAvatar(
        settings?.anonymous_status_avatar,
        settings?.anonymous_status_name || user?.id || 'Silent Fox'
      ).emoji
  );
  const [secretColor, setSecretColor] = useState(
    () =>
      parseAnonymousAvatar(
        settings?.anonymous_status_avatar,
        settings?.anonymous_status_name || user?.id || 'Silent Fox'
      ).color
  );

  const syncPrivacyDraftFromSettings = () => {
    setPrivacyDraft({
      is_private_account: settings?.is_private_account ?? false,
      show_online_status: settings?.show_online_status ?? true,
      show_last_seen: settings?.show_last_seen ?? true,
      show_read_receipts: settings?.show_read_receipts ?? true,
      show_typing_indicators: settings?.show_typing_indicators ?? true,
      who_can_message: (settings?.who_can_message ?? 'everyone') as PrivacyScope,
      who_can_add_to_groups: (settings?.who_can_add_to_groups ?? 'everyone') as PrivacyScope,
      status_audience: (settings?.status_audience ?? 'public') as StatusAudience,
      allow_anonymous_status_views: settings?.allow_anonymous_status_views ?? true,
      anonymous_status_viewing: settings?.anonymous_status_viewing ?? false,
      allow_search_by_name: settings?.allow_search_by_name ?? false,
      show_deleted_notice: settings?.show_deleted_notice ?? true,
      show_forwarded_label: settings?.show_forwarded_label ?? true,
    });
    const savedName = settings?.anonymous_status_name?.trim() || 'Silent Fox';
    setSecretName(savedName);
    const parsed = parseAnonymousAvatar(
      settings?.anonymous_status_avatar,
      savedName || user?.id || 'Silent Fox'
    );
    setSecretEmoji(parsed.emoji);
    setSecretColor(parsed.color);
  };

  useEffect(() => {
    syncPrivacyDraftFromSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings?.is_private_account,
    settings?.show_online_status,
    settings?.show_read_receipts,
    settings?.allow_anonymous_status_views,
    settings?.anonymous_status_viewing,
    settings?.allow_search_by_name,
    settings?.show_deleted_notice,
    settings?.show_forwarded_label,
    settings?.anonymous_status_name,
    settings?.anonymous_status_avatar,
  ]);

  const savedDefaultAvatar = useMemo(() => {
    const savedName = settings?.anonymous_status_name?.trim() || 'Silent Fox';
    const parsed = parseAnonymousAvatar(
      settings?.anonymous_status_avatar,
      savedName || user?.id || 'Silent Fox'
    );
    return encodeAnonymousAvatar(parsed.emoji, parsed.color);
  }, [settings?.anonymous_status_avatar, settings?.anonymous_status_name, user?.id]);

  const hasPrivacyChanges = useMemo(() => {
    const currentAvatar = encodeAnonymousAvatar(secretEmoji, secretColor);
    return (
      privacyDraft.is_private_account !== (settings?.is_private_account ?? false) ||
      privacyDraft.show_online_status !== (settings?.show_online_status ?? true) ||
      privacyDraft.show_last_seen !== (settings?.show_last_seen ?? true) ||
      privacyDraft.show_read_receipts !== (settings?.show_read_receipts ?? true) ||
      privacyDraft.show_typing_indicators !== (settings?.show_typing_indicators ?? true) ||
      privacyDraft.who_can_message !== (settings?.who_can_message ?? 'everyone') ||
      privacyDraft.who_can_add_to_groups !== (settings?.who_can_add_to_groups ?? 'everyone') ||
      privacyDraft.status_audience !== (settings?.status_audience ?? 'public') ||
      privacyDraft.allow_anonymous_status_views !==
        (settings?.allow_anonymous_status_views ?? true) ||
      privacyDraft.anonymous_status_viewing !==
        (settings?.anonymous_status_viewing ?? false) ||
      privacyDraft.allow_search_by_name !== (settings?.allow_search_by_name ?? false) ||
      privacyDraft.show_deleted_notice !== (settings?.show_deleted_notice ?? true) ||
      privacyDraft.show_forwarded_label !== (settings?.show_forwarded_label ?? true) ||
      secretName.trim() !== (settings?.anonymous_status_name?.trim() || 'Silent Fox') ||
      currentAvatar !== savedDefaultAvatar
    );
  }, [privacyDraft, settings, secretName, secretEmoji, secretColor, savedDefaultAvatar]);

  // Invite a friend state
  const [copiedInvite, setCopiedInvite] = useState<'link' | 'handle' | null>(null);

  const inviteUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    if (profile?.username) {
      return `${window.location.origin}/app/search?u=${encodeURIComponent(
        profile.username
      )}`;
    }
    return window.location.origin;
  }, [profile?.username]);

  const inviteText = useMemo(() => {
    if (profile?.username) {
      return `Join me on BuzzChat! Find me using @${profile.username} or open my invite link: ${inviteUrl}`;
    }
    return `Join me on BuzzChat: ${inviteUrl}`;
  }, [profile?.username, inviteUrl]);

  const handleThemeChange = async (next: ThemePreference) => {
    setThemePreference(next);
    try {
      await updateUserSettings(
        next === 'custom'
          ? { theme: next, custom_theme: customTheme }
          : { theme: next }
      );
      showToast(`Theme set to ${next}.`, 'success');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Could not save theme to database.';
      showToast(
        next === 'custom'
          ? `Could not save custom theme to database (${msg}). Make sure the custom_theme SQL migration has been run.`
          : msg,
        'error'
      );
    }
  };

  const handlePersistCustomTheme = async (config: CustomThemeConfig) => {
    setThemePreference('custom');
    await updateUserSettings({
      theme: 'custom',
      custom_theme: config,
    });
  };

  const updatePrivacyField = <K extends keyof typeof privacyDraft>(
    key: K,
    value: (typeof privacyDraft)[K]
  ) => {
    setSavedPrivacySnapshot(null);
    setPrivacyDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSavePrivacySettings = async () => {
    const cleanSecretName = secretName.trim();
    if (cleanSecretName.length < 2 || cleanSecretName.length > 28) {
      showToast('Secret name must be between 2 and 28 characters.', 'error');
      return;
    }

    const wasPrivate = settings?.is_private_account ?? false;
    const nextPrivate = privacyDraft.is_private_account;
    const nextAvatar = encodeAnonymousAvatar(secretEmoji, secretColor);

    // Send only fields that actually changed so un-migrated unrelated columns never block saving
    const patch: Partial<Omit<NonNullable<typeof settings>, 'user_id' | 'updated_at'>> = {};
    if (nextPrivate !== wasPrivate) patch.is_private_account = nextPrivate;
    if (privacyDraft.show_online_status !== (settings?.show_online_status ?? true)) {
      patch.show_online_status = privacyDraft.show_online_status;
    }
    if (privacyDraft.show_last_seen !== (settings?.show_last_seen ?? true)) {
      patch.show_last_seen = privacyDraft.show_last_seen;
    }
    if (privacyDraft.show_read_receipts !== (settings?.show_read_receipts ?? true)) {
      patch.show_read_receipts = privacyDraft.show_read_receipts;
    }
    if (privacyDraft.show_typing_indicators !== (settings?.show_typing_indicators ?? true)) {
      patch.show_typing_indicators = privacyDraft.show_typing_indicators;
    }
    if (privacyDraft.who_can_message !== (settings?.who_can_message ?? 'everyone')) {
      patch.who_can_message = privacyDraft.who_can_message;
    }
    if (privacyDraft.who_can_add_to_groups !== (settings?.who_can_add_to_groups ?? 'everyone')) {
      patch.who_can_add_to_groups = privacyDraft.who_can_add_to_groups;
    }
    if (privacyDraft.status_audience !== (settings?.status_audience ?? 'public')) {
      patch.status_audience = privacyDraft.status_audience;
    }
    if (
      privacyDraft.allow_anonymous_status_views !==
      (settings?.allow_anonymous_status_views ?? true)
    ) {
      patch.allow_anonymous_status_views = privacyDraft.allow_anonymous_status_views;
    }
    if (
      privacyDraft.anonymous_status_viewing !==
      (settings?.anonymous_status_viewing ?? false)
    ) {
      patch.anonymous_status_viewing = privacyDraft.anonymous_status_viewing;
    }
    if (cleanSecretName !== (settings?.anonymous_status_name?.trim() || 'Silent Fox')) {
      patch.anonymous_status_name = cleanSecretName;
    }
    if (nextAvatar !== savedDefaultAvatar) {
      patch.anonymous_status_avatar = nextAvatar;
      patch.anonymous_status_name = cleanSecretName;
    }
    if (privacyDraft.allow_search_by_name !== (settings?.allow_search_by_name ?? false)) {
      patch.allow_search_by_name = privacyDraft.allow_search_by_name;
    }
    if (privacyDraft.show_deleted_notice !== (settings?.show_deleted_notice ?? true)) {
      patch.show_deleted_notice = privacyDraft.show_deleted_notice;
    }
    if (privacyDraft.show_forwarded_label !== (settings?.show_forwarded_label ?? true)) {
      patch.show_forwarded_label = privacyDraft.show_forwarded_label;
    }

    if (Object.keys(patch).length === 0) return;

    setSavingPrivacy(true);
    try {
      await updateUserSettings(patch);

      if (!nextPrivate && wasPrivate) {
        await onRefreshConversations?.();
      }

      setSavedPrivacySnapshot({
        ...privacyDraft,
        secretName: cleanSecretName,
        secretEmoji,
        secretColor,
      });

      showToast('Privacy settings saved and updated.', 'success');
      void sessionService.logSecurityEvent(
        'privacy_settings_updated',
        'Updated account privacy settings'
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' &&
              err !== null &&
              'message' in err &&
              typeof (err as { message?: unknown }).message === 'string'
            ? (err as { message: string }).message
            : 'Failed to save privacy settings.';
      showToast(msg, 'error');
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleToggle = async (
    key:
      | 'desktop_notifications'
      | 'sound_enabled'
      | 'enter_to_send'
      | 'notify_direct_messages'
      | 'notify_group_messages'
      | 'notify_community_updates'
      | 'notify_mentions'
      | 'notify_reactions'
      | 'notify_status_updates'
      | 'notify_events'
      | 'show_message_previews'
      | 'dnd_enabled',
    value: boolean
  ) => {
    if (key === 'desktop_notifications' && value && 'Notification' in window) {
      if (Notification.permission === 'default') {
        const perm = await Notification.requestPermission().catch(
          () => Notification.permission
        );
        setNotifPermission(perm);
      } else {
        setNotifPermission(Notification.permission);
      }
    }
    try {
      await updateUserSettings({ [key]: value });
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to save preference.',
        'error'
      );
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPasswordForPw) {
      showToast('Enter your current password to verify your identity.', 'error');
      return;
    }
    if (newPassword.length < 8) {
      showToast('Password must be at least 8 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    if (!user?.email) {
      showToast('Unable to verify account email.', 'error');
      return;
    }
    setUpdatingPassword(true);
    try {
      await authService.changePasswordWithReauth(
        user.email,
        currentPasswordForPw,
        newPassword
      );
      void sessionService.logSecurityEvent(
        'password_changed',
        'Changed account password (re-authenticated)'
      );
      setCurrentPasswordForPw('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update password.',
        'error'
      );
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    if (!currentPasswordForEmail || !newEmailDraft.trim()) {
      showToast('Enter both your new email and current password.', 'error');
      return;
    }
    setUpdatingEmail(true);
    try {
      await authService.changeEmailWithReauth(
        user.email,
        currentPasswordForEmail,
        newEmailDraft
      );
      void sessionService.logSecurityEvent(
        'email_change_requested',
        'Requested account email address change'
      );
      setNewEmailDraft('');
      setCurrentPasswordForEmail('');
      showToast('Verification link sent to your new email address.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update email address.',
        'error'
      );
    } finally {
      setUpdatingEmail(false);
    }
  };

  const handleExportAccount = async () => {
    if (!user || exportingData) return;
    setExportingData(true);
    try {
      const payload = await authService.exportFullAccountData(user.id, user.email);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `buzzchat-account-${profile?.username || 'export'}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast('Personal data export downloaded.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to export account data.',
        'error'
      );
    } finally {
      setExportingData(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deletePassword) {
      showToast('Enter your current password to confirm account deletion.', 'error');
      return;
    }
    setDeletingAccount(true);
    try {
      await sessionService.logSecurityEvent(
        'account_deletion_requested',
        'Confirmed permanent account deletion'
      );
      await authService.deleteAccount(deletePassword);
      showToast('Your BuzzChat account has been permanently deleted.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete account.',
        'error'
      );
    } finally {
      setDeletingAccount(false);
      setConfirmDeleteAccountOpen(false);
      setDeletePassword('');
    }
  };

  const handleFontSizeChange = (size: ChatFontSize) => {
    setChatFontSize(size);
    document.documentElement.style.setProperty(
      '--cf-msg-font-size',
      FONT_SIZE_PX[size]
    );
    try {
      localStorage.setItem(FONT_SIZE_KEY, size);
    } catch {
      // Ignore storage errors
    }
    showToast(`Chat text size set to ${size}.`, 'success');
  };

  const handleTestNotification = async () => {
    playPreviewChime();
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Browser notifications are not supported here.', 'info');
      return;
    }
    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission().catch(() => perm);
      setNotifPermission(perm);
    }
    if (perm === 'granted') {
      new Notification('BuzzChat', {
        body: 'Notifications are working smoothly!',
      });
      showToast('Test alert sent.', 'success');
    } else {
      showToast(
        'Browser notifications are blocked. Enable them in your browser site settings.',
        'error'
      );
    }
  };

  useEffect(() => {
    if (activeSection !== 'help' || !user?.id) return;
    let active = true;
    setLoadingFeedback(true);
    feedbackService
      .listMyFeedback(user.id)
      .then((res) => {
        if (!active) return;
        setFeedbackHistory(res.items);
        setFeedbackMissingTable(res.missingTable);
      })
      .catch((err) => {
        console.error('Failed to load feedback history:', err);
      })
      .finally(() => {
        if (active) setLoadingFeedback(false);
      });
    return () => {
      active = false;
    };
  }, [activeSection, user?.id]);

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = feedbackText.trim();
    if (trimmed.length < 4) {
      showToast('Please write a few words before sending.', 'error');
      return;
    }
    if (!user?.id) return;
    setSubmittingFeedback(true);
    try {
      await feedbackService.submitFeedback({
        category: feedbackCategory,
        subject: feedbackSubject,
        message: trimmed,
      });
      setFeedbackSubject('');
      setFeedbackText('');
      const res = await feedbackService.listMyFeedback(user.id);
      setFeedbackHistory(res.items);
      setFeedbackMissingTable(res.missingTable);
      showToast(
        'Sent to BuzzChat Support! You will be notified when an admin replies.',
        'success'
      );
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === '42P01' || code === 'PGRST205' || code === 'PGRST202' || code === '42883') {
        setFeedbackMissingTable(true);
        showToast(
          'Support inbox migration (006) has not been applied on Supabase yet.',
          'error'
        );
      } else {
        showToast(
          err instanceof Error ? err.message : 'Unable to send message right now.',
          'error'
        );
      }
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleCopyInvite = async (value: string, kind: 'link' | 'handle') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedInvite(kind);
      showToast(
        kind === 'link' ? 'Invite link copied.' : '@username copied.',
        'success'
      );
      window.setTimeout(() => setCopiedInvite(null), 2000);
    } catch {
      showToast('Could not copy to clipboard.', 'error');
    }
  };

  const handleNativeInvite = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Join me on BuzzChat',
          text: profile?.username
            ? `Chat with me on BuzzChat! Find me at @${profile.username}`
            : 'Join me on BuzzChat!',
          url: inviteUrl,
        });
        return;
      } catch {
        // User dismissed share sheet
        return;
      }
    }
    await handleCopyInvite(inviteText, 'link');
  };

  const activeTheme = preference;

  const themeLabel =
    activeTheme === 'custom'
      ? 'Custom theme'
      : activeTheme === 'dark'
        ? 'Dark mode'
        : activeTheme === 'light'
          ? 'Light mode'
          : 'System default';

  const notifSummary =
    (settings?.desktop_notifications ?? true) && (settings?.sound_enabled ?? true)
      ? 'Alerts & chime on'
      : (settings?.desktop_notifications ?? true)
        ? 'Desktop alerts on'
        : (settings?.sound_enabled ?? true)
          ? 'Chime only'
          : 'Muted';

  const menuItems: Array<{
    id: SettingsSection;
    title: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'account',
      title: 'Account',
      subtitle: 'Email, password, data export & deletion',
      icon: Shield,
    },
    {
      id: 'security',
      title: 'Security & Sessions',
      subtitle: 'Active devices, login activity & appeals',
      icon: ShieldAlert,
    },
    {
      id: 'privacy',
      title: 'Privacy',
      subtitle: `${
        settings?.is_private_account ? 'Private account' : 'Public account'
      } · Online status, receipts & search`,
      icon: Eye,
    },
    {
      id: 'chats',
      title: 'Chats',
      subtitle: `Enter to send, text size (${chatFontSize}), wallpaper & archive`,
      icon: MessageSquare,
    },
    {
      id: 'appearance',
      title: 'Appearance',
      subtitle: `${themeLabel} · Colors & chat wallpaper studio`,
      icon: Palette,
    },
    {
      id: 'notifications',
      title: 'Notifications',
      subtitle: notifSummary,
      icon: Bell,
    },
    {
      id: 'help',
      title: 'Help and Feedback',
      subtitle: 'FAQs, bug reports, feedback, and app info',
      icon: LifeBuoy,
    },
    {
      id: 'invite',
      title: 'Invite a Friend',
      subtitle: 'Share your invite link, QR code, or @username',
      icon: UserPlus,
    },
  ];

  const activeMeta = menuItems.find((item) => item.id === activeSection) ?? null;

  const memberSince = useMemo(() => {
    const raw = profile?.created_at || user?.created_at;
    if (!raw) return '—';
    const dt = new Date(raw);
    if (Number.isNaN(dt.getTime())) return '—';
    return dt.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }, [profile?.created_at, user?.created_at]);

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      {!embedded && !activeSection && (
        <div className="border-b border-[var(--cf-border)] px-4 py-3.5">
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
            Settings
          </h1>
          <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
            Account, privacy, chats, appearance, and more
          </p>
        </div>
      )}

      {/* Sub-page Sticky Back Header */}
      {activeMeta && (
        <div className="flex shrink-0 items-center gap-2.5 border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2.5">
          <button
            type="button"
            onClick={() => setActiveSection(null)}
            aria-label="Back to settings"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-[var(--cf-ink)]">
              {activeMeta.title}
            </h2>
            <p className="truncate text-[11px] text-[var(--cf-muted)]">
              {activeMeta.subtitle}
            </p>
          </div>
        </div>
      )}

      {/* Main 7-Item Settings List */}
      {!activeSection ? (
        <div className="flex-1 overflow-y-auto p-2.5">
          <nav aria-label="Settings categories" className="space-y-1">
            {menuItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--cf-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--cf-accent)]/12 text-[var(--cf-accent)] transition-colors group-hover:bg-[var(--cf-accent)] group-hover:text-[var(--cf-accent-ink)]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--cf-ink)]">
                      {item.title}
                    </p>
                    <p className="truncate text-xs text-[var(--cf-muted)]">
                      {item.subtitle}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--cf-muted)] transition-transform group-hover:translate-x-0.5" />
                </button>
              );
            })}
          </nav>

          {onSignOutRequest && (
            <div className="mt-3 border-t border-[var(--cf-border)] pt-3 md:hidden">
              <button
                type="button"
                onClick={onSignOutRequest}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[var(--cf-danger)] transition-colors hover:bg-[var(--cf-danger-bg)] focus-visible:outline-2 focus-visible:outline-[var(--cf-danger)]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--cf-danger-bg)] text-[var(--cf-danger)]">
                  <LogOut className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Sign Out</p>
                  <p className="text-xs opacity-80">Log out of BuzzChat on this device</p>
                </div>
              </button>
            </div>
          )}

          <div className="mt-4 flex items-center justify-center gap-2 border-t border-[var(--cf-border)] pt-4 pb-2 text-[11px] text-[var(--cf-muted)]">
            <BuzzChatMark size={18} animated={false} />
            <span>BuzzChat · v1.0</span>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--cf-border)]">
          {/* 1. ACCOUNT */}
          {activeSection === 'account' && (
            <>
              <section className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Account Info
                </p>
                <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] divide-y divide-[var(--cf-border)]">
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AtSign className="h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
                      <div className="min-w-0">
                        <p className="text-[11px] text-[var(--cf-muted)]">Username</p>
                        <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                          @{profile?.username || '—'}
                        </p>
                      </div>
                    </div>
                    {profile?.username && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(`@${profile.username}`);
                            setCopiedAccountHandle(true);
                            showToast('Copied @username.', 'success');
                            window.setTimeout(() => setCopiedAccountHandle(false), 1800);
                          } catch {
                            showToast('Could not copy.', 'error');
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-1 text-[11px] font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
                      >
                        {copiedAccountHandle ? (
                          <Check className="h-3 w-3 text-[var(--cf-accent)]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedAccountHandle ? 'Copied' : 'Copy'}</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 px-3 py-2.5">
                    <Mail className="h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-[var(--cf-muted)]">Email</p>
                      <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                        {user?.email || '—'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-3 py-2.5 text-xs">
                    <span className="text-[var(--cf-muted)]">Member since</span>
                    <span className="font-medium text-[var(--cf-ink)]">
                      {memberSince}
                    </span>
                  </div>
                </div>
              </section>

              <section className="p-4 space-y-3">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  <Mail className="h-3.5 w-3.5" />
                  <span>Change Email Address</span>
                </div>

                <form onSubmit={handleEmailChange} className="space-y-2.5">
                  <div>
                    <label
                      htmlFor="settings-new-email"
                      className="block text-xs font-medium text-[var(--cf-ink)]"
                    >
                      New email address
                    </label>
                    <input
                      id="settings-new-email"
                      type="email"
                      value={newEmailDraft}
                      onChange={(e) => setNewEmailDraft(e.target.value)}
                      placeholder="newname@example.com"
                      className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="settings-email-current-password"
                      className="block text-xs font-medium text-[var(--cf-ink)]"
                    >
                      Current password (required)
                    </label>
                    <input
                      id="settings-email-current-password"
                      type="password"
                      value={currentPasswordForEmail}
                      onChange={(e) => setCurrentPasswordForEmail(e.target.value)}
                      placeholder="Confirm your current password"
                      className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={updatingEmail || !newEmailDraft || !currentPasswordForEmail}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs font-semibold text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] disabled:opacity-50"
                  >
                    <Mail className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                    <span>{updatingEmail ? 'Sending verification...' : 'Change Email'}</span>
                  </button>
                </form>
              </section>

              <section className="p-4 space-y-3">
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Change Password</span>
                </div>

                <form onSubmit={handlePasswordChange} className="space-y-2.5">
                  <div>
                    <label
                      htmlFor="settings-current-password"
                      className="block text-xs font-medium text-[var(--cf-ink)]"
                    >
                      Current password
                    </label>
                    <input
                      id="settings-current-password"
                      type="password"
                      value={currentPasswordForPw}
                      onChange={(e) => setCurrentPasswordForPw(e.target.value)}
                      placeholder="Enter current password"
                      className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="settings-new-password"
                      className="block text-xs font-medium text-[var(--cf-ink)]"
                    >
                      New password
                    </label>
                    <input
                      id="settings-new-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="settings-confirm-password"
                      className="block text-xs font-medium text-[var(--cf-ink)]"
                    >
                      Confirm new password
                    </label>
                    <input
                      id="settings-confirm-password"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={
                      updatingPassword ||
                      !currentPasswordForPw ||
                      !newPassword ||
                      !confirmPassword
                    }
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--cf-accent)] px-3 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>{updatingPassword ? 'Updating...' : 'Update Password'}</span>
                  </button>
                </form>
              </section>

              <section className="p-4 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Export Personal Data
                </p>
                <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                  Download a portable JSON archive of your profile, settings, contacts, blocked users, sent messages, Buzz posts, statuses, and security activity.
                </p>
                <button
                  type="button"
                  disabled={exportingData}
                  onClick={() => void handleExportAccount()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                  <span>{exportingData ? 'Exporting...' : 'Download Personal Data Archive'}</span>
                </button>
              </section>

              <section className="p-4 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-danger)]">
                  Delete Account
                </p>
                <p className="text-xs leading-relaxed text-[var(--cf-muted)]">
                  Permanently deletes your BuzzChat login, profile, settings, contacts, and statuses. Shared group conversations, communities, and moderation audit records remain preserved safely without your account ownership.
                </p>
                <input
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Enter current password to enable deletion"
                  className="w-full rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={deletingAccount || !deletePassword}
                  onClick={() => setConfirmDeleteAccountOpen(true)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--cf-danger)]/50 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--cf-danger)] hover:opacity-90 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{deletingAccount ? 'Deleting account...' : 'Delete My Account'}</span>
                </button>
              </section>
            </>
          )}

          {/* 1B. SECURITY & SESSIONS */}
          {activeSection === 'security' && user && (
            <div className="p-4">
              <SecuritySettingsPanel currentUserId={user.id} />
            </div>
          )}

          {/* 2. PRIVACY */}
          {activeSection === 'privacy' && (
            <>
              <section className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Account Privacy
                </p>

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        isPrivate: false,
                        title: 'Public',
                        caption: 'Anyone can view & message you directly',
                        icon: Globe,
                      },
                      {
                        isPrivate: true,
                        title: 'Private',
                        caption: 'Requires chat request approval first',
                        icon: Lock,
                      },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const isSelected =
                      privacyDraft.is_private_account === opt.isPrivate;
                    return (
                      <button
                        key={opt.title}
                        type="button"
                        disabled={savingPrivacy}
                        onClick={() =>
                          updatePrivacyField('is_private_account', opt.isPrivate)
                        }
                        className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-colors disabled:opacity-60 ${
                          isSelected
                            ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                            : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <Icon className="h-4 w-4" />
                          {isSelected && <Check className="h-3.5 w-3.5" />}
                        </div>
                        <span className="text-xs font-semibold">{opt.title}</span>
                        <span
                          className={`text-[11px] leading-snug ${
                            isSelected
                              ? 'text-[var(--cf-accent-ink)]/85'
                              : 'text-[var(--cf-muted)]'
                          }`}
                        >
                          {opt.caption}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] leading-relaxed text-[var(--cf-muted)]">
                  {privacyDraft.is_private_account
                    ? 'Private mode: New people can only send 1 intro message until you accept. Your bio, online status, and 24h statuses stay hidden from non-connections. Switching to Public automatically accepts pending incoming requests.'
                    : 'Public mode: Anyone can view your full profile, see your 24h statuses, and start messaging you right away without a request.'}
                </p>
              </section>

              <section className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Visibility &amp; Receipts
                </p>
                <ToggleRow
                  label="Share online status"
                  description="Let contacts see when you are active in BuzzChat"
                  checked={privacyDraft.show_online_status}
                  onChange={(v) => updatePrivacyField('show_online_status', v)}
                />
                <ToggleRow
                  label="Share last seen"
                  description="Display your last active timestamp in profiles and directory search"
                  checked={privacyDraft.show_last_seen}
                  onChange={(v) => updatePrivacyField('show_last_seen', v)}
                />
                <ToggleRow
                  label="Send read receipts"
                  description="Show double blue ticks when you read incoming messages"
                  checked={privacyDraft.show_read_receipts}
                  onChange={(v) => updatePrivacyField('show_read_receipts', v)}
                />
                <ToggleRow
                  label="Show typing indicators"
                  description="Broadcast when you are typing in active conversations"
                  checked={privacyDraft.show_typing_indicators}
                  onChange={(v) => updatePrivacyField('show_typing_indicators', v)}
                />

                <div className="grid grid-cols-1 gap-2.5 pt-2 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[var(--cf-ink)]">
                      Who can message me
                    </label>
                    <select
                      value={privacyDraft.who_can_message}
                      onChange={(e) =>
                        updatePrivacyField('who_can_message', e.target.value as PrivacyScope)
                      }
                      className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                    >
                      <option value="everyone">Everyone</option>
                      <option value="contacts">Contacts only</option>
                      <option value="nobody">Nobody</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--cf-ink)]">
                      Who can add me to groups
                    </label>
                    <select
                      value={privacyDraft.who_can_add_to_groups}
                      onChange={(e) =>
                        updatePrivacyField(
                          'who_can_add_to_groups',
                          e.target.value as PrivacyScope
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                    >
                      <option value="everyone">Everyone</option>
                      <option value="contacts">Contacts only</option>
                      <option value="nobody">Nobody</option>
                    </select>
                  </div>
                </div>

                <div className="pt-1">
                  <label className="block text-xs font-medium text-[var(--cf-ink)]">
                    Who can see my 24h status updates
                  </label>
                  <select
                    value={privacyDraft.status_audience}
                    onChange={(e) =>
                      updatePrivacyField('status_audience', e.target.value as StatusAudience)
                    }
                    className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                  >
                    <option value="public">Everyone (Public)</option>
                    <option value="contacts">Contacts &amp; direct connections only</option>
                    <option value="excluded">Public except excluded contacts</option>
                  </select>
                </div>
              </section>

              <section className="p-4 space-y-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  <EyeOff className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                  <span>Anonymous Status Viewing</span>
                </div>

                <ToggleRow
                  label="Allow anonymous viewers"
                  description="Allow others to view your statuses anonymously. Turn off to hide your statuses from viewers using Anonymous View."
                  checked={privacyDraft.allow_anonymous_status_views}
                  onChange={(v) =>
                    updatePrivacyField('allow_anonymous_status_views', v)
                  }
                />

                <ToggleRow
                  label="View statuses anonymously"
                  description="View other users' statuses using your secret identity instead of your real profile."
                  checked={privacyDraft.anonymous_status_viewing}
                  onChange={(v) =>
                    updatePrivacyField('anonymous_status_viewing', v)
                  }
                />

                {/* Custom Secret Identity Card */}
                <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--cf-ink)]">
                      Custom Secret Identity
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSavedPrivacySnapshot(null);
                        setSecretName(generateSecretStatusName());
                        setSecretEmoji(
                          ANONYMOUS_EMOJIS[
                            Math.floor(Math.random() * ANONYMOUS_EMOJIS.length)
                          ]
                        );
                        setSecretColor(
                          ANONYMOUS_COLORS[
                            Math.floor(Math.random() * ANONYMOUS_COLORS.length)
                          ]
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-[var(--cf-accent)] hover:bg-[var(--cf-surface)]"
                    >
                      <Shuffle className="h-3 w-3" />
                      <span>Randomize</span>
                    </button>
                  </div>

                  {/* Live Preview */}
                  <div className="flex items-center gap-3 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] p-2.5">
                    <span
                      style={{ backgroundColor: secretColor }}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg select-none shadow-xs"
                    >
                      {secretEmoji}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                        {secretName.trim() || 'Silent Fox'}
                      </p>
                      <p className="text-[10.5px] text-[var(--cf-muted)]">
                        Anonymous viewer · Preview
                      </p>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="secret-status-name-input"
                      className="block text-[11px] font-medium text-[var(--cf-muted)] mb-1"
                    >
                      Secret display name (not searchable)
                    </label>
                    <input
                      id="secret-status-name-input"
                      type="text"
                      maxLength={28}
                      value={secretName}
                      onChange={(e) => {
                        setSavedPrivacySnapshot(null);
                        setSecretName(e.target.value);
                      }}
                      placeholder="Silent Fox, Midnight Wolf..."
                      className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-[var(--cf-muted)] mb-1.5">
                      Anonymous avatar
                    </p>
                    <div className="grid grid-cols-5 gap-1.5">
                      {ANONYMOUS_EMOJIS.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => {
                            setSavedPrivacySnapshot(null);
                            setSecretEmoji(item);
                          }}
                          className={`flex h-8 items-center justify-center rounded-lg border text-base transition-all ${
                            secretEmoji === item
                              ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)]/15 scale-105'
                              : 'border-[var(--cf-border)] bg-[var(--cf-surface)] hover:bg-[var(--cf-surface-hover)]'
                          }`}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {ANONYMOUS_COLORS.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Avatar color ${swatch}`}
                        onClick={() => {
                          setSavedPrivacySnapshot(null);
                          setSecretColor(swatch);
                        }}
                        style={{ backgroundColor: swatch }}
                        className={`h-6 w-6 rounded-full transition-transform ${
                          secretColor === swatch
                            ? 'scale-110 ring-2 ring-[var(--cf-ink)] ring-offset-2 ring-offset-[var(--cf-canvas)]'
                            : 'opacity-85 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>

                  <p className="text-[10.5px] leading-relaxed text-[var(--cf-muted)]">
                    Changes apply to future status views only. Previous status views preserve the secret identity used when they were viewed.
                  </p>
                </div>
              </section>

              <section className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Discovery &amp; Deletions
                </p>
                <ToggleRow
                  label="Allow search by name"
                  description="Let others find you by your display name; otherwise your full @username is required"
                  checked={privacyDraft.allow_search_by_name}
                  onChange={(v) => updatePrivacyField('allow_search_by_name', v)}
                />
                <ToggleRow
                  label="Show deleted message notice"
                  description='Show "This message was deleted" when you delete for everyone. Turn off to remove silently.'
                  checked={privacyDraft.show_deleted_notice}
                  onChange={(v) => updatePrivacyField('show_deleted_notice', v)}
                />
                <ToggleRow
                  label="Show forwarded label"
                  description='Show a "Forwarded" tag on messages you forward. Turn off to forward cleanly without the tag.'
                  checked={privacyDraft.show_forwarded_label}
                  onChange={(v) => updatePrivacyField('show_forwarded_label', v)}
                />
              </section>

              <section className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Chat Lock &amp; Blocked Contacts
                </p>

                {onOpenChangeLockPin && (
                  <button
                    type="button"
                    onClick={onOpenChangeLockPin}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Lock className="h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--cf-ink)]">
                          {settings?.chat_lock_pin_hash
                            ? 'Change Chat Lock PIN'
                            : 'Set Chat Lock PIN'}
                        </p>
                        <p className="truncate text-[11px] text-[var(--cf-muted)]">
                          {settings?.chat_lock_pin_hash
                            ? 'Update the PIN used to open locked chats'
                            : 'Create a 4–6 digit PIN to lock private chats'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--cf-muted)]" />
                  </button>
                )}

                <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-3 py-2">
                    <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--cf-ink)]">
                      <Ban className="h-3.5 w-3.5 text-[var(--cf-danger)]" />
                      <span>Blocked contacts</span>
                    </span>
                    <span className="tabular-nums text-[11px] text-[var(--cf-muted)]">
                      {blockedUsers.length}
                    </span>
                  </div>
                  {blockedUsers.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-[var(--cf-muted)]">
                      No blocked contacts.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--cf-border)]">
                      {blockedUsers.map((entry) => {
                        const name =
                          entry.blocked_profile?.full_name || 'BuzzChat Member';
                        const uname = entry.blocked_profile?.username || 'member';
                        return (
                          <div
                            key={entry.blocked_id}
                            className="flex items-center justify-between gap-2 px-3 py-2"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <Avatar
                                name={name}
                                src={entry.blocked_profile?.avatar_url}
                                size="xs"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                                  {name}
                                </p>
                                <p className="truncate text-[11px] text-[var(--cf-muted)]">
                                  @{uname}
                                </p>
                              </div>
                            </div>
                            {onUnblockUser && (
                              <button
                                type="button"
                                onClick={() => void onUnblockUser(entry.blocked_id, name)}
                                className="shrink-0 rounded-md border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
                              >
                                Unblock
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              {/* Updated Privacy Settings Summary + Sticky Save Bar */}
              <section className="sticky bottom-0 z-10 border-t border-[var(--cf-border)] bg-[var(--cf-surface)]/95 p-4 backdrop-blur-xs space-y-3">
                {savedPrivacySnapshot && !hasPrivacyChanges && (
                  <div className="rounded-xl border border-[var(--cf-accent)]/40 bg-[var(--cf-accent)]/10 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-accent)]">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Updated Privacy Settings</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setSavedPrivacySnapshot(null)}
                        className="text-[11px] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
                      >
                        Dismiss
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[var(--cf-muted)]">Account</span>
                        <span className="font-semibold text-[var(--cf-ink)]">
                          {savedPrivacySnapshot.is_private_account ? 'Private' : 'Public'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[var(--cf-muted)]">Online status</span>
                        <span className="font-semibold text-[var(--cf-ink)]">
                          {savedPrivacySnapshot.show_online_status ? 'On' : 'Off'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[var(--cf-muted)]">Read receipts</span>
                        <span className="font-semibold text-[var(--cf-ink)]">
                          {savedPrivacySnapshot.show_read_receipts ? 'On' : 'Off'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[var(--cf-muted)]">Anon viewers</span>
                        <span className="font-semibold text-[var(--cf-ink)]">
                          {savedPrivacySnapshot.allow_anonymous_status_views
                            ? 'Allowed'
                            : 'Hidden'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[var(--cf-muted)]">Anon view</span>
                        <span className="font-semibold text-[var(--cf-ink)]">
                          {savedPrivacySnapshot.anonymous_status_viewing ? 'On' : 'Off'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[var(--cf-muted)]">Search by name</span>
                        <span className="font-semibold text-[var(--cf-ink)]">
                          {savedPrivacySnapshot.allow_search_by_name ? 'On' : 'Off'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[var(--cf-muted)]">Deleted notice</span>
                        <span className="font-semibold text-[var(--cf-ink)]">
                          {savedPrivacySnapshot.show_deleted_notice ? 'On' : 'Off'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[var(--cf-muted)]">Forwarded tag</span>
                        <span className="font-semibold text-[var(--cf-ink)]">
                          {savedPrivacySnapshot.show_forwarded_label ? 'On' : 'Off'}
                        </span>
                      </div>
                      <div className="col-span-2 flex items-center justify-between gap-2 pt-1 border-t border-[var(--cf-border)]/60">
                        <span className="text-[var(--cf-muted)]">Secret identity</span>
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--cf-ink)]">
                          <span
                            style={{ backgroundColor: savedPrivacySnapshot.secretColor }}
                            className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px]"
                          >
                            {savedPrivacySnapshot.secretEmoji}
                          </span>
                          <span>{savedPrivacySnapshot.secretName}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  {hasPrivacyChanges && (
                    <button
                      type="button"
                      disabled={savingPrivacy}
                      onClick={() => {
                        syncPrivacyDraftFromSettings();
                        setSavedPrivacySnapshot(null);
                      }}
                      className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] disabled:opacity-50"
                    >
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={savingPrivacy || !hasPrivacyChanges || secretName.trim().length < 2}
                    onClick={() => void handleSavePrivacySettings()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>
                      {savingPrivacy
                        ? 'Saving...'
                        : hasPrivacyChanges
                          ? 'Save Privacy Settings'
                          : 'Saved'}
                    </span>
                  </button>
                </div>
              </section>
            </>
          )}

          {/* 3. CHATS */}
          {activeSection === 'chats' && (
            <>
              <section className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Messaging Controls
                </p>
                <ToggleRow
                  label="Enter to send"
                  description="Press Enter to send a message, Shift+Enter for a new line"
                  checked={settings?.enter_to_send ?? true}
                  onChange={(v) => handleToggle('enter_to_send', v)}
                />
              </section>

              <section className="p-4 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Chat Text Size
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'small', label: 'Small', sample: 'text-xs' },
                      { id: 'default', label: 'Default', sample: 'text-sm' },
                      { id: 'large', label: 'Large', sample: 'text-base' },
                    ] as const
                  ).map((opt) => {
                    const selected = chatFontSize === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleFontSizeChange(opt.id)}
                        className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-2 py-2.5 transition-colors ${
                          selected
                            ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                            : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
                        }`}
                      >
                        <span className={`font-semibold leading-tight ${opt.sample}`}>
                          Aa
                        </span>
                        <span className="text-[11px]">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[var(--cf-muted)]">
                  Adjusts message bubble text size across all conversations on this device.
                </p>
              </section>

              <section className="p-4 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Shortcuts
                </p>

                <button
                  type="button"
                  onClick={() => setActiveSection('appearance')}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Palette className="h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--cf-ink)]">
                        Chat Wallpaper &amp; Bubble Colors
                      </p>
                      <p className="truncate text-[11px] text-[var(--cf-muted)]">
                        Customize backgrounds, patterns, and bubble palette
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--cf-muted)]" />
                </button>

                {onOpenArchived && (
                  <button
                    type="button"
                    onClick={onOpenArchived}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5 text-left hover:bg-[var(--cf-surface-hover)] transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Archive className="h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--cf-ink)]">
                          Archived Chats
                        </p>
                        <p className="truncate text-[11px] text-[var(--cf-muted)]">
                          View or unarchive hidden conversations
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--cf-muted)]" />
                  </button>
                )}
              </section>
            </>
          )}

          {/* 4. APPEARANCE */}
          {activeSection === 'appearance' && (
            <section className="p-4 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                Theme Mode
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'light', label: 'Light', icon: Sun },
                    { id: 'dark', label: 'Dark', icon: Moon },
                    { id: 'system', label: 'System', icon: Monitor },
                    { id: 'custom', label: 'Custom', icon: Palette },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const selected = activeTheme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleThemeChange(opt.id)}
                      className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors ${
                        selected
                          ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                          : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {activeTheme === 'custom' && (
                <CustomThemeEditor
                  onPersistCustomTheme={handlePersistCustomTheme}
                />
              )}
            </section>
          )}

          {/* 5. NOTIFICATIONS */}
          {activeSection === 'notifications' && (
            <>
              <section className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Message Alerts
                </p>
                <ToggleRow
                  label="Desktop alerts"
                  description="Show browser notifications for unmuted threads"
                  checked={settings?.desktop_notifications ?? true}
                  onChange={(v) => handleToggle('desktop_notifications', v)}
                />
                <ToggleRow
                  label="Notification chime"
                  description="Play a subtle chime on incoming messages"
                  checked={settings?.sound_enabled ?? true}
                  onChange={(v) => handleToggle('sound_enabled', v)}
                />
                <ToggleRow
                  label="Show message previews"
                  description="Display message text inside desktop notifications and inbox alerts"
                  checked={settings?.show_message_previews ?? true}
                  onChange={(v) => handleToggle('show_message_previews', v)}
                />
              </section>

              <section className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Notification Categories
                </p>
                <ToggleRow
                  label="Direct messages"
                  description="Alerts for 1-to-1 conversations"
                  checked={settings?.notify_direct_messages ?? true}
                  onChange={(v) => handleToggle('notify_direct_messages', v)}
                />
                <ToggleRow
                  label="Group messages"
                  description="Alerts for group chats"
                  checked={settings?.notify_group_messages ?? true}
                  onChange={(v) => handleToggle('notify_group_messages', v)}
                />
                <ToggleRow
                  label="Community updates"
                  description="Channel announcements and community invites"
                  checked={settings?.notify_community_updates ?? true}
                  onChange={(v) => handleToggle('notify_community_updates', v)}
                />
                <ToggleRow
                  label="Mentions & replies"
                  description="Alerts when someone @mentions you or replies to your message"
                  checked={settings?.notify_mentions ?? true}
                  onChange={(v) => handleToggle('notify_mentions', v)}
                />
                <ToggleRow
                  label="Reactions"
                  description="Alerts when someone reacts to your messages"
                  checked={settings?.notify_reactions ?? true}
                  onChange={(v) => handleToggle('notify_reactions', v)}
                />
                <ToggleRow
                  label="Status interactions"
                  description="Alerts related to 24h status updates"
                  checked={settings?.notify_status_updates ?? true}
                  onChange={(v) => handleToggle('notify_status_updates', v)}
                />
                <ToggleRow
                  label="Event invitations"
                  description="Alerts for shared chat events"
                  checked={settings?.notify_events ?? true}
                  onChange={(v) => handleToggle('notify_events', v)}
                />
              </section>

              <section className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Do Not Disturb Schedule
                </p>
                <ToggleRow
                  label="Enable Do Not Disturb"
                  description="Silence chimes and desktop alerts during your quiet hours"
                  checked={settings?.dnd_enabled ?? false}
                  onChange={(v) => handleToggle('dnd_enabled', v)}
                />
                {settings?.dnd_enabled && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] text-[var(--cf-muted)]">
                        Start time
                      </label>
                      <input
                        type="time"
                        value={settings.dnd_start_time || '22:00'}
                        onChange={(e) =>
                          void updateUserSettings({ dnd_start_time: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--cf-muted)]">
                        End time
                      </label>
                      <input
                        type="time"
                        value={settings.dnd_end_time || '07:00'}
                        onChange={(e) =>
                          void updateUserSettings({ dnd_end_time: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                )}
              </section>

              <section className="p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--cf-muted)]">
                    Browser permission
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      notifPermission === 'granted'
                        ? 'bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]'
                        : notifPermission === 'denied'
                          ? 'bg-[var(--cf-danger-bg)] text-[var(--cf-danger)]'
                          : 'bg-[var(--cf-canvas)] text-[var(--cf-muted)]'
                    }`}
                  >
                    {notifPermission === 'granted'
                      ? 'Allowed'
                      : notifPermission === 'denied'
                        ? 'Blocked'
                        : notifPermission === 'default'
                          ? 'Not asked'
                          : 'Unsupported'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      playPreviewChime();
                      showToast('Chime preview played.', 'info');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                    <span>Preview Chime</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleTestNotification()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-3 py-2 text-xs font-medium text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors"
                  >
                    <Bell className="h-3.5 w-3.5" />
                    <span>Test Alert</span>
                  </button>
                </div>
              </section>
            </>
          )}

          {/* 6. HELP AND FEEDBACK */}
          {activeSection === 'help' && (
            <>
              <section className="p-4 space-y-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Frequently Asked Questions
                </p>
                <div className="space-y-2">
                  {HELP_FAQS.map((faq) => {
                    const isOpen = openFaqId === faq.id;
                    return (
                      <div
                        key={faq.id}
                        className="overflow-hidden rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)]"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                          aria-expanded={isOpen}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
                        >
                          <span>{faq.q}</span>
                          <ChevronDown
                            className={`h-3.5 w-3.5 shrink-0 text-[var(--cf-muted)] transition-transform ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <p className="border-t border-[var(--cf-border)] px-3 py-2.5 text-xs leading-relaxed text-[var(--cf-muted)]">
                            {faq.a}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="p-4 space-y-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                    Contact Support &amp; Feedback
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--cf-muted)]">
                    Messages go directly to BuzzChat admins. Replies appear below and in your notifications.
                  </p>
                </div>

                {feedbackMissingTable && (
                  <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-[11px] text-[var(--cf-muted)]">
                    Run migration <code className="font-mono">006_user_feedback_and_support.sql</code> in Supabase to enable live support &amp; feedback delivery.
                  </div>
                )}

                <form onSubmit={(e) => void handleSubmitFeedback(e)} className="space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'help', label: 'Help / Support' },
                        { id: 'feedback', label: 'Feedback' },
                        { id: 'bug', label: 'Bug Report' },
                        { id: 'feature', label: 'Feature Idea' },
                      ] as const
                    ).map((cat) => {
                      const active = feedbackCategory === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setFeedbackCategory(cat.id)}
                          className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                              : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                          }`}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>

                  <input
                    type="text"
                    maxLength={140}
                    value={feedbackSubject}
                    onChange={(e) => setFeedbackSubject(e.target.value)}
                    placeholder="Subject (optional)..."
                    className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                  />

                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={feedbackText}
                    onChange={(e) => setFeedbackText(e.target.value)}
                    placeholder="Describe your question, report an issue, or share feedback with the BuzzChat team..."
                    className="w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                  />

                  <button
                    type="submit"
                    disabled={submittingFeedback || !feedbackText.trim()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-3 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>{submittingFeedback ? 'Sending...' : 'Send to BuzzChat Support'}</span>
                  </button>
                </form>

                {loadingFeedback ? (
                  <p className="text-[11px] text-[var(--cf-muted)]">Loading your submissions...</p>
                ) : feedbackHistory.length > 0 ? (
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] font-semibold text-[var(--cf-muted)]">
                      My Submissions ({feedbackHistory.length})
                    </p>
                    {feedbackHistory.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full bg-[var(--cf-surface)] px-2 py-0.5 text-[10px] font-semibold capitalize text-[var(--cf-ink)]">
                              {item.category}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                                item.status === 'resolved' || item.status === 'closed'
                                  ? 'bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]'
                                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {item.status.replace('_', ' ')}
                            </span>
                          </div>
                          <span className="tabular-nums text-[10px] text-[var(--cf-muted)]">
                            {formatConversationDate(item.created_at)}
                          </span>
                        </div>

                        {item.subject && (
                          <p className="font-semibold text-[var(--cf-ink)]">{item.subject}</p>
                        )}
                        <p className="break-words text-[11.5px] leading-relaxed text-[var(--cf-muted)]">
                          {item.message}
                        </p>

                        {item.admin_reply && (
                          <div className="mt-2 rounded-lg border border-[var(--cf-accent)]/30 bg-[var(--cf-accent)]/8 p-2.5 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[10.5px] font-semibold text-[var(--cf-accent)]">
                              <span className="inline-flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>BuzzChat Support Reply</span>
                              </span>
                              {item.replied_at && (
                                <span className="tabular-nums font-normal text-[var(--cf-muted)]">
                                  {formatConversationDate(item.replied_at)}
                                </span>
                              )}
                            </div>
                            <p className="break-words text-[11.5px] leading-relaxed text-[var(--cf-ink)]">
                              {item.admin_reply}
                            </p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : null}
              </section>

              <section className="p-4">
                <div className="flex items-center gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3">
                  <BuzzChatMark size={34} />
                  <div className="min-w-0">
                    <p className="font-serif-editorial text-sm font-semibold text-[var(--cf-ink)]">
                      BuzzChat
                    </p>
                    <p className="text-[11px] text-[var(--cf-muted)]">
                      Version 1.0.0 · Feel the buzz, join the chat.
                    </p>
                  </div>
                </div>
              </section>
            </>
          )}

          {/* 7. INVITE A FRIEND */}
          {activeSection === 'invite' && (
            <>
              <section className="p-4 space-y-3">
                <div className="flex flex-col items-center rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 text-center">
                  <BuzzChatMark size={44} />
                  <h3 className="mt-3 font-serif-editorial text-base font-semibold text-[var(--cf-ink)]">
                    Invite Friends to BuzzChat
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--cf-muted)]">
                    Share your personal invite link or QR code so friends can find{' '}
                    <span className="font-medium text-[var(--cf-ink)]">
                      @{profile?.username || 'you'}
                    </span>{' '}
                    and start chatting right away.
                  </p>

                  <div className="mt-3 flex w-full items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-2 text-left">
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--cf-ink)]">
                      {inviteUrl}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyInvite(inviteUrl, 'link')}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--cf-accent)] px-2 py-1 text-[11px] font-medium text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors"
                    >
                      {copiedInvite === 'link' ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedInvite === 'link' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleNativeInvite()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--cf-accent)] px-3 py-2.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors"
                  >
                    <Share2 className="h-4 w-4" />
                    <span>Share Invite</span>
                  </button>

                  {onOpenShareHandle ? (
                    <button
                      type="button"
                      onClick={onOpenShareHandle}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
                    >
                      <QrCode className="h-4 w-4 text-[var(--cf-accent)]" />
                      <span>Show QR Code</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyInvite(
                          profile?.username ? `@${profile.username}` : inviteUrl,
                          'handle'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
                    >
                      {copiedInvite === 'handle' ? (
                        <Check className="h-4 w-4 text-[var(--cf-accent)]" />
                      ) : (
                        <Copy className="h-4 w-4 text-[var(--cf-accent)]" />
                      )}
                      <span>
                        {copiedInvite === 'handle' ? 'Copied' : 'Copy @username'}
                      </span>
                    </button>
                  )}
                </div>
              </section>

              <section className="p-4 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Send Via
                </p>

                <a
                  href={`mailto:?subject=${encodeURIComponent(
                    'Join me on BuzzChat'
                  )}&body=${encodeURIComponent(inviteText)}`}
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Mail className="h-4 w-4 text-[var(--cf-accent)]" />
                    <span>Invite via Email</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--cf-muted)]" />
                </a>

                <a
                  href={`https://wa.me/?text=${encodeURIComponent(inviteText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <MessageSquare className="h-4 w-4 text-[var(--cf-accent)]" />
                    <span>Invite via WhatsApp</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--cf-muted)]" />
                </a>

                <div className="flex items-start gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2.5 text-[11px] text-[var(--cf-muted)]">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
                  <span>
                    When friends open your link, BuzzChat searches for{' '}
                    <span className="font-medium text-[var(--cf-ink)]">
                      @{profile?.username || 'you'}
                    </span>{' '}
                    automatically so they can send a message request.
                  </span>
                </div>
              </section>
            </>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteAccountOpen}
        title="Permanently delete your account?"
        description="This action cannot be undone. Your login, profile, settings, contacts, and 24h statuses will be permanently deleted. Shared groups, communities, and moderation audit records will be preserved safely."
        confirmLabel={deletingAccount ? 'Deleting...' : 'Delete Permanently'}
        destructive
        onCancel={() => setConfirmDeleteAccountOpen(false)}
        onConfirm={() => void handleConfirmDeleteAccount()}
      />
    </div>
  );
};

const ToggleRow: React.FC<{
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, description, checked, onChange }) => (
  <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
    <div className="min-w-0">
      <p className="text-sm font-medium text-[var(--cf-ink)]">{label}</p>
      <p className="text-xs text-[var(--cf-muted)]">{description}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cf-accent)] ${
        checked ? 'bg-[var(--cf-accent)]' : 'bg-[var(--cf-border)]'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full transition-transform ${
          checked
            ? 'translate-x-4.5 bg-[var(--cf-accent-ink)]'
            : 'translate-x-1 bg-[var(--cf-canvas)]'
        }`}
      />
    </button>
  </label>
);
