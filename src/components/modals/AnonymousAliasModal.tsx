import React, { useEffect, useState } from 'react';
import { EyeOff, Lock, Shuffle, X } from 'lucide-react';
import {
  ANONYMOUS_COLORS,
  ANONYMOUS_EMOJIS,
  encodeAnonymousAvatar,
  generateRandomAlias,
  parseAnonymousAvatar,
} from '../../utils/anonymousHelpers';

interface AnonymousAliasModalProps {
  open: boolean;
  groupTitle: string;
  initialAlias?: string | null;
  initialAvatar?: string | null;
  isFirstJoin: boolean;
  isLockedByAdmin?: boolean;
  onSave: (params: { alias: string; avatar: string }) => Promise<void>;
  onClose: () => void;
}

export const AnonymousAliasModal: React.FC<AnonymousAliasModalProps> = ({
  open,
  groupTitle,
  initialAlias,
  initialAvatar,
  isFirstJoin,
  isLockedByAdmin = false,
  onSave,
  onClose,
}) => {
  const [alias, setAlias] = useState('');
  const [emoji, setEmoji] = useState(ANONYMOUS_EMOJIS[0]);
  const [color, setColor] = useState(ANONYMOUS_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const seed = initialAlias || generateRandomAlias();
    setAlias(initialAlias?.trim() || seed);
    const parsed = parseAnonymousAvatar(initialAvatar, seed);
    setEmoji(parsed.emoji);
    setColor(parsed.color);
    setError(null);
    setSaving(false);
  }, [open, initialAlias, initialAvatar]);

  useEffect(() => {
    if (!open || isFirstJoin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isFirstJoin, saving, onClose]);

  if (!open) return null;

  const handleRandomize = () => {
    setAlias(generateRandomAlias());
    setEmoji(
      ANONYMOUS_EMOJIS[Math.floor(Math.random() * ANONYMOUS_EMOJIS.length)]
    );
    setColor(
      ANONYMOUS_COLORS[Math.floor(Math.random() * ANONYMOUS_COLORS.length)]
    );
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = alias.trim();
    if (clean.length < 2 || clean.length > 28) {
      setError('Anonymous name must be between 2 and 28 characters.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({
        alias: clean,
        avatar: encodeAnonymousAvatar(emoji, color),
      });
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to save anonymous identity.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="anon-alias-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={() => {
        if (!saving && !isFirstJoin) onClose();
      }}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#8B5CF6]/15 text-[#8B5CF6]">
              <EyeOff className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="anon-alias-title"
                className="font-serif-editorial text-base font-semibold leading-tight"
              >
                {isFirstJoin ? 'Choose Your Anonymous Identity' : 'Edit Anonymous Identity'}
              </h2>
              <p className="truncate text-[11px] text-[var(--cf-muted)]">
                For {groupTitle}
              </p>
            </div>
          </div>
          {!isFirstJoin && (
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Live Identity Preview */}
          <div className="flex items-center gap-3.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3.5">
            <div
              style={{ backgroundColor: color }}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-2xl shadow-sm select-none"
            >
              {emoji}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-[var(--cf-muted)]">
                Others in this group will see you as
              </p>
              <p className="truncate text-sm font-semibold text-[var(--cf-ink)]">
                {alias.trim() || 'Mystery Member'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)]/60 px-3 py-2 text-[11.5px] text-[var(--cf-muted)]">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
            <span>
              Full anonymity is active — even group admins only see your chosen alias and mask, never your real name or photo.
              {isLockedByAdmin && isFirstJoin
                ? ' Note: aliases are locked after joining this group.'
                : ''}
            </span>
          </div>

          {error && (
            <div className="rounded-lg border border-[var(--cf-danger)]/35 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]">
              {error}
            </div>
          )}

          {/* Alias Input + Randomize */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="anon-alias-input"
                className="text-xs font-semibold text-[var(--cf-ink)]"
              >
                Anonymous name
              </label>
              <button
                type="button"
                onClick={handleRandomize}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-[var(--cf-accent)] hover:bg-[var(--cf-surface)]"
              >
                <Shuffle className="h-3 w-3" />
                <span>Randomize</span>
              </button>
            </div>
            <input
              id="anon-alias-input"
              type="text"
              autoFocus
              maxLength={28}
              value={alias}
              onChange={(e) => {
                setAlias(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. SilentOwl, VelvetFox..."
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2.5 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
            />
          </div>

          {/* Mask Emoji Picker */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              Mask icon
            </p>
            <div className="grid grid-cols-5 gap-1.5">
              {ANONYMOUS_EMOJIS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setEmoji(item)}
                  className={`flex h-9 items-center justify-center rounded-lg border text-lg transition-all ${
                    emoji === item
                      ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)]/15 scale-105'
                      : 'border-[var(--cf-border)] bg-[var(--cf-surface)] hover:bg-[var(--cf-surface-hover)]'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          {/* Mask Color Picker */}
          <div>
            <p className="mb-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              Badge color
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {ANONYMOUS_COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  aria-label={`Color ${swatch}`}
                  onClick={() => setColor(swatch)}
                  style={{ backgroundColor: swatch }}
                  className={`h-7 w-7 rounded-full transition-transform ${
                    color === swatch
                      ? 'scale-110 ring-2 ring-[var(--cf-ink)] ring-offset-2 ring-offset-[var(--cf-canvas)]'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3.5 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
            >
              {isFirstJoin ? 'Leave' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving || alias.trim().length < 2}
              className="rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
            >
              {saving
                ? 'Saving...'
                : isFirstJoin
                  ? 'Enter Anonymously'
                  : 'Save Identity'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
