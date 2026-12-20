import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  DollarSign,
  ExternalLink,
  FileText,
  Plus,
  Star,
  Store,
  Trash2,
} from 'lucide-react';
import type {
  BuzzEvent,
  EventBudgetCategory,
  EventBudgetItem,
  EventBudgetStatus,
  EventDocument,
  EventDocumentCategory,
  EventDocumentStatus,
  EventFeedback,
  EventIncident,
  EventRegistration,
  EventSponsor,
  EventTask,
  EventTeam,
  EventVendor,
  EventVendorStatus,
} from '../../types/chat';

interface EventPlanningTabProps {
  event: BuzzEvent;
  currentUserId: string;
  teams: EventTeam[];
  tasks: EventTask[];
  registrations: EventRegistration[];
  sponsors: EventSponsor[];
  budgetItems: EventBudgetItem[];
  vendors: EventVendor[];
  documents: EventDocument[];
  incidents: EventIncident[];
  feedback: EventFeedback[];
  isHost: boolean;
  isStaff: boolean;
  onUpdateBudgetConfig: (params: {
    totalBudget: number;
    contingencyPercent: number;
    currency: string;
  }) => Promise<void>;
  onUpsertBudgetItem: (params: {
    itemId?: string | null;
    category: EventBudgetCategory;
    title: string;
    estimatedAmount: number;
    actualAmount: number;
    status: EventBudgetStatus;
    teamId: string | null;
    notes: string;
  }) => Promise<void>;
  onDeleteBudgetItem: (itemId: string) => Promise<void>;
  onAddVendor: (params: {
    name: string;
    category: string;
    contactName: string;
    contactInfo: string;
    quotedCost: number;
    status: EventVendorStatus;
    teamId: string | null;
    notes: string;
  }) => Promise<void>;
  onUpdateVendorStatus: (vendorId: string, status: EventVendorStatus) => Promise<void>;
  onDeleteVendor: (vendorId: string) => Promise<void>;
  onAddDocument: (params: {
    title: string;
    category: EventDocumentCategory;
    url: string;
    status: EventDocumentStatus;
    notes: string;
  }) => Promise<void>;
  onUpdateDocumentStatus: (docId: string, status: EventDocumentStatus) => Promise<void>;
  onDeleteDocument: (docId: string) => Promise<void>;
  onSubmitFeedback: (rating: number, comment: string) => Promise<void>;
}

export const EventPlanningTab: React.FC<EventPlanningTabProps> = ({
  event,
  currentUserId,
  teams,
  tasks,
  registrations,
  sponsors,
  budgetItems,
  vendors,
  documents,
  incidents,
  feedback,
  isHost,
  isStaff,
  onUpdateBudgetConfig,
  onUpsertBudgetItem,
  onDeleteBudgetItem,
  onAddVendor,
  onUpdateVendorStatus,
  onDeleteVendor,
  onAddDocument,
  onUpdateDocumentStatus,
  onDeleteDocument,
  onSubmitFeedback,
}) => {
  const currency = event.currency || 'USD';
  const totalBudget = Number(event.total_budget || 0);
  const contingencyPct = Number(event.contingency_percent ?? 10);

  // Budget config edit
  const [editingConfig, setEditingConfig] = useState(false);
  const [cfgBudget, setCfgBudget] = useState(String(totalBudget));
  const [cfgContingency, setCfgContingency] = useState(String(contingencyPct));
  const [cfgCurrency, setCfgCurrency] = useState(currency);

  // Add budget line item
  const [showBudgetForm, setShowBudgetForm] = useState(false);
  const [bTitle, setBTitle] = useState('');
  const [bCat, setBCat] = useState<EventBudgetCategory>('venue');
  const [bEst, setBEst] = useState('');
  const [bAct, setBAct] = useState('');
  const [bStatus, setBStatus] = useState<EventBudgetStatus>('planned');
  const [bTeamId, setBTeamId] = useState('');

  // Add vendor
  const [showVendorForm, setShowVendorForm] = useState(false);
  const [vName, setVName] = useState('');
  const [vCat, setVCat] = useState('Catering');
  const [vContactName, setVContactName] = useState('');
  const [vContactInfo, setVContactInfo] = useState('');
  const [vCost, setVCost] = useState('');
  const [vTeamId, setVTeamId] = useState('');

  // Add document
  const [showDocForm, setShowDocForm] = useState(false);
  const [dTitle, setDTitle] = useState('');
  const [dCat, setDCat] = useState<EventDocumentCategory>('permit');
  const [dUrl, setDUrl] = useState('');
  const [dNotes, setDNotes] = useState('');

  // Feedback form
  const myFeedback = useMemo(
    () => feedback.find((f) => f.user_id === currentUserId) ?? null,
    [feedback, currentUserId]
  );
  const [fbRating, setFbRating] = useState<number>(myFeedback?.rating ?? 5);
  const [fbComment, setFbComment] = useState<string>(myFeedback?.comment ?? '');
  const [savingFb, setSavingFb] = useState(false);

  const budgetSummary = useMemo(() => {
    const estimated = budgetItems.reduce((s, i) => s + Number(i.estimated_amount || 0), 0);
    const actual = budgetItems.reduce((s, i) => s + Number(i.actual_amount || 0), 0);
    const contingencyBuffer = Math.round((totalBudget * contingencyPct) / 100);
    const remaining = totalBudget - actual;
    const pct = totalBudget > 0 ? Math.min(100, Math.round((actual / totalBudget) * 100)) : 0;
    return { estimated, actual, contingencyBuffer, remaining, pct };
  }, [budgetItems, totalBudget, contingencyPct]);

  const wrapUpStats = useMemo(() => {
    const approved = registrations.filter((r) => r.status === 'approved').length;
    const checkedIn = registrations.filter((r) => r.status === 'approved' && r.checked_in).length;
    const attendanceRate = approved > 0 ? Math.round((checkedIn / approved) * 100) : 0;
    const doneTasks = tasks.filter((t) => t.status === 'done').length;
    const resolvedIncidents = incidents.filter((i) => i.status === 'resolved').length;
    const sponsorshipTotal = sponsors.reduce((s, sp) => s + Number(sp.contribution_amount || 0), 0);
    const avgRating =
      feedback.length > 0
        ? (feedback.reduce((s, f) => s + f.rating, 0) / feedback.length).toFixed(1)
        : null;
    return {
      approved,
      checkedIn,
      attendanceRate,
      doneTasks,
      totalTasks: tasks.length,
      resolvedIncidents,
      totalIncidents: incidents.length,
      sponsorshipTotal,
      avgRating,
    };
  }, [registrations, tasks, incidents, sponsors, feedback]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateBudgetConfig({
      totalBudget: Number.parseFloat(cfgBudget) || 0,
      contingencyPercent: Number.parseInt(cfgContingency, 10) || 10,
      currency: cfgCurrency,
    });
    setEditingConfig(false);
  };

  const handleAddBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bTitle.trim().length < 2) return;
    await onUpsertBudgetItem({
      category: bCat,
      title: bTitle.trim(),
      estimatedAmount: Number.parseFloat(bEst) || 0,
      actualAmount: Number.parseFloat(bAct) || 0,
      status: bStatus,
      teamId: bTeamId || null,
      notes: '',
    });
    setBTitle('');
    setBEst('');
    setBAct('');
    setShowBudgetForm(false);
  };

  const handleAddVendorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (vName.trim().length < 2) return;
    await onAddVendor({
      name: vName.trim(),
      category: vCat.trim(),
      contactName: vContactName.trim(),
      contactInfo: vContactInfo.trim(),
      quotedCost: Number.parseFloat(vCost) || 0,
      status: 'shortlisted',
      teamId: vTeamId || null,
      notes: '',
    });
    setVName('');
    setVContactName('');
    setVContactInfo('');
    setVCost('');
    setShowVendorForm(false);
  };

  const handleAddDocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dTitle.trim().length < 2) return;
    await onAddDocument({
      title: dTitle.trim(),
      category: dCat,
      url: dUrl.trim(),
      status: 'pending',
      notes: dNotes.trim(),
    });
    setDTitle('');
    setDUrl('');
    setDNotes('');
    setShowDocForm(false);
  };

  const handleSubmitFb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingFb) return;
    setSavingFb(true);
    try {
      await onSubmitFeedback(fbRating, fbComment);
    } finally {
      setSavingFb(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Staff-only Planning Suite: Budget, Vendors & Permits */}
      {isStaff && (
        <>
          {/* Budget & Contingency Tracker */}
          <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
                  <DollarSign className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                  <span>Budget &amp; Expense Tracker</span>
                </h2>
                <p className="text-[11px] text-[var(--cf-muted)]">
                  Plan costs, track actuals, and maintain a {contingencyPct}% contingency reserve.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {isHost && (
                  <button
                    type="button"
                    onClick={() => setEditingConfig((p) => !p)}
                    className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-ink)]"
                  >
                    Set Budget
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowBudgetForm((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Expense</span>
                </button>
              </div>
            </div>

            {editingConfig && isHost && (
              <form
                onSubmit={(e) => void handleSaveConfig(e)}
                className="grid gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 sm:grid-cols-4"
              >
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={cfgBudget}
                  onChange={(e) => setCfgBudget(e.target.value)}
                  placeholder="Total budget"
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                />
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={cfgContingency}
                  onChange={(e) => setCfgContingency(e.target.value)}
                  placeholder="Contingency %"
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                />
                <select
                  value={cfgCurrency}
                  onChange={(e) => setCfgCurrency(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                >
                  <option value="USD">USD ($)</option>
                  <option value="PKR">PKR (Rs)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="AED">AED</option>
                  <option value="INR">INR (₹)</option>
                </select>
                <button
                  type="submit"
                  className="rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)]"
                >
                  Save
                </button>
              </form>
            )}

            {/* Budget KPI Strip */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5">
                <p className="text-[10px] uppercase text-[var(--cf-muted)]">Total Budget</p>
                <p className="text-sm font-bold tabular-nums text-[var(--cf-ink)]">
                  {currency} {totalBudget.toLocaleString()}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5">
                <p className="text-[10px] uppercase text-[var(--cf-muted)]">
                  Contingency ({contingencyPct}%)
                </p>
                <p className="text-sm font-bold tabular-nums text-[var(--cf-muted)]">
                  {currency} {budgetSummary.contingencyBuffer.toLocaleString()}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5">
                <p className="text-[10px] uppercase text-[var(--cf-muted)]">Actual Spent</p>
                <p className="text-sm font-bold tabular-nums text-[var(--cf-accent)]">
                  {currency} {budgetSummary.actual.toLocaleString()}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5">
                <p className="text-[10px] uppercase text-[var(--cf-muted)]">Remaining</p>
                <p
                  className={`text-sm font-bold tabular-nums ${
                    budgetSummary.remaining < 0 ? 'text-[var(--cf-danger)]' : 'text-emerald-500'
                  }`}
                >
                  {currency} {budgetSummary.remaining.toLocaleString()}
                </p>
              </div>
            </div>

            {showBudgetForm && (
              <form
                onSubmit={(e) => void handleAddBudget(e)}
                className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 space-y-2"
              >
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    placeholder="Expense item * (e.g., Stage Sound System)"
                    value={bTitle}
                    onChange={(e) => setBTitle(e.target.value)}
                    className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                  />
                  <select
                    value={bCat}
                    onChange={(e) => setBCat(e.target.value as EventBudgetCategory)}
                    className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                  >
                    <option value="venue">Venue</option>
                    <option value="catering">Catering</option>
                    <option value="decor">Decor</option>
                    <option value="tech">Tech &amp; AV</option>
                    <option value="security">Security</option>
                    <option value="marketing">Marketing</option>
                    <option value="printing">Printing &amp; Badges</option>
                    <option value="hospitality">Hospitality</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    placeholder={`Estimated (${currency})`}
                    value={bEst}
                    onChange={(e) => setBEst(e.target.value)}
                    className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                  />
                  <input
                    type="number"
                    min={0}
                    step="any"
                    placeholder={`Actual Spent (${currency})`}
                    value={bAct}
                    onChange={(e) => setBAct(e.target.value)}
                    className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                  />
                  <select
                    value={bStatus}
                    onChange={(e) => setBStatus(e.target.value as EventBudgetStatus)}
                    className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                  >
                    <option value="planned">Planned</option>
                    <option value="approved">Approved</option>
                    <option value="paid">Paid</option>
                  </select>
                  <select
                    value={bTeamId}
                    onChange={(e) => setBTeamId(e.target.value)}
                    className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                  >
                    <option value="">General / All Teams</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBudgetForm(false)}
                    className="rounded-lg px-3 py-1 text-xs text-[var(--cf-muted)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1 text-xs font-semibold text-[var(--cf-accent-ink)]"
                  >
                    Save Expense
                  </button>
                </div>
              </form>
            )}

            {budgetItems.length > 0 && (
              <div className="divide-y divide-[var(--cf-border)]/60 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)]">
                {budgetItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[var(--cf-ink)]">{item.title}</span>
                      <span className="ml-2 rounded bg-[var(--cf-surface)] px-1.5 py-0.5 text-[10px] capitalize text-[var(--cf-muted)]">
                        {item.category}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="text-[11px] text-[var(--cf-muted)]">
                        Est: {currency} {Number(item.estimated_amount).toLocaleString()}
                      </span>
                      <span className="font-semibold text-[var(--cf-ink)]">
                        Act: {currency} {Number(item.actual_amount).toLocaleString()}
                      </span>
                      <select
                        value={item.status}
                        onChange={(e) =>
                          void onUpsertBudgetItem({
                            itemId: item.id,
                            category: item.category,
                            title: item.title,
                            estimatedAmount: Number(item.estimated_amount),
                            actualAmount: Number(item.actual_amount),
                            status: e.target.value as EventBudgetStatus,
                            teamId: item.team_id,
                            notes: item.notes,
                          })
                        }
                        className="rounded border border-[var(--cf-border)] bg-[var(--cf-surface)] px-1.5 py-0.5 text-[10.5px]"
                      >
                        <option value="planned">Planned</option>
                        <option value="approved">Approved</option>
                        <option value="paid">Paid</option>
                      </select>
                      {isHost && (
                        <button
                          type="button"
                          onClick={() => void onDeleteBudgetItem(item.id)}
                          className="text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Vendor Directory */}
          <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
                <Store className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                <span>Vendors &amp; Suppliers ({vendors.length})</span>
              </h2>
              <button
                type="button"
                onClick={() => setShowVendorForm((p) => !p)}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Vendor</span>
              </button>
            </div>

            {showVendorForm && (
              <form
                onSubmit={(e) => void handleAddVendorSubmit(e)}
                className="grid gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 sm:grid-cols-2"
              >
                <input
                  type="text"
                  required
                  placeholder="Vendor name *"
                  value={vName}
                  onChange={(e) => setVName(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                />
                <input
                  type="text"
                  placeholder="Category (Catering, Sound/AV, Decor...)"
                  value={vCat}
                  onChange={(e) => setVCat(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                />
                <input
                  type="text"
                  placeholder="Contact person"
                  value={vContactName}
                  onChange={(e) => setVContactName(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                />
                <input
                  type="text"
                  placeholder="Phone / Email"
                  value={vContactInfo}
                  onChange={(e) => setVContactInfo(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                />
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder={`Quoted cost (${currency})`}
                  value={vCost}
                  onChange={(e) => setVCost(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                />
                <select
                  value={vTeamId}
                  onChange={(e) => setVTeamId(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                >
                  <option value="">Assigned team (optional)</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <div className="sm:col-span-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowVendorForm(false)}
                    className="rounded-lg px-3 py-1 text-xs text-[var(--cf-muted)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1 text-xs font-semibold text-[var(--cf-accent-ink)]"
                  >
                    Save Vendor
                  </button>
                </div>
              </form>
            )}

            {vendors.length === 0 ? (
              <p className="text-xs text-[var(--cf-muted)]">No vendors added yet.</p>
            ) : (
              <div className="space-y-2">
                {vendors.map((v) => (
                  <div
                    key={v.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[var(--cf-ink)]">{v.name}</span>
                      <span className="ml-2 text-[11px] text-[var(--cf-muted)]">{v.category}</span>
                      {(v.contact_name || v.contact_info) && (
                        <p className="text-[10.5px] text-[var(--cf-muted)]">
                          {[v.contact_name, v.contact_info].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {Number(v.quoted_cost) > 0 && (
                        <span className="font-semibold tabular-nums text-[var(--cf-ink)]">
                          {currency} {Number(v.quoted_cost).toLocaleString()}
                        </span>
                      )}
                      <select
                        value={v.status}
                        onChange={(e) =>
                          void onUpdateVendorStatus(v.id, e.target.value as EventVendorStatus)
                        }
                        className="rounded border border-[var(--cf-border)] bg-[var(--cf-surface)] px-1.5 py-0.5 text-[10.5px]"
                      >
                        <option value="shortlisted">Shortlisted</option>
                        <option value="booked">Booked</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="paid">Paid</option>
                      </select>
                      {isHost && (
                        <button
                          type="button"
                          onClick={() => void onDeleteVendor(v.id)}
                          className="text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Documents & Permits Vault */}
          <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
                <FileText className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
                <span>Permits, Contracts &amp; Floor Plans ({documents.length})</span>
              </h2>
              <button
                type="button"
                onClick={() => setShowDocForm((p) => !p)}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Document</span>
              </button>
            </div>

            {showDocForm && (
              <form
                onSubmit={(e) => void handleAddDocSubmit(e)}
                className="grid gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 sm:grid-cols-2"
              >
                <input
                  type="text"
                  required
                  placeholder="Document title * (e.g., Campus Hall Approval)"
                  value={dTitle}
                  onChange={(e) => setDTitle(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                />
                <select
                  value={dCat}
                  onChange={(e) => setDCat(e.target.value as EventDocumentCategory)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
                >
                  <option value="permit">Permit / Approval</option>
                  <option value="contract">Venue / Vendor Contract</option>
                  <option value="floor_plan">Floor Plan / Layout</option>
                  <option value="insurance">Safety / Insurance</option>
                  <option value="schedule">Master Schedule</option>
                  <option value="other">Other</option>
                </select>
                <input
                  type="url"
                  placeholder="Link to file (Google Drive, PDF URL...)"
                  value={dUrl}
                  onChange={(e) => setDUrl(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                />
                <input
                  type="text"
                  placeholder="Notes"
                  value={dNotes}
                  onChange={(e) => setDNotes(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
                />
                <div className="sm:col-span-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDocForm(false)}
                    className="rounded-lg px-3 py-1 text-xs text-[var(--cf-muted)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1 text-xs font-semibold text-[var(--cf-accent-ink)]"
                  >
                    Save Document
                  </button>
                </div>
              </form>
            )}

            {documents.length === 0 ? (
              <p className="text-xs text-[var(--cf-muted)]">No permits or files tracked yet.</p>
            ) : (
              <div className="space-y-2">
                {documents.map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[var(--cf-ink)]">{d.title}</span>
                      <span className="ml-2 rounded bg-[var(--cf-surface)] px-1.5 py-0.5 text-[10px] capitalize text-[var(--cf-muted)]">
                        {d.category.replace('_', ' ')}
                      </span>
                      {d.url && (
                        <a
                          href={d.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-2 inline-flex items-center gap-0.5 text-[11px] text-[var(--cf-accent)] hover:underline"
                        >
                          <span>Open</span>
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={d.status}
                        onChange={(e) =>
                          void onUpdateDocumentStatus(d.id, e.target.value as EventDocumentStatus)
                        }
                        className="rounded border border-[var(--cf-border)] bg-[var(--cf-surface)] px-1.5 py-0.5 text-[10.5px]"
                      >
                        <option value="draft">Draft</option>
                        <option value="pending">Pending</option>
                        <option value="approved">Approved</option>
                      </select>
                      {isHost && (
                        <button
                          type="button"
                          onClick={() => void onDeleteDocument(d.id)}
                          className="text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Post-Event Wrap-Up Report & Attendee Feedback */}
      <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
          <BarChart3 className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
          <span>Event Wrap-Up &amp; Attendee Feedback</span>
        </h2>

        {isStaff && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5">
              <p className="text-[10px] uppercase text-[var(--cf-muted)]">Attendance</p>
              <p className="text-sm font-bold tabular-nums text-emerald-500">
                {wrapUpStats.checkedIn}/{wrapUpStats.approved} ({wrapUpStats.attendanceRate}%)
              </p>
            </div>
            <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5">
              <p className="text-[10px] uppercase text-[var(--cf-muted)]">Tasks Done</p>
              <p className="text-sm font-bold tabular-nums text-[var(--cf-ink)]">
                {wrapUpStats.doneTasks}/{wrapUpStats.totalTasks}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5">
              <p className="text-[10px] uppercase text-[var(--cf-muted)]">Incidents Resolved</p>
              <p className="text-sm font-bold tabular-nums text-[var(--cf-ink)]">
                {wrapUpStats.resolvedIncidents}/{wrapUpStats.totalIncidents}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5">
              <p className="text-[10px] uppercase text-[var(--cf-muted)]">Sponsorships</p>
              <p className="text-sm font-bold tabular-nums text-[var(--cf-accent)]">
                {currency} {wrapUpStats.sponsorshipTotal.toLocaleString()}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2.5">
              <p className="text-[10px] uppercase text-[var(--cf-muted)]">Guest Rating</p>
              <p className="text-sm font-bold tabular-nums text-amber-400">
                {wrapUpStats.avgRating ? `${wrapUpStats.avgRating} ★ (${feedback.length})` : '—'}
              </p>
            </div>
          </div>
        )}

        {/* Attendee Feedback Submission */}
        <form
          onSubmit={(e) => void handleSubmitFb(e)}
          className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--cf-ink)]">
              {myFeedback ? 'Update your event review' : 'Rate this event'}
            </span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setFbRating(n)}
                  aria-label={`Rate ${n} stars`}
                  className="p-0.5"
                >
                  <Star
                    className={`h-4 w-4 ${
                      n <= fbRating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-[var(--cf-muted)]'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              maxLength={400}
              value={fbComment}
              onChange={(e) => setFbComment(e.target.value)}
              placeholder="Share what worked well or what could improve..."
              className="flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
            />
            <button
              type="submit"
              disabled={savingFb}
              className="rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] disabled:opacity-50"
            >
              {savingFb ? 'Saving...' : 'Submit'}
            </button>
          </div>
        </form>

        {feedback.length > 0 && (
          <div className="space-y-1.5">
            {feedback.map((f) => (
              <div
                key={f.id}
                className="rounded-lg border border-[var(--cf-border)]/70 bg-[var(--cf-canvas)] px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--cf-ink)]">
                    {f.author?.full_name || 'Attendee'}
                  </span>
                  <span className="text-amber-400 font-semibold">
                    {'★'.repeat(f.rating)}
                  </span>
                </div>
                {f.comment && (
                  <p className="mt-0.5 text-[var(--cf-ink)]/85">{f.comment}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
