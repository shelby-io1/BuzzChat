import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Camera,
  Check,
  Image as ImageIcon,
  LogOut,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { authService } from '../../services/authService';
import { storageService } from '../../services/storageService';
import { Avatar } from '../ui/Avatar';
import { CameraCaptureModal } from '../modals/CameraCaptureModal';
import { SettingsPane } from './SettingsPane';
import type { UserBlock } from '../../types/chat';

interface ProfilePaneProps {
  initialSection?: 'profile' | 'settings';
  onSignOutRequest: () => void;
  notificationsUnread?: number;
  onOpenNotifications?: () => void;
  onOpenShareHandle: () => void;
  onOpenArchived?: () => void;
  onRefreshConversations?: () => Promise<void>;
  blockedUsers?: UserBlock[];
  onUnblockUser?: (blockedId: string, name: string) => Promise<void>;
  onOpenChangeLockPin?: () => void;
}

export const ProfilePane: React.FC<ProfilePaneProps> = ({
  initialSection = 'profile',
  onSignOutRequest,
  notificationsUnread = 0,
  onOpenNotifications,
  onOpenShareHandle,
  onOpenArchived,
  onRefreshConversations,
  blockedUsers = [],
  onUnblockUser,
  onOpenChangeLockPin,
}) => {
  const {
    user,
    profile,
    hydratingProfile,
    profileError,
    refreshProfile,
    updateLocalProfile,
  } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [section, setSection] = useState<'profile' | 'settings'>(initialSection);
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [pendingAvatarPreview, setPendingAvatarPreview] = useState<string | null>(null);
  const [removeAvatarPending, setRemoveAvatarPending] = useState(false);
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!photoMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPhotoMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [photoMenuOpen]);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name);
      setUsername(profile.username);
      setBio(profile.bio);
      setFormError(null);
    }
  }, [profile]);

  useEffect(() => {
    if (!pendingAvatarFile) {
      setPendingAvatarPreview(null);
      return;
    }
    const url = URL.createObjectURL(pendingAvatarFile);
    setPendingAvatarPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingAvatarFile]);

  if (!user) return null;

  if (!profile) {
    if (hydratingProfile) {
      return (
        <div className="flex h-full flex-col bg-[var(--cf-surface)]">
          <div className="border-b border-[var(--cf-border)] px-4 py-3.5">
            <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
              Profile
            </h1>
            <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
              Customize how contacts see you in BuzzChat
            </p>
          </div>
          <div className="p-4 space-y-5 animate-pulse">
            <div className="flex flex-col items-center gap-3 pb-5 border-b border-[var(--cf-border)]">
              <div className="h-20 w-20 rounded-full bg-[var(--cf-canvas)]" />
              <div className="h-3 w-36 rounded bg-[var(--cf-canvas)]" />
            </div>
            <div className="space-y-2">
              <div className="h-3 w-20 rounded bg-[var(--cf-canvas)]" />
              <div className="h-9 w-full rounded-lg bg-[var(--cf-canvas)]" />
            </div>
            <div className="space-y-2">
              <div className="h-3 w-20 rounded bg-[var(--cf-canvas)]" />
              <div className="h-9 w-full rounded-lg bg-[var(--cf-canvas)]" />
            </div>
            <div className="space-y-2">
              <div className="h-3 w-24 rounded bg-[var(--cf-canvas)]" />
              <div className="h-20 w-full rounded-lg bg-[var(--cf-canvas)]" />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex h-full flex-col bg-[var(--cf-surface)]">
        <div className="border-b border-[var(--cf-border)] px-4 py-3.5">
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
            Profile
          </h1>
          <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
            Customize how contacts see you in BuzzChat
          </p>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--cf-border)] bg-[var(--cf-danger-bg)] text-[var(--cf-danger)]">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h2 className="mt-3 font-serif-editorial text-base font-semibold text-[var(--cf-ink)]">
            Could not load your profile
          </h2>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-[var(--cf-muted)]">
            {profileError || 'Your profile details could not be retrieved right now.'}
          </p>
          <button
            type="button"
            onClick={() => void refreshProfile()}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-medium text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    try {
      storageService.validateFile(file, true);
      setPendingAvatarFile(file);
      setRemoveAvatarPending(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid image file.';
      setFormError(msg);
      showToast(msg, 'error');
    }
  };

  const handleRemoveAvatar = () => {
    setFormError(null);
    if (pendingAvatarFile) {
      setPendingAvatarFile(null);
      return;
    }
    if (!profile.avatar_url) return;
    setRemoveAvatarPending(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = fullName.trim();
    const cleanedUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');

    if (!trimmedName) {
      setFormError('Display name cannot be empty.');
      return;
    }
    if (cleanedUsername.length < 2) {
      setFormError('Username must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      let nextAvatarUrl: string | null | undefined = undefined;
      if (pendingAvatarFile) {
        nextAvatarUrl = await storageService.uploadAvatar(user.id, pendingAvatarFile);
      } else if (removeAvatarPending) {
        nextAvatarUrl = null;
      }

      const updated = await authService.updateProfile(user.id, {
        full_name: trimmedName,
        username: cleanedUsername,
        bio: bio.trim(),
        ...(nextAvatarUrl !== undefined ? { avatar_url: nextAvatarUrl } : {}),
      });
      setPendingAvatarFile(null);
      setRemoveAvatarPending(false);
      updateLocalProfile(updated);
      showToast('Profile saved.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not update profile.';
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const displayedAvatarUrl = removeAvatarPending
    ? null
    : pendingAvatarPreview ?? profile.avatar_url;

  const hasChanges =
    fullName.trim() !== profile.full_name ||
    username !== profile.username ||
    bio.trim() !== profile.bio ||
    Boolean(pendingAvatarFile) ||
    removeAvatarPending;

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      <div className="flex min-h-[65px] items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
        <div>
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
            Profile
          </h1>
          <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
            Identity, privacy, and app settings
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 md:hidden">
          {onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Open notifications"
              title="Notifications"
              className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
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
            onClick={onSignOutRequest}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {/* Merged Profile | Settings Tabs */}
      <div className="border-b border-[var(--cf-border)] px-4 py-2.5">
        <div className="flex items-center gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-1">
          <button
            type="button"
            onClick={() => setSection('profile')}
            className={`flex-1 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
              section === 'profile'
                ? 'bg-[var(--cf-accent)] text-[#F5F0E5]'
                : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
            }`}
          >
            Profile
          </button>
          <button
            type="button"
            onClick={() => setSection('settings')}
            className={`flex-1 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
              section === 'settings'
                ? 'bg-[var(--cf-accent)] text-[#F5F0E5]'
                : 'text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
            }`}
          >
            Settings
          </button>
        </div>
      </div>

      {section === 'settings' ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <SettingsPane
            onSignOutRequest={onSignOutRequest}
            onOpenShareHandle={onOpenShareHandle}
            onOpenArchived={onOpenArchived}
            onRefreshConversations={onRefreshConversations}
            blockedUsers={blockedUsers}
            onUnblockUser={onUnblockUser}
            onOpenChangeLockPin={onOpenChangeLockPin}
            embedded
          />
        </div>
      ) : (
      <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-5">
        <div className="flex flex-col items-center gap-3 border-b border-[var(--cf-border)] pb-5">
          <div className="relative">
            <Avatar
              name={profile.full_name}
              src={displayedAvatarUrl}
              size="xl"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => setPhotoMenuOpen(true)}
              aria-label="Profile photo options"
              title="Profile photo options"
              className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-[var(--cf-border)] bg-[var(--cf-accent)] text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarChange}
              className="hidden"
            />
          </div>

          <div className="text-center">
            <p className="text-sm font-medium text-[var(--cf-ink)]">
              {profile.full_name}
            </p>
            <p className="text-xs text-[var(--cf-muted)]">
              @{profile.username} · {user.email}
            </p>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]"
          >
            {formError}
          </div>
        )}

        <div>
          <label
            htmlFor="profile-fullname"
            className="block text-xs font-medium text-[var(--cf-ink)]"
          >
            Display name
          </label>
          <input
            id="profile-fullname"
            type="text"
            required
            maxLength={80}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="mt-1.5 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-sm text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
          />
        </div>

        <div>
          <label
            htmlFor="profile-username"
            className="block text-xs font-medium text-[var(--cf-ink)]"
          >
            Username
          </label>
          <input
            id="profile-username"
            type="text"
            required
            maxLength={32}
            value={username}
            onChange={(e) =>
              setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
            }
            className="mt-1.5 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-sm text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
          />
          <p className="mt-1 text-[11px] text-[var(--cf-muted)]">
            Lowercase letters, numbers, and underscores only (2–32 chars).
          </p>
        </div>

        <div>
          <label
            htmlFor="profile-bio"
            className="block text-xs font-medium text-[var(--cf-ink)]"
          >
            About / Status
          </label>
          <textarea
            id="profile-bio"
            rows={3}
            maxLength={180}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Available for thoughtful conversation..."
            className="mt-1.5 w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
          />
          <p className="mt-1 text-right text-[11px] tabular-nums text-[var(--cf-muted)]">
            {bio.length}/180
          </p>
        </div>

        <button
          type="submit"
          disabled={saving || (!hasChanges && !formError)}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-sm font-medium text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-60"
        >
          <Check className="h-4 w-4" />
          <span>{saving ? 'Saving...' : hasChanges ? 'Save Profile' : 'Profile Saved'}</span>
        </button>
      </form>
      )}

      {/* Profile Photo Options Dialog */}
      {photoMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-photo-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setPhotoMenuOpen(false)}
        >
          <div
            className="w-full max-w-xs rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-5 text-[var(--cf-ink)] shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--cf-border)] pb-3">
              <h2
                id="profile-photo-dialog-title"
                className="font-serif-editorial text-base font-semibold"
              >
                Profile Photo
              </h2>
              <button
                type="button"
                onClick={() => setPhotoMenuOpen(false)}
                aria-label="Close dialog"
                className="rounded-lg p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setPhotoMenuOpen(false);
                  setCameraOpen(true);
                }}
                className="flex flex-col items-center gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-3.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
                  <Camera className="h-5 w-5" />
                </span>
                <span>Camera</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPhotoMenuOpen(false);
                  fileInputRef.current?.click();
                }}
                className="flex flex-col items-center gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-3.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
                  <ImageIcon className="h-5 w-5" />
                </span>
                <span>Gallery</span>
              </button>

              <button
                type="button"
                disabled={!displayedAvatarUrl}
                onClick={() => {
                  setPhotoMenuOpen(false);
                  handleRemoveAvatar();
                }}
                className="flex flex-col items-center gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-3.5 text-xs font-medium text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors disabled:opacity-40 disabled:hover:bg-[var(--cf-surface)]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cf-danger-bg)] text-[var(--cf-danger)]">
                  <Trash2 className="h-5 w-5" />
                </span>
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Camera Capture for Profile Photo */}
      <CameraCaptureModal
        open={cameraOpen}
        photoOnly
        confirmLabel="Use Photo"
        onClose={() => setCameraOpen(false)}
        onCaptureSend={({ file }) => {
          setFormError(null);
          try {
            storageService.validateFile(file, true);
            setPendingAvatarFile(file);
            setRemoveAvatarPending(false);
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Invalid photo.';
            setFormError(msg);
            showToast(msg, 'error');
          }
        }}
      />
    </div>
  );
};
