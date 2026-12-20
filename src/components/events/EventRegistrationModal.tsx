import React, { useEffect, useState } from 'react';
import { ClipboardCheck, X } from 'lucide-react';
import { DEFAULT_REGISTRATION_FIELDS } from '../../services/eventService';
import type { BuzzEvent, EventRegistration } from '../../types/chat';

interface EventRegistrationModalProps {
  open: boolean;
  event: BuzzEvent;
  existingRegistration: EventRegistration | null;
  onClose: () => void;
  onSubmit: (formData: Record<string, string>) => Promise<void>;
}

export const EventRegistrationModal: React.FC<EventRegistrationModalProps> = ({
  open,
  event,
  existingRegistration,
  onClose,
  onSubmit,
}) => {
  const baseFields =
    event.registration_fields && event.registration_fields.length > 0
      ? event.registration_fields
      : DEFAULT_REGISTRATION_FIELDS;

  const fields = event.team_registration_enabled
    ? [
        { key: 'team_name', label: 'Team / Squad Name', required: true },
        { key: 'teammates', label: 'Teammates (Names or @usernames)', required: false },
        ...baseFields,
      ]
    : baseFields;

  const [values, setValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const initial: Record<string, string> = {};
    for (const f of fields) {
      initial[f.key] = existingRegistration?.form_data?.[f.key] ?? '';
    }
    setValues(initial);
    setNotes(existingRegistration?.form_data?.notes ?? '');
    setError(null);
  }, [open, fields, existingRegistration]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    for (const f of fields) {
      if (f.required && !values[f.key]?.trim()) {
        setError(`Please fill in ${f.label}.`);
        return;
      }
    }

    const payload: Record<string, string> = {};
    for (const f of fields) {
      const v = (values[f.key] ?? '').trim();
      if (v) payload[f.key] = v;
    }
    if (notes.trim()) {
      payload.notes = notes.trim();
    }

    setSaving(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to complete registration.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Register for Event"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <ClipboardCheck className="h-4.5 w-4.5 shrink-0 text-[var(--cf-accent)]" />
            <div className="min-w-0">
              <h2 className="font-serif-editorial text-base font-semibold text-[var(--cf-ink)]">
                {existingRegistration && existingRegistration.status !== 'cancelled'
                  ? 'Update Registration'
                  : 'Register for Event'}
              </h2>
              <p className="truncate text-[11px] text-[var(--cf-muted)]">{event.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-3.5">
          {error && (
            <div className="rounded-xl border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]">
              {error}
            </div>
          )}

          {event.require_approval && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11.5px] text-[var(--cf-ink)]">
              This event requires organizer or Registration Team approval. You’ll receive your QR entry pass once approved.
            </div>
          )}

          {fields.map((field) => (
            <div key={field.key}>
              <label className="block text-xs font-semibold text-[var(--cf-ink)]">
                {field.label} {field.required && <span className="text-[var(--cf-danger)]">*</span>}
              </label>
              <input
                type="text"
                required={field.required}
                maxLength={120}
                value={values[field.key] ?? ''}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                }
                placeholder={`Enter your ${field.label.toLowerCase()}`}
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
            </div>
          ))}

          <div>
            <label className="block text-xs font-semibold text-[var(--cf-ink)]">
              Additional Notes (optional)
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Dietary preferences, accessibility needs, or team role..."
              className="mt-1 w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
            >
              {saving
                ? 'Submitting...'
                : existingRegistration && existingRegistration.status !== 'cancelled'
                  ? 'Save Details'
                  : 'Complete Registration'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
