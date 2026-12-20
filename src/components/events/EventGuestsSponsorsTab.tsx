import React, { useMemo, useState } from 'react';
import {
  Award,
  Building2,
  ExternalLink,
  Handshake,
  Mic2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  EventGuest,
  EventGuestCategory,
  EventSponsor,
  EventSponsorStatus,
  EventSponsorTier,
} from '../../types/chat';

interface EventGuestsSponsorsTabProps {
  guests: EventGuest[];
  sponsors: EventSponsor[];
  currency: string;
  isHost: boolean;
  isStaff: boolean;
  onAddGuest: (params: {
    name: string;
    roleTitle: string;
    organization: string;
    category: EventGuestCategory;
    bio: string;
    contactInfo: string;
  }) => Promise<void>;
  onDeleteGuest: (guestId: string) => Promise<void>;
  onAddSponsor: (params: {
    name: string;
    tier: EventSponsorTier;
    contributionAmount: number;
    contributionNotes: string;
    websiteUrl: string;
    contactName: string;
    contactInfo: string;
    status: EventSponsorStatus;
  }) => Promise<void>;
  onDeleteSponsor: (sponsorId: string) => Promise<void>;
}

const GUEST_CATEGORY_LABELS: Record<EventGuestCategory, string> = {
  chief_guest: 'Chief Guest',
  speaker: 'Speaker',
  vip: 'VIP Guest',
  performer: 'Performer',
  host_guest: 'Special Guest',
};

const SPONSOR_TIER_STYLE: Record<EventSponsorTier, string> = {
  title: 'bg-amber-500/20 text-amber-400 border-amber-400/40',
  platinum: 'bg-sky-500/15 text-sky-400 border-sky-400/30',
  gold: 'bg-yellow-500/15 text-yellow-500 border-yellow-500/30',
  silver: 'bg-slate-400/15 text-slate-300 border-slate-400/30',
  partner: 'bg-emerald-500/15 text-emerald-400 border-emerald-400/30',
  community: 'bg-[var(--cf-canvas)] text-[var(--cf-muted)] border-[var(--cf-border)]',
};

export const EventGuestsSponsorsTab: React.FC<EventGuestsSponsorsTabProps> = ({
  guests,
  sponsors,
  currency,
  isHost,
  isStaff,
  onAddGuest,
  onDeleteGuest,
  onAddSponsor,
  onDeleteSponsor,
}) => {
  const [showGuestForm, setShowGuestForm] = useState(false);
  const [gName, setGName] = useState('');
  const [gRole, setGRole] = useState('');
  const [gOrg, setGOrg] = useState('');
  const [gCat, setGCat] = useState<EventGuestCategory>('speaker');
  const [gBio, setGBio] = useState('');
  const [gContact, setGContact] = useState('');
  const [savingGuest, setSavingGuest] = useState(false);

  const [showSponsorForm, setShowSponsorForm] = useState(false);
  const [sName, setSName] = useState('');
  const [sTier, setSTier] = useState<EventSponsorTier>('gold');
  const [sAmount, setSAmount] = useState('');
  const [sNotes, setSNotes] = useState('');
  const [sWebsite, setSWebsite] = useState('');
  const [sContactName, setSContactName] = useState('');
  const [sContactInfo, setSContactInfo] = useState('');
  const [sStatus, setSStatus] = useState<EventSponsorStatus>('confirmed');
  const [savingSponsor, setSavingSponsor] = useState(false);

  const totalSponsorship = useMemo(
    () => sponsors.reduce((acc, s) => acc + Number(s.contribution_amount || 0), 0),
    [sponsors]
  );

  const handleGuestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (gName.trim().length < 2 || savingGuest) return;
    setSavingGuest(true);
    try {
      await onAddGuest({
        name: gName.trim(),
        roleTitle: gRole.trim(),
        organization: gOrg.trim(),
        category: gCat,
        bio: gBio.trim(),
        contactInfo: gContact.trim(),
      });
      setGName('');
      setGRole('');
      setGOrg('');
      setGBio('');
      setGContact('');
      setShowGuestForm(false);
    } finally {
      setSavingGuest(false);
    }
  };

  const handleSponsorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sName.trim().length < 2 || savingSponsor) return;
    setSavingSponsor(true);
    try {
      await onAddSponsor({
        name: sName.trim(),
        tier: sTier,
        contributionAmount: Number.parseFloat(sAmount) || 0,
        contributionNotes: sNotes.trim(),
        websiteUrl: sWebsite.trim(),
        contactName: sContactName.trim(),
        contactInfo: sContactInfo.trim(),
        status: sStatus,
      });
      setSName('');
      setSAmount('');
      setSNotes('');
      setSWebsite('');
      setSContactName('');
      setSContactInfo('');
      setShowSponsorForm(false);
    } finally {
      setSavingSponsor(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* VIP Guests & Speakers */}
      <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              <Mic2 className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
              <span>VIP Guests, Chief Guests &amp; Speakers ({guests.length})</span>
            </h2>
            <p className="text-[11px] text-[var(--cf-muted)]">
              Featured speakers, keynote guests, panelists, and dignitaries attending this event.
            </p>
          </div>
          {isStaff && (
            <button
              type="button"
              onClick={() => setShowGuestForm((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Guest</span>
            </button>
          )}
        </div>

        {showGuestForm && isStaff && (
          <form
            onSubmit={(e) => void handleGuestSubmit(e)}
            className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3.5 space-y-2.5"
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Full Name * (e.g., Dr. Ayesha Khan)"
                value={gName}
                onChange={(e) => setGName(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <select
                value={gCat}
                onChange={(e) => setGCat(e.target.value as EventGuestCategory)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
              >
                <option value="chief_guest">Chief Guest</option>
                <option value="speaker">Speaker</option>
                <option value="vip">VIP Guest</option>
                <option value="performer">Performer</option>
                <option value="host_guest">Special Guest</option>
              </select>
              <input
                type="text"
                placeholder="Title / Role (e.g., Keynote Speaker, Dean)"
                value={gRole}
                onChange={(e) => setGRole(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="text"
                placeholder="Organization / University"
                value={gOrg}
                onChange={(e) => setGOrg(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
            </div>
            <input
              type="text"
              placeholder="Short bio or session topic (optional)"
              value={gBio}
              onChange={(e) => setGBio(e.target.value)}
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <input
              type="text"
              placeholder="Staff contact note (phone/email — only shown to staff)"
              value={gContact}
              onChange={(e) => setGContact(e.target.value)}
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGuestForm(false)}
                className="rounded-lg px-3 py-1.5 text-xs text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingGuest || gName.trim().length < 2}
                className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] disabled:opacity-50"
              >
                {savingGuest ? 'Adding...' : 'Save Guest'}
              </button>
            </div>
          </form>
        )}

        {guests.length === 0 ? (
          <p className="text-xs text-[var(--cf-muted)]">
            No VIP guests or speakers listed yet.
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {guests.map((g) => (
              <div
                key={g.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span className="text-xs font-semibold text-[var(--cf-ink)]">
                      {g.name}
                    </span>
                    <span className="rounded-full bg-[var(--cf-accent)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-accent)]">
                      {GUEST_CATEGORY_LABELS[g.category]}
                    </span>
                  </div>
                  {(g.role_title || g.organization) && (
                    <p className="text-[11px] text-[var(--cf-muted)]">
                      {[g.role_title, g.organization].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {g.bio && (
                    <p className="text-[11px] leading-relaxed text-[var(--cf-ink)]/85">
                      {g.bio}
                    </p>
                  )}
                  {isStaff && g.contact_info && (
                    <p className="text-[10.5px] text-[var(--cf-muted)]">
                      Contact: {g.contact_info}
                    </p>
                  )}
                </div>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => void onDeleteGuest(g.id)}
                    aria-label="Remove guest"
                    className="rounded p-1 text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sponsors & Partners */}
      <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              <Handshake className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
              <span>Sponsors &amp; Partners ({sponsors.length})</span>
            </h2>
            <p className="text-[11px] text-[var(--cf-muted)]">
              Event sponsors, partners, and contributions
              {isStaff && totalSponsorship > 0
                ? ` · Total pledged/confirmed: ${currency} ${totalSponsorship.toLocaleString()}`
                : ''}
            </p>
          </div>
          {isStaff && (
            <button
              type="button"
              onClick={() => setShowSponsorForm((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Sponsor</span>
            </button>
          )}
        </div>

        {showSponsorForm && isStaff && (
          <form
            onSubmit={(e) => void handleSponsorSubmit(e)}
            className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3.5 space-y-2.5"
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Sponsor / Brand Name *"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <select
                value={sTier}
                onChange={(e) => setSTier(e.target.value as EventSponsorTier)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
              >
                <option value="title">Title Sponsor</option>
                <option value="platinum">Platinum</option>
                <option value="gold">Gold</option>
                <option value="silver">Silver</option>
                <option value="partner">Partner</option>
                <option value="community">Community Partner</option>
              </select>
              <input
                type="number"
                min={0}
                step="any"
                placeholder={`Contribution Amount (${currency})`}
                value={sAmount}
                onChange={(e) => setSAmount(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <select
                value={sStatus}
                onChange={(e) => setSStatus(e.target.value as EventSponsorStatus)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
              >
                <option value="prospect">Prospect</option>
                <option value="pledged">Pledged</option>
                <option value="confirmed">Confirmed</option>
                <option value="paid">Paid</option>
              </select>
              <input
                type="text"
                placeholder="Contribution details (e.g., Cash + Swag kits)"
                value={sNotes}
                onChange={(e) => setSNotes(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="url"
                placeholder="Website URL (https://...)"
                value={sWebsite}
                onChange={(e) => setSWebsite(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="text"
                placeholder="Sponsor Contact Person"
                value={sContactName}
                onChange={(e) => setSContactName(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="text"
                placeholder="Contact Phone / Email"
                value={sContactInfo}
                onChange={(e) => setSContactInfo(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSponsorForm(false)}
                className="rounded-lg px-3 py-1.5 text-xs text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSponsor || sName.trim().length < 2}
                className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] disabled:opacity-50"
              >
                {savingSponsor ? 'Adding...' : 'Save Sponsor'}
              </button>
            </div>
          </form>
        )}

        {sponsors.length === 0 ? (
          <p className="text-xs text-[var(--cf-muted)]">
            No sponsors or partners added yet.
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {sponsors.map((s) => (
              <div
                key={s.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-[var(--cf-accent)]" />
                    <span className="text-xs font-semibold text-[var(--cf-ink)]">
                      {s.name}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${SPONSOR_TIER_STYLE[s.tier]}`}
                    >
                      <Award className="h-2.5 w-2.5" />
                      {s.tier}
                    </span>
                  </div>
                  {s.contribution_notes && (
                    <p className="text-[11px] text-[var(--cf-ink)]/85">
                      {s.contribution_notes}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-[var(--cf-muted)]">
                    {isStaff && Number(s.contribution_amount) > 0 && (
                      <span className="font-semibold text-emerald-500">
                        {currency} {Number(s.contribution_amount).toLocaleString()}
                      </span>
                    )}
                    {isStaff && (
                      <span className="capitalize rounded bg-[var(--cf-surface)] px-1.5 py-0.5">
                        {s.status}
                      </span>
                    )}
                    {s.website_url && (
                      <a
                        href={s.website_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[var(--cf-accent)] hover:underline"
                      >
                        <span>Website</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                  {isStaff && (s.contact_name || s.contact_info) && (
                    <p className="text-[10.5px] text-[var(--cf-muted)]">
                      POC: {[s.contact_name, s.contact_info].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                {isHost && (
                  <button
                    type="button"
                    onClick={() => void onDeleteSponsor(s.id)}
                    aria-label="Remove sponsor"
                    className="rounded p-1 text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
