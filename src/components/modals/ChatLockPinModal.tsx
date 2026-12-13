import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import { hashChatLockPin } from '../../services/chatControlService';

interface ChatLockPinModalProps {
  open: boolean;
  mode: 'setup' | 'unlock';
  expectedPinHash?: string | null;
  subtitle?: string;
  onSuccess: (newPinHash?: string) => Promise<void> | void;
  onClose: () => void;
}

export const ChatLockPinModal: React.FC<ChatLockPinModalProps> = ({
  open,
  mode,
  expectedPinHash,
  subtitle,
  onSuccess,
  onClose,
}) => {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setPin('');
      setConfirmPin('');
      setError(null);
      setBusy(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{4,6}$/.test(pin)) {
      setError('Enter a 4 to 6 digit numeric PIN.');
      return;
    }

    if (mode === 'setup') {
      if (pin !== confirmPin) {
        setError('PINs do not match.');
        return;
      }
      setBusy(true);
      try {
        const hash = await hashChatLockPin(pin);
        await onSuccess(hash);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Unable to save PIN.');
      } finally {
        setBusy(false);
      }
      return;
    }

    // Unlock mode
    setBusy(true);
    try {
      const enteredHash = await hashChatLockPin(pin);
      if (expectedPinHash && enteredHash !== expectedPinHash) {
        setError('Incorrect PIN. Try again.');
        setPin('');
        return;
      }
      await onSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to unlock.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="chat-lock-pin-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-5 text-[var(--cf-ink)] shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] pb-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
              {mode === 'setup' ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
            </span>
            <h2
              id="chat-lock-pin-title"
              className="font-serif-editorial text-base font-semibold"
            >
              {mode === 'setup' ? 'Set Chat Lock PIN' : 'Unlock Locked Chats'}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[var(--cf-muted)]">
          {subtitle ||
            (mode === 'setup'
              ? 'Create a 4–6 digit PIN to keep locked chats hidden from your main inbox.'
              : 'Enter your Chat Lock PIN to view your locked chats.')}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]"
          >
            {error}
          </div>
        )}

        <div className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="chat-lock-pin-input"
              className="block text-xs font-medium text-[var(--cf-ink)]"
            >
              {mode === 'setup' ? 'New PIN (4–6 digits)' : 'PIN'}
            </label>
            <input
              id="chat-lock-pin-input"
              type="password"
              inputMode="numeric"
              autoFocus
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••"
              className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-center font-mono text-lg tracking-[0.45em] text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
            />
          </div>

          {mode === 'setup' && (
            <div>
              <label
                htmlFor="chat-lock-pin-confirm"
                className="block text-xs font-medium text-[var(--cf-ink)]"
              >
                Confirm PIN
              </label>
              <input
                id="chat-lock-pin-confirm"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmPin}
                onChange={(e) =>
                  setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="••••"
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-center font-mono text-lg tracking-[0.45em] text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || pin.length < 4 || (mode === 'setup' && confirmPin.length < 4)}
            className="flex-1 rounded-lg bg-[var(--cf-accent)] px-3 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
          >
            {busy ? 'Please wait...' : mode === 'setup' ? 'Save PIN' : 'Unlock'}
          </button>
        </div>
      </form>
    </div>
  );
};
