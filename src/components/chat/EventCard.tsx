import React from 'react';
import { CalendarPlus, Clock, MapPin } from 'lucide-react';
import {
  downloadEventIcs,
  formatEventDateShort,
  type EventPayload,
} from '../../utils/richMessageHelpers';

interface EventCardProps {
  event: EventPayload;
  isOwn: boolean;
}

export const EventCard: React.FC<EventCardProps> = ({ event, isOwn }) => {
  const parsed = new Date(`${event.date}T${event.time || '12:00'}:00`);
  const validDate = !Number.isNaN(parsed.getTime());
  const monthLabel = validDate
    ? parsed.toLocaleDateString(undefined, { month: 'short' }).toUpperCase()
    : 'EVT';
  const dayLabel = validDate ? String(parsed.getDate()) : '•';
  const formattedWhen = formatEventDateShort(event.date, event.time);

  return (
    <div
      className="min-w-[230px] max-w-[295px] space-y-2.5"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-start gap-3">
        {/* Calendar Leaf Badge */}
        <div
          className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border text-center ${
            isOwn
              ? 'border-[var(--cf-bubble-out-ink)]/25 bg-[var(--cf-bubble-out-ink)]/12'
              : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]'
          }`}
        >
          <span
            className={`w-full py-0.5 text-[9.5px] font-bold tracking-wider ${
              isOwn
                ? 'bg-[var(--cf-bubble-out-ink)]/22 text-[var(--cf-bubble-out-ink)]'
                : 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink,#F5F0E5)]'
            }`}
          >
            {monthLabel}
          </span>
          <span className="flex-1 flex items-center justify-center text-base font-bold leading-none tabular-nums">
            {dayLabel}
          </span>
        </div>

        {/* Details */}
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold leading-snug break-words">
            {event.title}
          </p>
          <p
            className={`mt-0.5 flex items-center gap-1 text-[11.5px] ${
              isOwn ? 'text-[var(--cf-bubble-out-ink)]/80' : 'text-[var(--cf-muted)]'
            }`}
          >
            <Clock className="h-3 w-3 shrink-0" />
            <span className="truncate">{formattedWhen}</span>
          </p>
          {event.location && (
            <p
              className={`mt-0.5 flex items-center gap-1 text-[11.5px] ${
                isOwn ? 'text-[var(--cf-bubble-out-ink)]/80' : 'text-[var(--cf-muted)]'
              }`}
            >
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">{event.location}</span>
            </p>
          )}
        </div>
      </div>

      {event.description && (
        <p
          className={`text-xs leading-relaxed whitespace-pre-wrap break-words ${
            isOwn ? 'text-[var(--cf-bubble-out-ink)]/85' : 'text-[var(--cf-ink)]/85'
          }`}
        >
          {event.description}
        </p>
      )}

      <button
        type="button"
        onClick={() => downloadEventIcs(event)}
        className={`flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-semibold transition-colors ${
          isOwn
            ? 'border-[var(--cf-bubble-out-ink)]/25 bg-[var(--cf-bubble-out-ink)]/14 text-[var(--cf-bubble-out-ink)] hover:bg-[var(--cf-bubble-out-ink)]/22'
            : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-accent)] hover:bg-[var(--cf-surface-hover)]'
        }`}
      >
        <CalendarPlus className="h-3.5 w-3.5" />
        <span>Add to Calendar</span>
      </button>
    </div>
  );
};
