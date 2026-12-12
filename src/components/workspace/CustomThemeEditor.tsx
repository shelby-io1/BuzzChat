import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCheck,
  Image as ImageIcon,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { storageService } from '../../services/storageService';
import {
  THEME_PRESETS,
  WALLPAPER_PATTERNS,
  contrastRatio,
  getWallpaperPatternStyle,
  pickReadableText,
} from '../../utils/themePresets';
import { isSafeUrl } from '../../utils/formatters';
import type { CustomThemeConfig } from '../../types/chat';

interface CustomThemeEditorProps {
  onPersistCustomTheme: (config: CustomThemeConfig) => Promise<void>;
}

type ColorFieldKey =
  | 'canvas'
  | 'surface'
  | 'rail'
  | 'border'
  | 'bubbleOut'
  | 'bubbleOutInk'
  | 'bubbleIn'
  | 'bubbleInInk'
  | 'accent'
  | 'ink'
  | 'muted';

const COLOR_GROUPS: Array<{
  title: string;
  fields: Array<{ key: ColorFieldKey; label: string }>;
}> = [
  {
    title: 'Layout & Surfaces',
    fields: [
      { key: 'canvas', label: 'Chat Background' },
      { key: 'surface', label: 'Sidebar & Panels' },
      { key: 'rail', label: 'Navigation Bar' },
      { key: 'border', label: 'Borders & Lines' },
    ],
  },
  {
    title: 'Chat Bubbles',
    fields: [
      { key: 'bubbleOut', label: 'My Bubble' },
      { key: 'bubbleOutInk', label: 'My Text' },
      { key: 'bubbleIn', label: 'Their Bubble' },
      { key: 'bubbleInInk', label: 'Their Text' },
    ],
  },
  {
    title: 'Accent & Typography',
    fields: [
      { key: 'accent', label: 'Accent & Buttons' },
      { key: 'ink', label: 'Main Text' },
      { key: 'muted', label: 'Secondary Text' },
    ],
  },
];

export const CustomThemeEditor: React.FC<CustomThemeEditorProps> = ({
  onPersistCustomTheme,
}) => {
  const { user } = useAuth();
  const { customTheme, setCustomTheme, resetCustomTheme } = useTheme();
  const { showToast } = useToast();
  const wallpaperInputRef = useRef<HTMLInputElement>(null);

  const [uploadingWallpaper, setUploadingWallpaper] = useState(false);
  const [saving, setSaving] = useState(false);

  const lowContrast = useMemo(() => {
    return (
      contrastRatio(customTheme.ink, customTheme.surface) < 3.5 ||
      contrastRatio(customTheme.ink, customTheme.canvas) < 3.5
    );
  }, [customTheme.ink, customTheme.surface, customTheme.canvas]);

  const patternStyle = useMemo(
    () => getWallpaperPatternStyle(customTheme.wallpaperPattern, customTheme.muted),
    [customTheme.wallpaperPattern, customTheme.muted]
  );

  const handleApplyPreset = async (presetConfig: CustomThemeConfig) => {
    const next: CustomThemeConfig = {
      ...presetConfig,
      wallpaperImageUrl: null,
    };
    setCustomTheme(next);
    try {
      await onPersistCustomTheme(next);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Database save failed.';
      showToast(
        `Applied preview, but failed to save to database (${msg}).`,
        'error'
      );
    }
  };

  const handleColorChange = (key: ColorFieldKey, value: string) => {
    const patch: Partial<CustomThemeConfig> = {
      [key]: value,
      presetId: undefined,
    };

    // Smart auto-contrast helper when changing bubble backgrounds so text never becomes invisible
    if (key === 'bubbleOut' && contrastRatio(value, customTheme.bubbleOutInk) < 3.2) {
      patch.bubbleOutInk = pickReadableText(value);
    }
    if (key === 'bubbleIn' && contrastRatio(value, customTheme.bubbleInInk) < 3.2) {
      patch.bubbleInInk = pickReadableText(value);
    }

    setCustomTheme({ ...customTheme, ...patch });
  };

  const handleWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    setUploadingWallpaper(true);
    try {
      const publicUrl = await storageService.uploadWallpaper(user.id, file);
      const next: CustomThemeConfig = {
        ...customTheme,
        wallpaperImageUrl: publicUrl,
      };
      setCustomTheme(next);
      await onPersistCustomTheme(next);
      showToast('Chat wallpaper updated.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not upload wallpaper.',
        'error'
      );
    } finally {
      setUploadingWallpaper(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onPersistCustomTheme(customTheme);
      showToast('Custom theme saved to your account.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Database save failed.';
      showToast(
        `Could not save custom theme to database (${msg}). Run the custom_theme SQL migration in Supabase.`,
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const defaults = resetCustomTheme();
    try {
      await onPersistCustomTheme(defaults);
      showToast('Reset to default BuzzChat theme.', 'info');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Database save failed.';
      showToast(`Reset locally, but database save failed (${msg}).`, 'error');
    }
  };

  const hasPhotoWallpaper = isSafeUrl(customTheme.wallpaperImageUrl);

  return (
    <div className="space-y-4 pt-1">
      {/* Live Mini Chat Preview (WhatsApp / Instagram style) */}
      <div className="overflow-hidden rounded-xl border border-[var(--cf-border)]">
        <div
          className="flex items-center justify-between border-b px-3 py-2 text-[11px] font-medium"
          style={{
            backgroundColor: customTheme.surface,
            borderColor: customTheme.border,
            color: customTheme.ink,
          }}
        >
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: customTheme.accent }}
            />
            <span>Live Chat Preview</span>
          </div>
          <span style={{ color: customTheme.muted }}>Online</span>
        </div>

        <div
          className="relative space-y-2 p-3"
          style={{
            backgroundColor: customTheme.canvas,
            ...(hasPhotoWallpaper ? {} : patternStyle),
          }}
        >
          {hasPhotoWallpaper && (
            <>
              <div
                className="pointer-events-none absolute inset-0 bg-cover bg-center"
                style={{ backgroundImage: `url(${customTheme.wallpaperImageUrl})` }}
              />
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundColor: '#000000',
                  opacity: customTheme.wallpaperDim,
                }}
              />
            </>
          )}

          <div className="relative z-10 flex justify-start">
            <div
              className="max-w-[78%] rounded-xl border px-3 py-1.5 text-xs"
              style={{
                backgroundColor: customTheme.bubbleIn,
                color: customTheme.bubbleInInk,
                borderColor: customTheme.border,
              }}
            >
              <p>Hey! Love your custom chat theme</p>
              <p className="mt-0.5 text-right text-[10px] opacity-70">10:14 AM</p>
            </div>
          </div>

          <div className="relative z-10 flex justify-end">
            <div
              className="max-w-[78%] rounded-xl px-3 py-1.5 text-xs"
              style={{
                backgroundColor: customTheme.bubbleOut,
                color: customTheme.bubbleOutInk,
              }}
            >
              <p>Every color &amp; wallpaper is customizable!</p>
              <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] opacity-80">
                <span>10:15 AM</span>
                <CheckCheck className="h-3 w-3 text-[#38BDF8]" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Curated Presets (Instagram / WhatsApp inspired) */}
      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
          Theme Presets
        </p>
        <div className="grid grid-cols-2 gap-2">
          {THEME_PRESETS.map((preset) => {
            const selected = customTheme.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => void handleApplyPreset(preset.config)}
                className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                  selected
                    ? 'border-[var(--cf-accent)] ring-1 ring-[var(--cf-accent)]'
                    : 'border-[var(--cf-border)] hover:border-[var(--cf-accent)]/60'
                }`}
              >
                {/* Mini Swatch Banner */}
                <div
                  className="flex h-11 w-full items-center justify-between gap-1.5 px-2.5 py-2"
                  style={{ backgroundColor: preset.config.canvas }}
                >
                  <div className="flex flex-1 flex-col gap-1">
                    <span
                      className="h-2 w-10 rounded-full"
                      style={{ backgroundColor: preset.config.bubbleIn }}
                    />
                    <span
                      className="ml-auto h-2 w-12 rounded-full"
                      style={{ backgroundColor: preset.config.bubbleOut }}
                    />
                  </div>
                  <span
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
                    style={{ backgroundColor: preset.config.accent }}
                  >
                    {selected && <Check className="h-2.5 w-2.5 text-white" />}
                  </span>
                </div>
                <div className="w-full bg-[var(--cf-canvas)] px-2.5 py-1.5">
                  <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                    {preset.name}
                  </p>
                  <p className="truncate text-[10px] text-[var(--cf-muted)]">
                    {preset.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Chat Wallpaper & Patterns (WhatsApp style) */}
      <div className="space-y-2.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-[var(--cf-ink)]">Chat Wallpaper</p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={uploadingWallpaper}
              onClick={() => wallpaperInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-1 text-[11px] font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] disabled:opacity-50"
            >
              <ImageIcon className="h-3 w-3 text-[var(--cf-accent)]" />
              <span>{uploadingWallpaper ? 'Uploading...' : 'Photo'}</span>
            </button>
            {hasPhotoWallpaper && (
              <button
                type="button"
                onClick={() => {
                  const next: CustomThemeConfig = {
                    ...customTheme,
                    wallpaperImageUrl: null,
                  };
                  setCustomTheme(next);
                  void onPersistCustomTheme(next);
                }}
                title="Remove wallpaper photo"
                aria-label="Remove wallpaper photo"
                className="rounded-md border border-[var(--cf-border)] bg-[var(--cf-surface)] p-1 text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <input
            ref={wallpaperInputRef}
            type="file"
            accept="image/*"
            onChange={handleWallpaperUpload}
            className="hidden"
          />
        </div>

        {/* Pattern Chips */}
        <div className="flex flex-wrap gap-1.5">
          {WALLPAPER_PATTERNS.map((pat) => {
            const active = !hasPhotoWallpaper && customTheme.wallpaperPattern === pat.id;
            return (
              <button
                key={pat.id}
                type="button"
                onClick={() => {
                  const next: CustomThemeConfig = {
                    ...customTheme,
                    wallpaperPattern: pat.id,
                    wallpaperImageUrl: null,
                  };
                  setCustomTheme(next);
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                }`}
              >
                {pat.label}
              </button>
            );
          })}
        </div>

        {/* Wallpaper Dimmer Slider when photo is active */}
        {hasPhotoWallpaper && (
          <div className="pt-1 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--cf-muted)]">
              <span>Wallpaper dimness</span>
              <span className="tabular-nums">{Math.round(customTheme.wallpaperDim * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={85}
              value={Math.round(customTheme.wallpaperDim * 100)}
              onChange={(e) =>
                setCustomTheme({
                  ...customTheme,
                  wallpaperDim: Number(e.target.value) / 100,
                })
              }
              className="w-full accent-[var(--cf-accent)]"
            />
          </div>
        )}
      </div>

      {/* Per-Element Color Pickers */}
      <div className="space-y-3">
        {COLOR_GROUPS.map((group) => (
          <div
            key={group.title}
            className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 space-y-2"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
              {group.title}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {group.fields.map(({ key, label }) => {
                const hex = customTheme[key];
                return (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 hover:bg-[var(--cf-surface-hover)] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-medium text-[var(--cf-ink)]">
                        {label}
                      </p>
                      <p className="font-mono text-[10px] uppercase text-[var(--cf-muted)]">
                        {hex}
                      </p>
                    </div>
                    <input
                      type="color"
                      value={hex}
                      onChange={(e) => handleColorChange(key, e.target.value)}
                      aria-label={label}
                      className="h-6 w-6 shrink-0 cursor-pointer rounded border border-[var(--cf-border)] bg-transparent p-0"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Low Contrast Safety Warning */}
      {lowContrast && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-600 dark:text-amber-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Low text contrast detected. Adjust Main Text or Background colors for easier reading,
            or click Reset.
          </span>
        </div>
      )}

      {/* Save / Reset Actions */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void handleReset()}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset</span>
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" />
          <span>{saving ? 'Saving...' : 'Save Custom Theme'}</span>
        </button>
      </div>
    </div>
  );
};
