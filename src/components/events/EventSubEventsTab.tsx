import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Code2,
  Gamepad2,
  MapPin,
  PartyPopper,
  Plus,
  Store,
  Trash2,
  Trophy,
  Users,
  Utensils,
} from 'lucide-react';
import type {
  BuzzEvent,
  EventCategory,
  EventMode,
  EventStall,
  EventStallCategory,
  EventStallStatus,
} from '../../types/chat';

interface EventSubEventsTabProps {
  parentEvent: BuzzEvent;
  subEvents: BuzzEvent[];
  stalls: EventStall[];
  isHost: boolean;
  isStaff: boolean;
  onSelectEvent: (eventId: string) => void;
  onCreateSubEvent: (params: {
    title: string;
    description: string;
    eventCategory: EventCategory;
    eventMode: EventMode;
    location: string;
    startsAt: string | null;
    endsAt: string | null;
    capacity: number | null;
    entryFee: number;
    prizePool: string;
    teamRegistrationEnabled: boolean;
    requireApproval: boolean;
  }) => Promise<void>;
  onAddStall: (params: {
    name: string;
    category: EventStallCategory;
    boothNumber: string;
    ownerName: string;
    ownerContact: string;
    feeAmount: number;
    status: EventStallStatus;
    notes: string;
  }) => Promise<void>;
  onUpdateStallStatus: (stallId: string, status: EventStallStatus) => Promise<void>;
  onDeleteStall: (stallId: string) => Promise<void>;
}

const SUB_CATEGORY_LABELS: Record<string, string> = {
  hackathon: 'Hackathon',
  competition: 'Competition',
  gaming: 'Gaming / Esports',
  workshop: 'Workshop',
  activity: 'Fun Activity',
  session: 'Talk / Session',
  stall: 'Expo / Stall',
  general: 'Sub-Event',
  festival: 'Festival',
};

const STALL_CATEGORY_LABELS: Record<EventStallCategory, string> = {
  food: 'Food Stall',
  fun_activity: 'Fun Activity',
  merch: 'Merchandise',
  gaming_zone: 'Gaming Zone',
  sponsor_booth: 'Sponsor Booth',
  info: 'Info Desk',
  other: 'Other',
};

export const EventSubEventsTab: React.FC<EventSubEventsTabProps> = ({
  parentEvent,
  subEvents,
  stalls,
  isHost,
  isStaff,
  onSelectEvent,
  onCreateSubEvent,
  onAddStall,
  onUpdateStallStatus,
  onDeleteStall,
}) => {
  const currency = parentEvent.currency || 'USD';
  const [catFilter, setCatFilter] = useState<string>('all');

  // Add Sub-Event form
  const [showSubForm, setShowSubForm] = useState(false);
  const [subTitle, setSubTitle] = useState('');
  const [subCat, setSubCat] = useState<EventCategory>('competition');
  const [subDesc, setSubDesc] = useState('');
  const [subLocation, setSubLocation] = useState('');
  const [subCapacity, setSubCapacity] = useState('');
  const [subEntryFee, setSubEntryFee] = useState('');
  const [subPrizePool, setSubPrizePool] = useState('');
  const [subTeamReg, setSubTeamReg] = useState(true);
  const [subRequireApproval, setSubRequireApproval] = useState(false);
  const [savingSub, setSavingSub] = useState(false);

  // Add Stall form
  const [showStallForm, setShowStallForm] = useState(false);
  const [stName, setStName] = useState('');
  const [stCat, setStCat] = useState<EventStallCategory>('food');
  const [stBooth, setStBooth] = useState('');
  const [stOwner, setStOwner] = useState('');
  const [stContact, setStContact] = useState('');
  const [stFee, setStFee] = useState('');
  const [stNotes, setStNotes] = useState('');
  const [savingStall, setSavingStall] = useState(false);

  const combinedGoing = useMemo(
    () =>
      subEvents.reduce(
        (sum, ev) => sum + ev.rsvps.filter((r) => r.status === 'going').length,
        0
      ),
    [subEvents]
  );

  const filteredSubs = useMemo(() => {
    if (catFilter === 'all') return subEvents;
    return subEvents.filter((ev) => (ev.event_category || 'competition') === catFilter);
  }, [subEvents, catFilter]);

  const handleSubSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (subTitle.trim().length < 2 || savingSub) return;
    setSavingSub(true);
    try {
      await onCreateSubEvent({
        title: subTitle.trim(),
        description: subDesc.trim(),
        eventCategory: subCat,
        eventMode: parentEvent.event_mode,
        location: subLocation.trim() || parentEvent.location,
        startsAt: parentEvent.starts_at,
        endsAt: parentEvent.ends_at,
        capacity: subCapacity.trim() ? Number.parseInt(subCapacity, 10) || null : null,
        entryFee: Number.parseFloat(subEntryFee) || 0,
        prizePool: subPrizePool.trim(),
        teamRegistrationEnabled: subTeamReg,
        requireApproval: subRequireApproval,
      });
      setSubTitle('');
      setSubDesc('');
      setSubLocation('');
      setSubCapacity('');
      setSubEntryFee('');
      setSubPrizePool('');
      setShowSubForm(false);
    } finally {
      setSavingSub(false);
    }
  };

  const handleStallSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (stName.trim().length < 2 || savingStall) return;
    setSavingStall(true);
    try {
      await onAddStall({
        name: stName.trim(),
        category: stCat,
        boothNumber: stBooth.trim(),
        ownerName: stOwner.trim(),
        ownerContact: stContact.trim(),
        feeAmount: Number.parseFloat(stFee) || 0,
        status: 'approved',
        notes: stNotes.trim(),
      });
      setStName('');
      setStBooth('');
      setStOwner('');
      setStContact('');
      setStFee('');
      setStNotes('');
      setShowStallForm(false);
    } finally {
      setSavingStall(false);
    }
  };

  const renderCategoryIcon = (cat?: EventCategory) => {
    if (cat === 'hackathon') return <Code2 className="h-3.5 w-3.5 text-sky-400" />;
    if (cat === 'gaming') return <Gamepad2 className="h-3.5 w-3.5 text-purple-400" />;
    if (cat === 'activity') return <PartyPopper className="h-3.5 w-3.5 text-amber-400" />;
    return <Trophy className="h-3.5 w-3.5 text-[var(--cf-accent)]" />;
  };

  return (
    <div className="space-y-5">
      {/* Festival Rollup KPIs */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--cf-muted)]">
            Sub-Events
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-[var(--cf-ink)]">
            {subEvents.length}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--cf-muted)]">
            Combined Sign-Ups
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-emerald-500">
            {combinedGoing}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3">
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--cf-muted)]">
            Stalls &amp; Zones
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-[var(--cf-accent)]">
            {stalls.length}
          </p>
        </div>
      </div>

      {/* Sub-Events Section (Competitions, Hackathons, Gaming, Workshops) */}
      <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              <Trophy className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
              <span>Sub-Events, Competitions &amp; Gaming ({subEvents.length})</span>
            </h2>
            <p className="text-[11px] text-[var(--cf-muted)]">
              Each sub-event has its own registration roster, QR passes, check-in desk, and organizing team.
            </p>
          </div>
          {isStaff && (
            <button
              type="button"
              onClick={() => setShowSubForm((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Sub-Event</span>
            </button>
          )}
        </div>

        {showSubForm && isStaff && (
          <form
            onSubmit={(e) => void handleSubSubmit(e)}
            className="rounded-xl border border-[var(--cf-accent)]/40 bg-[var(--cf-canvas)] p-3.5 space-y-2.5"
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Sub-Event Title * (e.g., Hackathon, Robo War, PUBG Squads)"
                value={subTitle}
                onChange={(e) => setSubTitle(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <select
                value={subCat}
                onChange={(e) => setSubCat(e.target.value as EventCategory)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
              >
                <option value="hackathon">Hackathon</option>
                <option value="competition">Competition (Robo War, Coding, Quiz...)</option>
                <option value="gaming">Gaming / Esports (PUBG, FIFA, Tekken...)</option>
                <option value="workshop">Workshop / Seminar</option>
                <option value="activity">Fun Activity</option>
                <option value="session">Talk / Panel</option>
              </select>
              <input
                type="text"
                placeholder="Arena / Lab / Room (e.g., CS Lab 3, Main Ground)"
                value={subLocation}
                onChange={(e) => setSubLocation(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="number"
                min={2}
                placeholder="Max capacity (optional)"
                value={subCapacity}
                onChange={(e) => setSubCapacity(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="number"
                min={0}
                step="any"
                placeholder={`Entry Fee (${currency}, 0 = Free)`}
                value={subEntryFee}
                onChange={(e) => setSubEntryFee(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="text"
                placeholder="Prize Pool (e.g., PKR 50,000 + Shields)"
                value={subPrizePool}
                onChange={(e) => setSubPrizePool(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Rules, format, or details for participants..."
              value={subDesc}
              onChange={(e) => setSubDesc(e.target.value)}
              className="w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--cf-ink)]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={subTeamReg}
                  onChange={(e) => setSubTeamReg(e.target.checked)}
                  className="accent-[var(--cf-accent)]"
                />
                <span>Squad / Team Registration (collect Team Name &amp; Teammates)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={subRequireApproval}
                  onChange={(e) => setSubRequireApproval(e.target.checked)}
                  className="accent-[var(--cf-accent)]"
                />
                <span>Require registration approval</span>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSubForm(false)}
                className="rounded-lg px-3 py-1.5 text-xs text-[var(--cf-muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSub || subTitle.trim().length < 2}
                className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] disabled:opacity-50"
              >
                {savingSub ? 'Creating...' : 'Create Sub-Event'}
              </button>
            </div>
          </form>
        )}

        {/* Category Filter Pills */}
        {subEvents.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: `All (${subEvents.length})` },
              { id: 'hackathon', label: 'Hackathons' },
              { id: 'competition', label: 'Competitions' },
              { id: 'gaming', label: 'Gaming' },
              { id: 'workshop', label: 'Workshops' },
              { id: 'activity', label: 'Fun Activities' },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setCatFilter(pill.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  catFilter === pill.id
                    ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        )}

        {filteredSubs.length === 0 ? (
          <p className="text-xs text-[var(--cf-muted)]">
            {subEvents.length === 0
              ? 'No sub-events yet. Add competitions like Hackathon, Robo War, PUBG, or Workshops under this festival!'
              : 'No sub-events in this category.'}
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {filteredSubs.map((sub) => {
              const goingCount = sub.rsvps.filter((r) => r.status === 'going').length;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => onSelectEvent(sub.id)}
                  className="group flex flex-col justify-between gap-2.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3.5 text-left transition-colors hover:border-[var(--cf-accent)]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cf-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-ink)] border border-[var(--cf-border)]">
                        {renderCategoryIcon(sub.event_category)}
                        <span>{SUB_CATEGORY_LABELS[sub.event_category || 'competition']}</span>
                      </span>
                      {sub.team_registration_enabled && (
                        <span className="rounded-full bg-[var(--cf-accent)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-accent)]">
                          Squad / Team
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-semibold text-[var(--cf-ink)] group-hover:text-[var(--cf-accent)]">
                      {sub.title}
                    </h3>

                    {sub.description && (
                      <p className="line-clamp-2 text-[11px] text-[var(--cf-muted)]">
                        {sub.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-[var(--cf-muted)]">
                      {sub.location && (
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="h-3 w-3" />
                          {sub.location}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-0.5">
                        <Clock className="h-3 w-3" />
                        {new Date(sub.starts_at).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                      <span className="inline-flex items-center gap-0.5">
                        <Users className="h-3 w-3" />
                        {goingCount}
                        {sub.capacity ? `/${sub.capacity}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--cf-border)]/60 pt-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {Number(sub.entry_fee) > 0 ? (
                        <span className="rounded bg-[var(--cf-surface)] px-1.5 py-0.5 font-semibold text-[var(--cf-ink)]">
                          Fee: {currency} {Number(sub.entry_fee).toLocaleString()}
                        </span>
                      ) : (
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-500">
                          Free Entry
                        </span>
                      )}
                      {sub.prize_pool && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-500">
                          🏆 {sub.prize_pool}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--cf-accent)]">
                      <span>Open</span>
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Food Stalls & Fun Activity Zones */}
      <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              <Utensils className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
              <span>Food Stalls, Booths &amp; Fun Zones ({stalls.length})</span>
            </h2>
            <p className="text-[11px] text-[var(--cf-muted)]">
              Food stalls, merch booths, fun activity corners, and sponsor stalls across the venue.
            </p>
          </div>
          {isStaff && (
            <button
              type="button"
              onClick={() => setShowStallForm((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Stall / Zone</span>
            </button>
          )}
        </div>

        {showStallForm && isStaff && (
          <form
            onSubmit={(e) => void handleStallSubmit(e)}
            className="grid gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 sm:grid-cols-2"
          >
            <input
              type="text"
              required
              placeholder="Stall / Zone Name * (e.g., Chai & Snacks, VR Fun Zone)"
              value={stName}
              onChange={(e) => setStName(e.target.value)}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <select
              value={stCat}
              onChange={(e) => setStCat(e.target.value as EventStallCategory)}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
            >
              <option value="food">Food Stall</option>
              <option value="fun_activity">Fun Activity Zone</option>
              <option value="gaming_zone">Casual Gaming Zone</option>
              <option value="merch">Merchandise / Swag</option>
              <option value="sponsor_booth">Sponsor Booth</option>
              <option value="info">Info / Help Desk</option>
              <option value="other">Other</option>
            </select>
            <input
              type="text"
              placeholder="Booth / Zone # (e.g., Stall F-04, Main Lawn)"
              value={stBooth}
              onChange={(e) => setStBooth(e.target.value)}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <input
              type="number"
              min={0}
              step="any"
              placeholder={`Stall Fee (${currency})`}
              value={stFee}
              onChange={(e) => setStFee(e.target.value)}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <input
              type="text"
              placeholder="Stall Owner / Student Lead"
              value={stOwner}
              onChange={(e) => setStOwner(e.target.value)}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <input
              type="text"
              placeholder="Contact Phone (staff only)"
              value={stContact}
              onChange={(e) => setStContact(e.target.value)}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <input
              type="text"
              placeholder="Menu / Activity description (optional)"
              value={stNotes}
              onChange={(e) => setStNotes(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <div className="sm:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowStallForm(false)}
                className="rounded-lg px-3 py-1 text-xs text-[var(--cf-muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStall || stName.trim().length < 2}
                className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1 text-xs font-semibold text-[var(--cf-accent-ink)] disabled:opacity-50"
              >
                {savingStall ? 'Saving...' : 'Save Stall'}
              </button>
            </div>
          </form>
        )}

        {stalls.length === 0 ? (
          <p className="text-xs text-[var(--cf-muted)]">
            No food stalls or fun activity zones added yet.
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {stalls.map((st) => (
              <div
                key={st.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Store className="h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
                    <span className="font-semibold text-[var(--cf-ink)]">{st.name}</span>
                    <span className="rounded-full bg-[var(--cf-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--cf-muted)] border border-[var(--cf-border)]">
                      {STALL_CATEGORY_LABELS[st.category]}
                    </span>
                    {st.booth_number && (
                      <span className="font-mono text-[10.5px] font-semibold text-[var(--cf-accent)]">
                        #{st.booth_number}
                      </span>
                    )}
                  </div>
                  {st.notes && <p className="text-[11px] text-[var(--cf-ink)]/85">{st.notes}</p>}
                  {isStaff && (
                    <p className="text-[10.5px] text-[var(--cf-muted)]">
                      {[
                        st.owner_name && `Owner: ${st.owner_name}`,
                        st.owner_contact,
                        Number(st.fee_amount) > 0 &&
                          `Fee: ${currency} ${Number(st.fee_amount).toLocaleString()}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </div>

                {isStaff && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      aria-label="Stall status"
                      value={st.status}
                      onChange={(e) =>
                        void onUpdateStallStatus(st.id, e.target.value as EventStallStatus)
                      }
                      className="rounded border border-[var(--cf-border)] bg-[var(--cf-surface)] px-1.5 py-0.5 text-[10.5px]"
                    >
                      <option value="requested">Requested</option>
                      <option value="approved">Approved</option>
                      <option value="paid">Paid</option>
                      <option value="setup_done">Setup Done</option>
                    </select>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => void onDeleteStall(st.id)}
                        aria-label="Delete stall"
                        className="text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
