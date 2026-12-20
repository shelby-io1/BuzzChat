import React, { useMemo } from 'react';
import { Calendar, CheckCircle2, Clock, Copy, MapPin, QrCode, X } from 'lucide-react';
import { generateQrMatrix } from '../../utils/qrCode';
import { encodeEventPassQr } from '../../utils/eventPresets';
import { useToast } from '../../contexts/ToastContext';
import type { BuzzEvent, EventRegistration } from '../../types/chat';

interface EventPassQrModalProps {
  open: boolean;
  event: BuzzEvent;
  registration: EventRegistration | null;
  onClose: () => void;
}

export const EventPassQrModal: React.FC<EventPassQrModalProps> = ({
  open,
  event,
  registration,
  onClose,
}) => {
  const { showToast } = useToast();

  const qrMatrix = useMemo(() => {
    if (!registration) return [];
    return generateQrMatrix(encodeEventPassQr(event.id, registration.pass_code));
  }, [event.id, registration]);

  if (!open || !registration) return null;

  const startDate = new Date(event.starts_at);
  const dateLabel = startDate.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timeLabel = startDate.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(registration.pass_code);
      showToast('Pass code copied!', 'success');
    } catch {
      showToast('Could not copy pass code.', 'error');
    }
  };

  const statusBadge = registration.checked_in
    ? { label: 'Checked In', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30' }
    : registration.status === 'approved'
      ? { label: 'Confirmed Pass', cls: 'bg-white/15 text-[#F5F0E5] border-white/20' }
      : registration.status === 'pending'
        ? { label: 'Pending Approval', cls: 'bg-amber-500/20 text-amber-200 border-amber-400/30' }
        : registration.status === 'waitlist'
          ? { label: 'Waitlisted', cls: 'bg-sky-500/20 text-sky-200 border-sky-400/30' }
          : { label: registration.status, cls: 'bg-red-500/20 text-red-200 border-red-400/30' };

  const moduleSize = qrMatrix.length > 0 ? 180 / qrMatrix.length : 4;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Event Entry Pass"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] shadow-2xl"
      >
        {/* Top Ticket Header */}
        <div
          className="relative px-5 pt-4 pb-5 text-[#F5F0E5]"
          style={{
            background: `linear-gradient(135deg, ${event.cover_color || '#3D4B59'}, #1B211C)`,
          }}
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/80">
              <QrCode className="h-3.5 w-3.5" />
              <span>Event Entry Pass</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close pass"
              className="rounded-lg p-1 text-white/75 hover:bg-white/15 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <h2 className="mt-2 font-serif-editorial text-lg font-semibold leading-snug">
            {event.title}
          </h2>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/80">
            <span className="inline-flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              {dateLabel} · {timeLabel}
            </span>
            {event.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                {event.location}
              </span>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${statusBadge.cls}`}
            >
              {registration.checked_in ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <Clock className="h-3 w-3" />
              )}
              <span>{statusBadge.label}</span>
            </span>
            {registration.tier && registration.tier !== 'general' && (
              <span className="inline-flex items-center rounded-full border border-amber-300/40 bg-amber-400/20 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-amber-200">
                {registration.tier}
              </span>
            )}
          </div>
        </div>

        {/* QR Body */}
        <div className="flex flex-col items-center p-5 text-center space-y-3">
          <div className="rounded-2xl border border-[var(--cf-border)] bg-white p-3.5 shadow-sm">
            {qrMatrix.length > 0 && (
              <svg
                width={180}
                height={180}
                viewBox="0 0 180 180"
                role="img"
                aria-label={`QR pass ${registration.pass_code}`}
              >
                <rect width="180" height="180" fill="#FFFFFF" />
                {qrMatrix.map((row, r) =>
                  row.map((dark, c) =>
                    dark ? (
                      <rect
                        key={`${r}-${c}`}
                        x={c * moduleSize}
                        y={r * moduleSize}
                        width={moduleSize + 0.15}
                        height={moduleSize + 0.15}
                        fill="#141915"
                      />
                    ) : null
                  )
                )}
              </svg>
            )}
          </div>

          <div className="space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-[var(--cf-muted)]">
              Pass Code
            </p>
            <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3.5 py-1.5">
              <span className="font-mono text-base font-bold tracking-widest text-[var(--cf-ink)]">
                {registration.pass_code}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                title="Copy pass code"
                className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Registered Details */}
          {Object.keys(registration.form_data || {}).length > 0 && (
            <div className="w-full rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3 text-left text-xs space-y-1">
              {Object.entries(registration.form_data).map(([k, v]) =>
                v ? (
                  <div key={k} className="flex items-center justify-between gap-2">
                    <span className="capitalize text-[var(--cf-muted)]">
                      {k.replace(/_/g, ' ')}
                    </span>
                    <span className="truncate font-medium text-[var(--cf-ink)]">{v}</span>
                  </div>
                ) : null
              )}
            </div>
          )}

          <p className="text-[11px] leading-relaxed text-[var(--cf-muted)]">
            {registration.checked_in
              ? `Checked in at ${
                  registration.checked_in_at
                    ? new Date(registration.checked_in_at).toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                      })
                    : 'event desk'
                }.`
              : registration.status === 'approved'
                ? 'Show this QR pass or code to the Registration or Security team at the entrance.'
                : 'Your QR pass will activate for check-in once your registration is approved.'}
          </p>
        </div>
      </div>
    </div>
  );
};
