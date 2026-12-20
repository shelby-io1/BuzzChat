import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  QrCode,
  ScanLine,
  Search,
  Settings2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { useToast } from '../../contexts/ToastContext';
import type {
  BuzzEvent,
  EventCheckInResult,
  EventPassTier,
  EventRegistration,
} from '../../types/chat';

type RosterFilter =
  | 'all'
  | 'approved'
  | 'pending'
  | 'checked_in'
  | 'not_checked_in'
  | 'vip_special'
  | 'waitlist'
  | 'rejected';

interface EventRegistrationsTabProps {
  event: BuzzEvent;
  registrations: EventRegistration[];
  myRegistration: EventRegistration | null;
  isHost: boolean;
  canViewRoster: boolean;
  canManageRegistrations: boolean;
  canCheckIn: boolean;
  onOpenRegisterModal: () => void;
  onOpenMyPassModal: () => void;
  onOpenScannerModal: () => void;
  onCancelMyRegistration: () => Promise<void>;
  onReviewRegistration: (registrationId: string, decision: 'approved' | 'rejected') => Promise<void>;
  onUpdateTier?: (registrationId: string, tier: EventPassTier) => Promise<void>;
  onToggleCheckIn: (registrationId: string, checkedIn: boolean) => Promise<void>;
  onCheckInPassCode: (passCode: string) => Promise<EventCheckInResult>;
  onToggleRequireApproval: (requireApproval: boolean) => Promise<void>;
}

function escapeCsvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return /[",\n\r]/.test(safe) ? `"${safe}"` : safe;
}

export const EventRegistrationsTab: React.FC<EventRegistrationsTabProps> = ({
  event,
  registrations,
  myRegistration,
  isHost,
  canViewRoster,
  canManageRegistrations,
  canCheckIn,
  onOpenRegisterModal,
  onOpenMyPassModal,
  onOpenScannerModal,
  onCancelMyRegistration,
  onReviewRegistration,
  onUpdateTier,
  onToggleCheckIn,
  onCheckInPassCode,
  onToggleRequireApproval,
}) => {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<RosterFilter>('all');
  const [quickCode, setQuickCode] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);
  const [updatingSettings, setUpdatingSettings] = useState(false);

  const activeRegistrations = useMemo(
    () => registrations.filter((r) => r.status !== 'cancelled'),
    [registrations]
  );

  const stats = useMemo(() => {
    const approved = activeRegistrations.filter((r) => r.status === 'approved');
    const pending = activeRegistrations.filter((r) => r.status === 'pending');
    const waitlist = activeRegistrations.filter((r) => r.status === 'waitlist');
    const checkedIn = approved.filter((r) => r.checked_in);
    const rate =
      approved.length > 0 ? Math.round((checkedIn.length / approved.length) * 100) : 0;
    return {
      total: activeRegistrations.length,
      approved: approved.length,
      pending: pending.length,
      waitlist: waitlist.length,
      checkedIn: checkedIn.length,
      remaining: Math.max(0, approved.length - checkedIn.length),
      rate,
    };
  }, [activeRegistrations]);

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeRegistrations.filter((r) => {
      if (filter === 'approved' && r.status !== 'approved') return false;
      if (filter === 'pending' && r.status !== 'pending') return false;
      if (filter === 'waitlist' && r.status !== 'waitlist') return false;
      if (filter === 'rejected' && r.status !== 'rejected') return false;
      if (filter === 'checked_in' && !r.checked_in) return false;
      if (filter === 'not_checked_in' && (r.status !== 'approved' || r.checked_in)) {
        return false;
      }
      if (filter === 'vip_special' && (!r.tier || r.tier === 'general')) return false;

      if (!q) return true;
      const fieldsStr = Object.values(r.form_data || {})
        .join(' ')
        .toLowerCase();
      return (
        (r.profile?.full_name || '').toLowerCase().includes(q) ||
        (r.profile?.username || '').toLowerCase().includes(q) ||
        r.pass_code.toLowerCase().includes(q) ||
        fieldsStr.includes(q)
      );
    });
  }, [activeRegistrations, filter, search]);

  const handleQuickPassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCode.trim() || quickBusy) return;
    setQuickBusy(true);
    try {
      const res = await onCheckInPassCode(quickCode.trim().toUpperCase());
      showToast(
        res.message,
        res.ok ? (res.already_checked_in ? 'info' : 'success') : 'error'
      );
      if (res.ok) setQuickCode('');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Check-in failed.', 'error');
    } finally {
      setQuickBusy(false);
    }
  };

  const handleRowCheckIn = async (reg: EventRegistration) => {
    setRowBusyId(reg.id);
    try {
      await onToggleCheckIn(reg.id, !reg.checked_in);
    } finally {
      setRowBusyId(null);
    }
  };

  const handleRowReview = async (
    reg: EventRegistration,
    decision: 'approved' | 'rejected'
  ) => {
    setRowBusyId(reg.id);
    try {
      await onReviewRegistration(reg.id, decision);
    } finally {
      setRowBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const fieldKeys = Array.from(
      new Set(
        activeRegistrations.flatMap((r) => Object.keys(r.form_data || {}))
      )
    );
    const headers = [
      'Full Name',
      'Username',
      'Status',
      'Tier',
      'Pass Code',
      ...fieldKeys.map((k) => k.replace(/_/g, ' ')),
      'Checked In',
      'Checked In At',
      'Checked In By',
      'Registered At',
    ];

    const rows = activeRegistrations.map((r) => [
      r.profile?.full_name || '',
      r.profile?.username ? `@${r.profile.username}` : '',
      r.status,
      r.tier || 'general',
      r.pass_code,
      ...fieldKeys.map((k) => r.form_data?.[k] || ''),
      r.checked_in ? 'Yes' : 'No',
      r.checked_in_at ? new Date(r.checked_in_at).toLocaleString() : '',
      r.checked_in_by_profile?.full_name || '',
      new Date(r.registered_at).toLocaleString(),
    ]);

    const csv = [headers, ...rows]
      .map((line) => line.map((c) => escapeCsvCell(String(c))).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${event.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-registrations.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported registration & attendance CSV.', 'success');
  };

  const handleApprovalToggle = async () => {
    if (updatingSettings) return;
    setUpdatingSettings(true);
    try {
      await onToggleRequireApproval(!event.require_approval);
    } finally {
      setUpdatingSettings(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* My Registration & Entry Pass Card */}
      <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-xs font-semibold text-[var(--cf-ink)]">
              Your Registration &amp; Entry Pass
            </h2>
            {myRegistration && myRegistration.status !== 'cancelled' ? (
              <p className="text-xs text-[var(--cf-muted)]">
                Status:{' '}
                <span className="font-semibold capitalize text-[var(--cf-ink)]">
                  {myRegistration.checked_in ? 'Checked In' : myRegistration.status}
                </span>{' '}
                · Pass{' '}
                <span className="font-mono font-semibold text-[var(--cf-accent)]">
                  {myRegistration.pass_code}
                </span>
              </p>
            ) : (
              <p className="text-xs text-[var(--cf-muted)]">
                Register to join the official attendance list and get your QR check-in pass.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {myRegistration && myRegistration.status !== 'cancelled' ? (
              <>
                <button
                  type="button"
                  onClick={onOpenMyPassModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Show QR Pass</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenRegisterModal}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
                >
                  Edit Details
                </button>
                {!myRegistration.checked_in && (
                  <button
                    type="button"
                    onClick={() => void onCancelMyRegistration()}
                    className="rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-danger)] hover:opacity-90"
                  >
                    Cancel
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                disabled={event.status === 'cancelled'}
                onClick={onOpenRegisterModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                <span>Register Now</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Roster & Check-In Desk (Organizers, Registration & Security Teams) */}
      {!canViewRoster ? (
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-5 text-center space-y-1.5">
          <UserCheck className="mx-auto h-6 w-6 text-[var(--cf-muted)]" />
          <p className="text-xs font-semibold text-[var(--cf-ink)]">
            Full Registration List is Restricted to Event Staff
          </p>
          <p className="text-xs text-[var(--cf-muted)]">
            Organizers and authorized teams (such as Registration and Security) can view the attendee roster and mark event-day check-ins.
          </p>
        </div>
      ) : (
        <>
          {/* Live Attendance Dashboard */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3">
              <p className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--cf-muted)]">
                Registered
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-[var(--cf-ink)]">
                {stats.total}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3">
              <p className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--cf-muted)]">
                Approved
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-[var(--cf-ink)]">
                {stats.approved}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3">
              <p className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--cf-muted)]">
                Pending Review
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-amber-500">
                {stats.pending}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3">
              <p className="text-[10.5px] font-medium uppercase tracking-wide text-[var(--cf-muted)]">
                Checked In
              </p>
              <p className="mt-1 text-lg font-bold tabular-nums text-emerald-500">
                {stats.checkedIn}
                <span className="ml-1 text-xs font-normal text-[var(--cf-muted)]">
                  / {stats.approved} ({stats.rate}%)
                </span>
              </p>
            </div>
          </div>

          {/* Attendance Progress Bar */}
          {stats.approved > 0 && (
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--cf-ink)]">
                  Event-Day Check-In Progress
                </span>
                <span className="tabular-nums text-[var(--cf-muted)]">
                  {stats.checkedIn} joined · {stats.remaining} remaining
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cf-canvas)]">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${stats.rate}%` }}
                />
              </div>
            </div>
          )}

          {/* Check-In Desk Bar & Controls */}
          <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {canCheckIn && (
                <form
                  onSubmit={(e) => void handleQuickPassSubmit(e)}
                  className="flex flex-1 min-w-[220px] items-center gap-2"
                >
                  <input
                    type="text"
                    value={quickCode}
                    onChange={(e) => setQuickCode(e.target.value.toUpperCase())}
                    placeholder="Enter Pass Code (BZ-XXXXXX)..."
                    className="flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 font-mono text-xs text-[var(--cf-ink)] placeholder:font-sans placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={quickBusy || !quickCode.trim()}
                    className="rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
                  >
                    Check In
                  </button>
                </form>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {canCheckIn && (
                  <button
                    type="button"
                    onClick={onOpenScannerModal}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <ScanLine className="h-3.5 w-3.5" />
                    <span>Scan QR Pass</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={activeRegistrations.length === 0}
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                  <span>Export CSV</span>
                </button>

                {isHost && (
                  <button
                    type="button"
                    disabled={updatingSettings}
                    onClick={() => void handleApprovalToggle()}
                    title="Toggle whether new registrations require approval"
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      event.require_approval
                        ? 'border-amber-500/50 bg-amber-500/15 text-amber-500'
                        : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                    }`}
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    <span>
                      {event.require_approval ? 'Approval: Required' : 'Approval: Auto'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Search & Filters */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, @username, ID, department, phone, or pass code..."
                  className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] pl-8 pr-3 py-1.5 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'all', label: `All (${stats.total})` },
                    { id: 'approved', label: `Approved (${stats.approved})` },
                    { id: 'pending', label: `Pending (${stats.pending})` },
                    { id: 'checked_in', label: `Joined (${stats.checkedIn})` },
                    { id: 'not_checked_in', label: `Remaining (${stats.remaining})` },
                    { id: 'vip_special', label: 'VIP / Special' },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setFilter(pill.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      filter === pill.id
                        ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                        : 'bg-[var(--cf-canvas)] text-[var(--cf-muted)] hover:text-[var(--cf-ink)]'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Roster List */}
          {filteredRoster.length === 0 ? (
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-6 text-center text-xs text-[var(--cf-muted)]">
              {activeRegistrations.length === 0
                ? 'No registrations yet. Share this event so members can register!'
                : 'No registrants match your search or filter.'}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] divide-y divide-[var(--cf-border)]/70">
              {filteredRoster.map((reg) => {
                const busy = rowBusyId === reg.id;
                const formEntries = Object.entries(reg.form_data || {}).filter(
                  ([, v]) => Boolean(v)
                );

                return (
                  <div
                    key={reg.id}
                    className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between hover:bg-[var(--cf-surface-hover)]/40"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Avatar
                        name={reg.profile?.full_name || 'Member'}
                        src={reg.profile?.avatar_url}
                        size="sm"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                            {reg.profile?.full_name || 'BuzzChat Member'}
                          </span>
                          {reg.profile?.username && (
                            <span className="text-[11px] text-[var(--cf-muted)]">
                              @{reg.profile.username}
                            </span>
                          )}
                          <span className="rounded bg-[var(--cf-canvas)] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--cf-accent)] border border-[var(--cf-border)]">
                            {reg.pass_code}
                          </span>
                          {reg.tier && reg.tier !== 'general' && (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-500">
                              {reg.tier}
                            </span>
                          )}
                          {reg.status === 'pending' && (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-500">
                              Pending
                            </span>
                          )}
                          {reg.status === 'waitlist' && (
                            <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-400">
                              Waitlist
                            </span>
                          )}
                          {reg.status === 'rejected' && (
                            <span className="rounded-full bg-[var(--cf-danger-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-danger)]">
                              Rejected
                            </span>
                          )}
                        </div>

                        {formEntries.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {formEntries.map(([k, v]) => (
                              <span
                                key={k}
                                className="inline-flex items-center gap-1 rounded-md bg-[var(--cf-canvas)] px-2 py-0.5 text-[10.5px] text-[var(--cf-muted)]"
                              >
                                <span className="capitalize">{k.replace(/_/g, ' ')}:</span>
                                <span className="font-medium text-[var(--cf-ink)]">{v}</span>
                              </span>
                            ))}
                          </div>
                        )}

                        {reg.checked_in && reg.checked_in_at && (
                          <p className="inline-flex items-center gap-1 text-[10.5px] text-emerald-500">
                            <Clock className="h-3 w-3" />
                            <span>
                              Joined at{' '}
                              {new Date(reg.checked_in_at).toLocaleTimeString([], {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                              {reg.checked_in_by_profile?.full_name
                                ? ` · marked by ${reg.checked_in_by_profile.full_name}`
                                : ''}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Row Actions */}
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 self-end sm:self-center">
                      {canManageRegistrations && onUpdateTier && (
                        <select
                          aria-label="Pass tier"
                          value={reg.tier || 'general'}
                          onChange={(e) =>
                            void onUpdateTier(reg.id, e.target.value as EventPassTier)
                          }
                          className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--cf-ink)]"
                        >
                          <option value="general">General</option>
                          <option value="vip">VIP</option>
                          <option value="speaker">Speaker</option>
                          <option value="sponsor">Sponsor</option>
                          <option value="staff">Staff</option>
                        </select>
                      )}
                      {reg.status === 'pending' && canManageRegistrations && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRowReview(reg, 'approved')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRowReview(reg, 'rejected')}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--cf-danger)] hover:opacity-90 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Reject</span>
                          </button>
                        </>
                      )}

                      {reg.status === 'approved' && canCheckIn && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRowCheckIn(reg)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                            reg.checked_in
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25'
                              : 'border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:border-[var(--cf-accent)] hover:text-[var(--cf-accent)]'
                          }`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{reg.checked_in ? 'Joined ✓' : 'Mark Joined'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
