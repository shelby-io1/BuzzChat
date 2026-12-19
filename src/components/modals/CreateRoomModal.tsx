import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Globe,
  Layers,
  Lock,
  Mic,
  Radio,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import type {
  Community,
  Contact,
  EventRecurrence,
  RoomType,
  RoomVisibility,
} from '../../types/chat';

interface CreateRoomModalProps {
  open: boolean;
  communities: Community[];
  contacts: Contact[];
  onClose: () => void;
  onCreate: (params: {
    title: string;
    topic: string;
    roomType: RoomType;
    visibility: RoomVisibility;
    scheduledFor: string | null;
    recurrence: EventRecurrence;
    maxParticipants: number;
    communityId: string | null;
    inviteUserIds: string[];
  }) => Promise<void>;
}

function defaultSchedule(): { date: string; time: string } {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:00`,
  };
}

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({
  open,
  communities,
  contacts,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [roomType, setRoomType] = useState<RoomType>('voice');
  const [visibility, setVisibility] = useState<RoomVisibility>('public');
  const [communityId, setCommunityId] = useState('');
  const [startMode, setStartMode] = useState<'now' | 'schedule'>('now');
  const [schedDate, setSchedDate] = useState(() => defaultSchedule().date);
  const [schedTime, setSchedTime] = useState(() => defaultSchedule().time);
  const [recurrence, setRecurrence] = useState<EventRecurrence>('none');
  const [maxParticipants, setMaxParticipants] = useState(50);
  const [selectedInvites, setSelectedInvites] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const def = defaultSchedule();
    setTitle('');
    setTopic('');
    setRoomType('voice');
    setVisibility('public');
    setCommunityId(communities[0]?.id ?? '');
    setStartMode('now');
    setSchedDate(def.date);
    setSchedTime(def.time);
    setRecurrence('none');
    setMaxParticipants(50);
    setSelectedInvites(new Set());
    setError(null);
  }, [open, communities]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 2) {
      setError('Enter a room title (at least 2 characters).');
      return;
    }
    if (visibility === 'community' && !communityId) {
      setError('Select a community for a community room.');
      return;
    }

    let scheduledIso: string | null = null;
    if (startMode === 'schedule') {
      const dt = new Date(`${schedDate}T${schedTime}`);
      if (Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now()) {
        setError('Scheduled time must be in the future.');
        return;
      }
      scheduledIso = dt.toISOString();
    }

    setSaving(true);
    try {
      await onCreate({
        title: title.trim(),
        topic: topic.trim(),
        roomType,
        visibility,
        scheduledFor: scheduledIso,
        recurrence: startMode === 'schedule' ? recurrence : 'none',
        maxParticipants,
        communityId: visibility === 'community' ? communityId : null,
        inviteUserIds: Array.from(selectedInvites),
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to start room.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Start a Buzz Room"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Radio className="h-4.5 w-4.5 text-[var(--cf-accent)]" />
            <h2 className="font-serif-editorial text-lg font-semibold text-[var(--cf-ink)]">
              Start a Buzz Room
            </h2>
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

        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[var(--cf-ink)]">
              Room title *
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Weekend Tech Talk, Late-Night Study Stage"
              className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--cf-ink)]">
              Topic (optional)
            </label>
            <input
              type="text"
              maxLength={240}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Short description of what you're talking about..."
              className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
            />
          </div>

          {/* Room Type */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--cf-ink)]">
              Room format
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRoomType('voice')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                  roomType === 'voice'
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                }`}
              >
                <Mic className="h-3.5 w-3.5" />
                <span>Voice Stage</span>
              </button>
              <button
                type="button"
                onClick={() => setRoomType('video')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                  roomType === 'video'
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                }`}
              >
                <Video className="h-3.5 w-3.5" />
                <span>Video Room</span>
              </button>
            </div>
          </div>

          {/* Visibility */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--cf-ink)]">
              Who can join
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'public', label: 'Public', icon: Globe },
                  { id: 'private', label: 'Private', icon: Lock },
                  { id: 'community', label: 'Community', icon: Layers },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const disabled = opt.id === 'community' && communities.length === 0;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setVisibility(opt.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium disabled:opacity-40 ${
                      visibility === opt.id
                        ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                        : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {visibility === 'community' && communities.length > 0 && (
              <select
                value={communityId}
                onChange={(e) => setCommunityId(e.target.value)}
                className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)]"
              >
                {communities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Start Now vs Schedule */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setStartMode('now')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                  startMode === 'now'
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                <span>Go Live Now</span>
              </button>
              <button
                type="button"
                onClick={() => setStartMode('schedule')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                  startMode === 'schedule'
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                }`}
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>Schedule</span>
              </button>
            </div>

            {startMode === 'schedule' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={schedDate}
                  onChange={(e) => setSchedDate(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-2 text-xs text-[var(--cf-ink)]"
                />
                <input
                  type="time"
                  value={schedTime}
                  onChange={(e) => setSchedTime(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-2 text-xs text-[var(--cf-ink)]"
                />
                <select
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as EventRecurrence)}
                  className="col-span-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-2 text-xs text-[var(--cf-ink)]"
                >
                  <option value="none">One-time room</option>
                  <option value="daily">Repeats daily</option>
                  <option value="weekly">Repeats weekly</option>
                  <option value="monthly">Repeats monthly</option>
                </select>
              </div>
            )}
          </div>

          {/* Max Participants */}
          <div>
            <label className="block text-xs font-semibold text-[var(--cf-ink)]">
              Max participants ({maxParticipants})
            </label>
            <input
              type="range"
              min={4}
              max={200}
              step={2}
              value={maxParticipants}
              onChange={(e) => setMaxParticipants(Number(e.target.value))}
              className="mt-1 w-full accent-[var(--cf-accent)]"
            />
          </div>

          {/* Invite Contacts */}
          {contacts.length > 0 && (
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
                <Users className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                <span>Invite friends ({selectedInvites.size})</span>
              </label>
              <div className="max-h-32 overflow-y-auto rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] divide-y divide-[var(--cf-border)]/60">
                {contacts.map((c) => {
                  const p = c.profile;
                  if (!p) return null;
                  const checked = selectedInvites.has(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedInvites((prev) => {
                          const next = new Set(prev);
                          if (next.has(p.id)) next.delete(p.id);
                          else next.add(p.id);
                          return next;
                        });
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[var(--cf-surface-hover)]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar name={p.full_name} src={p.avatar_url} size="xs" />
                        <span className="truncate font-medium">
                          {c.nickname || p.full_name}
                        </span>
                      </div>
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                            : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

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
                ? 'Starting...'
                : startMode === 'now'
                  ? 'Go Live'
                  : 'Schedule Room'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
