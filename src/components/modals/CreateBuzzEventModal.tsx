import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Calendar,
  Check,
  Globe,
  Layers,
  Lock,
  MapPin,
  Radio,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { EVENT_TEAM_PRESETS, type EventTeamPreset } from '../../utils/eventPresets';
import type {
  Community,
  Contact,
  EventMode,
  EventRecurrence,
  EventVisibility,
} from '../../types/chat';

interface CreateBuzzEventModalProps {
  open: boolean;
  communities: Community[];
  contacts: Contact[];
  defaultCommunityId?: string | null;
  onClose: () => void;
  onCreate: (params: {
    title: string;
    description: string;
    visibility: EventVisibility;
    eventMode: EventMode;
    location: string;
    startsAt: string;
    endsAt: string;
    recurrence: EventRecurrence;
    capacity: number | null;
    communityId: string | null;
    coverColor: string;
    roomEnabled: boolean;
    inviteUserIds: string[];
    registrationEnabled: boolean;
    requireApproval: boolean;
    presetTeams: EventTeamPreset[];
  }) => Promise<void>;
}

const COVER_COLORS = [
  '#303D32',
  '#3D4B59',
  '#596B4F',
  '#8B5E3C',
  '#5C433B',
  '#4A3F57',
];

function defaultDateAndTime(): { date: string; time: string } {
  const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:00`,
  };
}

export const CreateBuzzEventModal: React.FC<CreateBuzzEventModalProps> = ({
  open,
  communities,
  contacts,
  defaultCommunityId = null,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<EventVisibility>(
    defaultCommunityId ? 'community' : 'public'
  );
  const [communityId, setCommunityId] = useState<string>(defaultCommunityId ?? '');
  const [eventMode, setEventMode] = useState<EventMode>('online');
  const [location, setLocation] = useState('');
  const [date, setDate] = useState(() => defaultDateAndTime().date);
  const [time, setTime] = useState(() => defaultDateAndTime().time);
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [recurrence, setRecurrence] = useState<EventRecurrence>('none');
  const [capacityInput, setCapacityInput] = useState('');
  const [coverColor, setCoverColor] = useState(COVER_COLORS[1]);
  const [roomEnabled, setRoomEnabled] = useState(true);
  const [registrationEnabled, setRegistrationEnabled] = useState(true);
  const [requireApproval, setRequireApproval] = useState(false);
  const [selectedTeamCategories, setSelectedTeamCategories] = useState<Set<string>>(
    () => new Set(['registration', 'security', 'decor'])
  );
  const [selectedInviteIds, setSelectedInviteIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const def = defaultDateAndTime();
    setTitle('');
    setDescription('');
    setVisibility(defaultCommunityId ? 'community' : 'public');
    setCommunityId(defaultCommunityId ?? communities[0]?.id ?? '');
    setEventMode('online');
    setLocation('');
    setDate(def.date);
    setTime(def.time);
    setDurationMinutes(60);
    setRecurrence('none');
    setCapacityInput('');
    setCoverColor(COVER_COLORS[1]);
    setRoomEnabled(true);
    setRegistrationEnabled(true);
    setRequireApproval(false);
    setSelectedTeamCategories(new Set(['registration', 'security', 'decor']));
    setSelectedInviteIds(new Set());
    setError(null);
  }, [open, defaultCommunityId, communities]);

  if (!open) return null;

  const toggleTeamCategory = (cat: string) => {
    setSelectedTeamCategories((prev) => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const toggleInvite = (userId: string) => {
    setSelectedInviteIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 2) {
      setError('Please enter an event title (at least 2 characters).');
      return;
    }
    if (visibility === 'community' && !communityId) {
      setError('Select a community for a community event.');
      return;
    }
    if (eventMode === 'in_person' && !location.trim()) {
      setError('Please enter a location for an in-person event.');
      return;
    }

    const startDateObj = new Date(`${date}T${time}`);
    if (Number.isNaN(startDateObj.getTime())) {
      setError('Please pick a valid start date and time.');
      return;
    }
    const endDateObj = new Date(startDateObj.getTime() + durationMinutes * 60 * 1000);

    let parsedCapacity: number | null = null;
    if (capacityInput.trim()) {
      const n = Number.parseInt(capacityInput.trim(), 10);
      if (Number.isNaN(n) || n < 2 || n > 10000) {
        setError('Capacity must be a number between 2 and 10,000.');
        return;
      }
      parsedCapacity = n;
    }

    setSaving(true);
    try {
      await onCreate({
        title: title.trim(),
        description: description.trim(),
        visibility,
        eventMode,
        location: eventMode === 'online' ? 'Online · Buzz Room' : location.trim(),
        startsAt: startDateObj.toISOString(),
        endsAt: endDateObj.toISOString(),
        recurrence,
        capacity: parsedCapacity,
        communityId: visibility === 'community' ? communityId : null,
        coverColor,
        roomEnabled: eventMode === 'online' && roomEnabled,
        inviteUserIds: Array.from(selectedInviteIds),
        registrationEnabled,
        requireApproval,
        presetTeams: EVENT_TEAM_PRESETS.filter((p) =>
          selectedTeamCategories.has(p.category)
        ),
      });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create event.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Event"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Calendar className="h-4.5 w-4.5 text-[var(--cf-accent)]" />
            <h2 className="font-serif-editorial text-lg font-semibold text-[var(--cf-ink)]">
              Create Event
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

        {/* Form */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]">
              {error}
            </div>
          )}

          {/* Cover banner preview + swatches */}
          <div className="space-y-2">
            <div
              className="flex h-20 items-end rounded-xl p-3 text-[#F5F0E5]"
              style={{
                background: `linear-gradient(135deg, ${coverColor}, rgba(20,25,21,0.88))`,
              }}
            >
              <p className="truncate font-serif-editorial text-base font-semibold">
                {title.trim() || 'Your Event Title'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-[var(--cf-muted)]">
                Cover color:
              </span>
              {COVER_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setCoverColor(hex)}
                  aria-label={`Select cover color ${hex}`}
                  className={`h-5 w-5 rounded-full border-2 transition-transform ${
                    coverColor === hex
                      ? 'scale-110 border-[var(--cf-ink)]'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          {/* Title & Description */}
          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-semibold text-[var(--cf-ink)]">
                Event title *
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Weekend Tech Talk, Study Jam, Community Q&A"
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--cf-ink)]">
                Description
              </label>
              <textarea
                rows={3}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What should attendees expect?"
                className="mt-1 w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
            </div>
          </div>

          {/* Visibility */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[var(--cf-ink)]">
              Visibility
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
                const active = visibility === opt.id;
                const disabled = opt.id === 'community' && communities.length === 0;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setVisibility(opt.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors disabled:opacity-40 ${
                      active
                        ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                        : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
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
                aria-label="Choose community"
                className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)]"
              >
                {communities.map((comm) => (
                  <option key={comm.id} value={comm.id}>
                    {comm.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Format: Online vs In-Person */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[var(--cf-ink)]">
              Format
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setEventMode('online')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  eventMode === 'online'
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                <span>Online (Buzz Room)</span>
              </button>
              <button
                type="button"
                onClick={() => setEventMode('in_person')}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  eventMode === 'in_person'
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>In-Person</span>
              </button>
            </div>

            {eventMode === 'in_person' ? (
              <input
                type="text"
                maxLength={200}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Venue, address, or campus room..."
                className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
            ) : (
              <label className="flex items-center gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)]">
                <input
                  type="checkbox"
                  checked={roomEnabled}
                  onChange={(e) => setRoomEnabled(e.target.checked)}
                  className="accent-[var(--cf-accent)]"
                />
                <span>Enable live Buzz Room stage for this event</span>
              </label>
            )}
          </div>

          {/* Date, Time, Duration, Recurrence, Capacity */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-[var(--cf-ink)]">
                Date *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-2 text-xs text-[var(--cf-ink)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--cf-ink)]">
                Start time *
              </label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-2 text-xs text-[var(--cf-ink)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--cf-ink)]">
                Duration
              </label>
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-2 text-xs text-[var(--cf-ink)]"
              >
                <option value={30}>30 minutes</option>
                <option value={60}>1 hour</option>
                <option value={90}>1.5 hours</option>
                <option value={120}>2 hours</option>
                <option value={180}>3 hours</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--cf-ink)]">
                Recurrence
              </label>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as EventRecurrence)}
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-2 text-xs text-[var(--cf-ink)]"
              >
                <option value="none">One-time</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--cf-ink)]">
              Capacity limit (optional — enables automatic waitlist)
            </label>
            <input
              type="number"
              min={2}
              max={10000}
              value={capacityInput}
              onChange={(e) => setCapacityInput(e.target.value)}
              placeholder="Leave blank for unlimited"
              className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
            />
          </div>

          {/* Corporate Operations: Registration & Starter Teams */}
          <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              <Briefcase className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
              <span>Registration &amp; Organizing Teams</span>
            </div>

            <div className="space-y-2">
              <label className="flex items-center justify-between gap-2 text-xs text-[var(--cf-ink)] cursor-pointer">
                <span>Enable attendee registration &amp; QR check-in passes</span>
                <input
                  type="checkbox"
                  checked={registrationEnabled}
                  onChange={(e) => setRegistrationEnabled(e.target.checked)}
                  className="accent-[var(--cf-accent)]"
                />
              </label>

              {registrationEnabled && (
                <label className="flex items-center justify-between gap-2 text-xs text-[var(--cf-muted)] cursor-pointer">
                  <span>Require organizer / Registration Team approval before issuing pass</span>
                  <input
                    type="checkbox"
                    checked={requireApproval}
                    onChange={(e) => setRequireApproval(e.target.checked)}
                    className="accent-[var(--cf-accent)]"
                  />
                </label>
              )}
            </div>

            <div className="space-y-1.5 pt-1 border-t border-[var(--cf-border)]/60">
              <p className="text-[11px] font-medium text-[var(--cf-muted)]">
                Auto-create event teams (you can customize or add more anytime):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {EVENT_TEAM_PRESETS.map((preset) => {
                  const active = selectedTeamCategories.has(preset.category);
                  return (
                    <button
                      key={preset.category}
                      type="button"
                      onClick={() => toggleTeamCategory(preset.category)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                          : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      <span>{preset.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Optional Invites */}
          {contacts.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
                  <Users className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                  <span>Invite contacts ({selectedInviteIds.size})</span>
                </label>
              </div>
              <div className="max-h-36 overflow-y-auto rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] divide-y divide-[var(--cf-border)]/60">
                {contacts.map((c) => {
                  const p = c.profile;
                  if (!p) return null;
                  const checked = selectedInviteIds.has(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleInvite(p.id)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[var(--cf-surface-hover)]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Avatar name={p.full_name} src={p.avatar_url} size="xs" />
                        <span className="truncate font-medium text-[var(--cf-ink)]">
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

          {/* Submit */}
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
              {saving ? 'Creating...' : 'Create Event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
