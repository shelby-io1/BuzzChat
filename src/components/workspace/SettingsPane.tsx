import React, { useState } from 'react';
import { Bell, Eye, Lock, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { authService } from '../../services/authService';
import { CustomThemeEditor } from './CustomThemeEditor';
import type { CustomThemeConfig, ThemePreference } from '../../types/chat';

interface SettingsPaneProps {
  onSignOutRequest?: () => void;
  embedded?: boolean;
}

export const SettingsPane: React.FC<SettingsPaneProps> = ({
  embedded = false,
}) => {
  const { settings, updateUserSettings } = useAuth();
  const { preference, customTheme, setThemePreference } = useTheme();
  const { showToast } = useToast();

  const [newPassword, setNewPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);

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

  const handleToggle = async (
    key:
      | 'desktop_notifications'
      | 'sound_enabled'
      | 'show_online_status'
      | 'show_read_receipts'
      | 'allow_search_by_name'
      | 'show_deleted_notice'
      | 'enter_to_send',
    value: boolean
  ) => {
    if (key === 'desktop_notifications' && value && 'Notification' in window) {
      if (Notification.permission === 'default') {
        await Notification.requestPermission().catch(() => undefined);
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
    if (newPassword.length < 8) {
      showToast('Password must be at least 8 characters.', 'error');
      return;
    }
    setUpdatingPassword(true);
    try {
      await authService.updatePassword(newPassword);
      setNewPassword('');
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

  const activeTheme = preference;

  return (
    <div className="flex h-full flex-col bg-[var(--cf-surface)]">
      {!embedded && (
        <div className="border-b border-[var(--cf-border)] px-4 py-3.5">
          <h1 className="font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
            Settings
          </h1>
          <p className="mt-0.5 text-xs text-[var(--cf-muted)]">
            Appearance, notifications, privacy, and account security
          </p>
        </div>
      )}

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--cf-border)]">
        {/* Theme */}
        <section className="p-4 space-y-3">
          <h2 className="text-xs font-semibold text-[var(--cf-muted)]">Appearance</h2>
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
            <CustomThemeEditor onPersistCustomTheme={handlePersistCustomTheme} />
          )}
        </section>

        {/* Notifications & Composer */}
        <section className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--cf-muted)]">
            <Bell className="h-3.5 w-3.5" />
            <span>Notifications &amp; Messaging</span>
          </div>

          <ToggleRow
            label="Desktop alerts"
            description="Show browser notifications for unmuted threads"
            checked={settings?.desktop_notifications ?? true}
            onChange={(v) => handleToggle('desktop_notifications', v)}
          />
          <ToggleRow
            label="Notification chime"
            description="Play subtle tone on incoming messages"
            checked={settings?.sound_enabled ?? true}
            onChange={(v) => handleToggle('sound_enabled', v)}
          />
          <ToggleRow
            label="Enter to send"
            description="Press Enter to send, Shift+Enter for new line"
            checked={settings?.enter_to_send ?? true}
            onChange={(v) => handleToggle('enter_to_send', v)}
          />
        </section>

        {/* Privacy */}
        <section className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--cf-muted)]">
            <Eye className="h-3.5 w-3.5" />
            <span>Privacy</span>
          </div>

          <ToggleRow
            label="Share online status"
            description="Let contacts see when you are active"
            checked={settings?.show_online_status ?? true}
            onChange={(v) => handleToggle('show_online_status', v)}
          />
          <ToggleRow
            label="Send read receipts"
            description="Confirm when you have read incoming messages"
            checked={settings?.show_read_receipts ?? true}
            onChange={(v) => handleToggle('show_read_receipts', v)}
          />
          <ToggleRow
            label="Allow search by name"
            description="Let others find you by your name; otherwise your full @username is required"
            checked={settings?.allow_search_by_name ?? false}
            onChange={(v) => handleToggle('allow_search_by_name', v)}
          />
          <ToggleRow
            label="Show deleted message notice"
            description='Show "This message was deleted" when you delete for everyone. Turn off to remove it silently without notifying others.'
            checked={settings?.show_deleted_notice ?? true}
            onChange={(v) => handleToggle('show_deleted_notice', v)}
          />
        </section>

        {/* Account Security */}
        <section className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--cf-muted)]">
            <Lock className="h-3.5 w-3.5" />
            <span>Account Security</span>
          </div>

          <form onSubmit={handlePasswordChange} className="space-y-2">
            <label
              htmlFor="settings-new-password"
              className="block text-xs font-medium text-[var(--cf-ink)]"
            >
              Change password
            </label>
            <div className="flex gap-2">
              <input
                id="settings-new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="min-w-0 flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={updatingPassword || !newPassword}
                className="whitespace-nowrap shrink-0 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-medium text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
              >
                {updatingPassword ? 'Saving...' : 'Update'}
              </button>
            </div>
          </form>
        </section>
      </div>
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
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[#F5F0E5] transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-1'
        }`}
      />
    </button>
  </label>
);
