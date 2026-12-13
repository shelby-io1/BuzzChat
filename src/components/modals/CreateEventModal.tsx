import React, { useEffect, useState } from 'react';
import { Calendar, Clock, MapPin, Send, X } from 'lucide-react';
import type { EventPayload } from '../../utils/richMessageHelpers';

interface CreateEventModalProps {
  open: boolean;
  onClose: () => void;
  onCreateEvent: (payload: EventPayload) => Promise<void>;
}

function getDefaultDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultTime(): string {
  const now = new Date();
  const nextHour = (now.getHours() + 1) % 24;
  return `${String(nextHour).padStart(2, '0')}:00`;
}

export const CreateEventModal: React.FC<CreateEventModalProps> = ({
  open,
  onClose,
  onCreateEvent,
}) => {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(getDefaultDate);
  const [time, setTime] = useState(getDefaultTime);
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setDate(getDefaultDate());
    setTime(getDefaultTime());
    setLocation('');
    setDescription('');
    setSubmitting(false);
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, submitting]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Please enter an event name.');
      return;
    }
    if (!date) {
      setError('Please pick a date.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onCreateEvent({
        title: cleanTitle,
        date,
        time: time || '12:00',
        location: location.trim() || undefined,
        description: description.trim() || undefined,
      });
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to create event right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-event-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EC4899]/15 text-[#EC4899]">
              <Calendar className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="create-event-title"
                className="font-serif-editorial text-base font-semibold leading-tight"
              >
                Create Event
              </h2>
              <p className="text-[11px] text-[var(--cf-muted)]">
                Share a scheduled event with calendar export
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close create event modal"
            className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[78vh] overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-[var(--cf-danger)]/35 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="event-title-input"
              className="block text-xs font-semibold text-[var(--cf-ink)] mb-1.5"
            >
              Event name
            </label>
            <input
              id="event-title-input"
              type="text"
              autoFocus
              maxLength={120}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Weekend Hangout, Sprint Planning..."
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2.5 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="event-date-input"
                className="flex items-center gap-1 text-xs font-semibold text-[var(--cf-ink)] mb-1.5"
              >
                <Calendar className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                <span>Date</span>
              </label>
              <input
                id="event-date-input"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="event-time-input"
                className="flex items-center gap-1 text-xs font-semibold text-[var(--cf-ink)] mb-1.5"
              >
                <Clock className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
                <span>Time</span>
              </label>
              <input
                id="event-time-input"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="event-location-input"
              className="flex items-center gap-1 text-xs font-semibold text-[var(--cf-ink)] mb-1.5"
            >
              <MapPin className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
              <span>Location (optional)</span>
            </label>
            <input
              id="event-location-input"
              type="text"
              maxLength={140}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Venue, address, or meeting link"
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="event-desc-input"
              className="block text-xs font-semibold text-[var(--cf-ink)] mb-1.5"
            >
              Description (optional)
            </label>
            <textarea
              id="event-desc-input"
              rows={2}
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add agenda, notes, or details..."
              className="w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? 'Sending...' : 'Send Event'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
