import React, { useState } from 'react';
import { Flag, ShieldCheck, X } from 'lucide-react';
import { moderationService, REPORT_REASONS } from '../../services/moderationService';
import { useToast } from '../../contexts/ToastContext';
import type { ReportReason, ReportTargetType } from '../../types/chat';

interface ReportModalProps {
  open: boolean;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel?: string;
  communityId?: string | null;
  onClose: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  open,
  targetType,
  targetId,
  targetLabel,
  communityId,
  onClose,
}) => {
  const { showToast } = useToast();
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await moderationService.submitReport({
        targetType,
        targetId,
        reason,
        details,
        communityId,
      });
      showToast('Report submitted confidentially for review.', 'success');
      setDetails('');
      setReason('spam');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Submit Report"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Flag className="h-4 w-4 text-[var(--cf-danger)]" />
            <h2 className="font-serif-editorial text-lg font-semibold">
              Report {targetType.replace('_', ' ')}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close report modal"
            className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-surface-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {targetLabel && (
            <p className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-muted)]">
              Reporting: <span className="font-medium text-[var(--cf-ink)]">{targetLabel}</span>
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="report-reason"
              className="block text-xs font-medium text-[var(--cf-ink)]"
            >
              Reason
            </label>
            <select
              id="report-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value as ReportReason)}
              className="mt-1.5 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-sm text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
            >
              {REPORT_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="report-details"
              className="block text-xs font-medium text-[var(--cf-ink)]"
            >
              Additional context (optional)
            </label>
            <textarea
              id="report-details"
              rows={3}
              maxLength={1000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Explain what happened or include helpful details for moderators..."
              className="mt-1.5 w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
            />
          </div>

          <p className="flex items-start gap-2 rounded-lg bg-[var(--cf-canvas)] px-3 py-2 text-[11px] leading-relaxed text-[var(--cf-muted)]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
            <span>
              Your report is confidential. The reported account cannot see who submitted this report.
            </span>
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--cf-border)] px-5 py-3.5">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg border border-[var(--cf-border)] px-3.5 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[var(--cf-danger)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Report'}
          </button>
        </div>
      </form>
    </div>
  );
};
