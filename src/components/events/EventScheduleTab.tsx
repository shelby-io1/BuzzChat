import React, { useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  MapPin,
  Megaphone,
  Plus,
  Radio,
  Send,
  Trash2,
  User,
} from 'lucide-react';
import { formatConversationDate } from '../../utils/formatters';
import type {
  BuzzEvent,
  EventAnnouncement,
  EventBroadcastAudience,
  EventScheduleItem,
  EventScheduleStatus,
  EventTeam,
} from '../../types/chat';

interface EventScheduleTabProps {
  event: BuzzEvent;
  schedule: EventScheduleItem[];
  announcements: EventAnnouncement[];
  teams: EventTeam[];
  isHost: boolean;
  isStaff: boolean;
  onAddScheduleItem: (params: {
    title: string;
    startsAt: string;
    endsAt: string | null;
    location: string;
    ownerLabel: string;
    teamId: string | null;
    notes: string;
  }) => Promise<void>;
  onUpdateScheduleStatus: (itemId: string, status: EventScheduleStatus) => Promise<void>;
  onDeleteScheduleItem: (itemId: string) => Promise<void>;
  onSendBroadcast: (params: {
    title: string;
    body: string;
    audience: EventBroadcastAudience;
  }) => Promise<void>;
}

const AUDIENCE_LABELS: Record<EventBroadcastAudience, string> = {
  all_approved: 'All Approved Guests',
  checked_in: 'Checked-In Attendees',
  vip: 'VIP, Speakers & Sponsors',
  teams: 'Organizing Teams',
};

export const EventScheduleTab: React.FC<EventScheduleTabProps> = ({
  event,
  schedule,
  announcements,
  teams,
  isHost,
  isStaff,
  onAddScheduleItem,
  onUpdateScheduleStatus,
  onDeleteScheduleItem,
  onSendBroadcast,
}) => {
  const defaultDate = new Date(event.starts_at).toISOString().slice(0, 10);
  const [showAddSeg, setShowAddSeg] = useState(false);
  const [segTitle, setSegTitle] = useState('');
  const [segDate, setSegDate] = useState(defaultDate);
  const [segStartTime, setSegStartTime] = useState('10:00');
  const [segEndTime, setSegEndTime] = useState('10:30');
  const [segLocation, setSegLocation] = useState('');
  const [segOwner, setSegOwner] = useState('');
  const [segTeamId, setSegTeamId] = useState('');
  const [segNotes, setSegNotes] = useState('');
  const [savingSeg, setSavingSeg] = useState(false);

  const [showBroadcast, setShowBroadcast] = useState(false);
  const [bTitle, setBTitle] = useState('');
  const [bBody, setBBody] = useState('');
  const [bAudience, setBAudience] = useState<EventBroadcastAudience>('all_approved');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const teamMap = new Map(teams.map((t) => [t.id, t]));

  const handleCreateSegment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (segTitle.trim().length < 2 || savingSeg) return;
    const startObj = new Date(`${segDate}T${segStartTime}`);
    const endObj = segEndTime ? new Date(`${segDate}T${segEndTime}`) : null;
    if (Number.isNaN(startObj.getTime())) return;

    setSavingSeg(true);
    try {
      await onAddScheduleItem({
        title: segTitle.trim(),
        startsAt: startObj.toISOString(),
        endsAt: endObj && !Number.isNaN(endObj.getTime()) ? endObj.toISOString() : null,
        location: segLocation.trim(),
        ownerLabel: segOwner.trim(),
        teamId: segTeamId || null,
        notes: segNotes.trim(),
      });
      setSegTitle('');
      setSegLocation('');
      setSegOwner('');
      setSegNotes('');
      setShowAddSeg(false);
    } finally {
      setSavingSeg(false);
    }
  };

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bTitle.trim() || !bBody.trim() || sendingBroadcast) return;
    setSendingBroadcast(true);
    try {
      await onSendBroadcast({
        title: bTitle.trim(),
        body: bBody.trim(),
        audience: bAudience,
      });
      setBTitle('');
      setBBody('');
      setShowBroadcast(false);
    } finally {
      setSendingBroadcast(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Run of Show (Live Schedule) */}
      <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              <CalendarClock className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
              <span>Run of Show — Live Schedule ({schedule.length})</span>
            </h2>
            <p className="text-[11px] text-[var(--cf-muted)]">
              Minute-by-minute program timeline with live stage status for attendees &amp; crew.
            </p>
          </div>
          {isStaff && (
            <button
              type="button"
              onClick={() => setShowAddSeg((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Segment</span>
            </button>
          )}
        </div>

        {showAddSeg && isStaff && (
          <form
            onSubmit={(e) => void handleCreateSegment(e)}
            className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3.5 space-y-2.5"
          >
            <input
              type="text"
              required
              placeholder="Segment title * (e.g., Doors Open & Registration, Keynote Speech)"
              value={segTitle}
              onChange={(e) => setSegTitle(e.target.value)}
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="date"
                required
                value={segDate}
                onChange={(e) => setSegDate(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="time"
                required
                value={segStartTime}
                onChange={(e) => setSegStartTime(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="time"
                value={segEndTime}
                onChange={(e) => setSegEndTime(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                placeholder="Stage / Hall (e.g., Main Auditorium)"
                value={segLocation}
                onChange={(e) => setSegLocation(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="text"
                placeholder="Speaker / Cue Lead"
                value={segOwner}
                onChange={(e) => setSegOwner(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <select
                value={segTeamId}
                onChange={(e) => setSegTeamId(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
              >
                <option value="">No assigned team</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              placeholder="Cue notes (optional)"
              value={segNotes}
              onChange={(e) => setSegNotes(e.target.value)}
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddSeg(false)}
                className="rounded-lg px-3 py-1.5 text-xs text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSeg || segTitle.trim().length < 2}
                className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] disabled:opacity-50"
              >
                {savingSeg ? 'Adding...' : 'Add to Run of Show'}
              </button>
            </div>
          </form>
        )}

        {schedule.length === 0 ? (
          <p className="text-xs text-[var(--cf-muted)]">
            No schedule segments yet. Add your minute-by-minute Run of Show so staff and attendees stay synced.
          </p>
        ) : (
          <div className="space-y-2">
            {schedule.map((item) => {
              const startStr = new Date(item.starts_at).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              });
              const endStr = item.ends_at
                ? new Date(item.ends_at).toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : null;
              const team = item.team_id ? teamMap.get(item.team_id) : null;

              return (
                <div
                  key={item.id}
                  className={`flex flex-col gap-2 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${
                    item.status === 'live'
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--cf-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--cf-ink)] border border-[var(--cf-border)]">
                        <Clock className="h-3 w-3 text-[var(--cf-accent)]" />
                        {startStr}
                        {endStr ? ` – ${endStr}` : ''}
                      </span>

                      {item.status === 'live' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                          <Radio className="h-2.5 w-2.5 animate-pulse" />
                          LIVE NOW
                        </span>
                      )}
                      {item.status === 'delayed' && (
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-500">
                          Delayed
                        </span>
                      )}
                      {item.status === 'done' && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[var(--cf-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--cf-muted)]">
                          <CheckCircle2 className="h-2.5 w-2.5 text-emerald-500" />
                          Done
                        </span>
                      )}

                      <span
                        className={`text-xs font-semibold ${
                          item.status === 'done'
                            ? 'line-through text-[var(--cf-muted)]'
                            : 'text-[var(--cf-ink)]'
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-[var(--cf-muted)]">
                      {item.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {item.location}
                        </span>
                      )}
                      {item.owner_label && (
                        <span className="inline-flex items-center gap-1">
                          <User className="h-3 w-3" />
                          {item.owner_label}
                        </span>
                      )}
                      {team && (
                        <span className="rounded-full bg-[var(--cf-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--cf-ink)] border border-[var(--cf-border)]">
                          {team.name}
                        </span>
                      )}
                    </div>

                    {item.notes && (
                      <p className="text-[11px] text-[var(--cf-ink)]/80">{item.notes}</p>
                    )}
                  </div>

                  {isStaff && (
                    <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                      <select
                        aria-label="Segment status"
                        value={item.status}
                        onChange={(e) =>
                          void onUpdateScheduleStatus(
                            item.id,
                            e.target.value as EventScheduleStatus
                          )
                        }
                        className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-1 text-[11px] font-medium text-[var(--cf-ink)]"
                      >
                        <option value="upcoming">Upcoming</option>
                        <option value="live">Live Now</option>
                        <option value="delayed">Delayed</option>
                        <option value="done">Done</option>
                      </select>
                      {isHost && (
                        <button
                          type="button"
                          onClick={() => void onDeleteScheduleItem(item.id)}
                          aria-label="Delete segment"
                          className="rounded p-1 text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Event Broadcasts (Announcements) */}
      <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              <Megaphone className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
              <span>Event Broadcasts &amp; Announcements ({announcements.length})</span>
            </h2>
            <p className="text-[11px] text-[var(--cf-muted)]">
              Push instant notifications to all approved guests, checked-in attendees, VIPs, or staff teams.
            </p>
          </div>
          {isHost && (
            <button
              type="button"
              onClick={() => setShowBroadcast((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Send Broadcast</span>
            </button>
          )}
        </div>

        {showBroadcast && isHost && (
          <form
            onSubmit={(e) => void handleBroadcastSubmit(e)}
            className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3.5 space-y-2.5"
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Announcement headline *"
                value={bTitle}
                onChange={(e) => setBTitle(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <select
                value={bAudience}
                onChange={(e) => setBAudience(e.target.value as EventBroadcastAudience)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
              >
                <option value="all_approved">All Approved Guests</option>
                <option value="checked_in">Checked-In Attendees Only</option>
                <option value="vip">VIP, Speakers &amp; Sponsors</option>
                <option value="teams">Organizing Teams Only</option>
              </select>
            </div>
            <textarea
              rows={2}
              required
              placeholder="Write your announcement (e.g., Main Auditorium doors open in 10 minutes!)..."
              value={bBody}
              onChange={(e) => setBBody(e.target.value)}
              className="w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBroadcast(false)}
                className="rounded-lg px-3 py-1.5 text-xs text-[var(--cf-muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingBroadcast || !bTitle.trim() || !bBody.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{sendingBroadcast ? 'Sending...' : 'Notify Recipients'}</span>
              </button>
            </div>
          </form>
        )}

        {announcements.length === 0 ? (
          <p className="text-xs text-[var(--cf-muted)]">No announcements sent yet.</p>
        ) : (
          <div className="space-y-2">
            {announcements.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-[var(--cf-ink)]">{a.title}</span>
                    <span className="rounded-full bg-[var(--cf-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--cf-muted)] border border-[var(--cf-border)]">
                      {AUDIENCE_LABELS[a.audience]} · {a.recipient_count} notified
                    </span>
                  </div>
                  <span className="text-[10.5px] text-[var(--cf-muted)]">
                    {formatConversationDate(a.created_at)}
                  </span>
                </div>
                <p className="text-xs text-[var(--cf-ink)]/90 whitespace-pre-wrap">{a.body}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
