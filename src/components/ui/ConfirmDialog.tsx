import React, { useEffect } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open || loading) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-5 sm:p-6 text-[var(--cf-ink)]"
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id="confirm-dialog-title"
          className="font-serif-editorial text-lg font-semibold text-[var(--cf-ink)]"
        >
          {title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--cf-muted)]">{description}</p>
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 sm:gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="whitespace-nowrap shrink-0 rounded-lg border border-[var(--cf-border)] bg-transparent px-4 py-2 text-sm font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`whitespace-nowrap shrink-0 rounded-lg px-4 py-2 text-sm font-medium text-[#F5F0E5] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 ${
              destructive
                ? 'bg-[#9B3B32] hover:bg-[#822F27] focus-visible:outline-[#9B3B32]'
                : 'bg-[var(--cf-accent)] hover:bg-[var(--cf-accent-hover)] focus-visible:outline-[var(--cf-accent)]'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
