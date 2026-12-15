import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Filter,
  Gavel,
  LifeBuoy,
  RefreshCw,
  Scale,
  Send,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { feedbackService } from '../../services/feedbackService';
import { moderationService } from '../../services/moderationService';
import { useToast } from '../../contexts/ToastContext';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { formatConversationDate } from '../../utils/formatters';
import type {
  FeedbackStatus,
  ModerationAction,
  ModerationAppeal,
  ModerationReport,
  Profile,
  UserFeedback,
} from '../../types/chat';

interface ModerationPaneProps {
  currentProfile: Profile | null;
  isCommunityModerator: boolean;
}

const PLATFORM_ACTIONS = [
  { value: 'warning', label: 'Issue warning', highImpact: false },
  { value: 'content_removed', label: 'Remove reported content', highImpact: true },
  { value: 'temp_suspend_account', label: 'Temporarily suspend account', highImpact: true },
  { value: 'perm_ban_account', label: 'Permanently ban account', highImpact: true },
  { value: 'account_restored', label: 'Restore account', highImpact: false },
  { value: 'report_dismissed', label: 'Dismiss / Reject report', highImpact: false },
];

const COMMUNITY_ACTIONS = [
  { value: 'warning', label: 'Issue community warning', highImpact: false },
  { value: 'content_removed', label: 'Remove community content', highImpact: true },
  { value: 'community_mute', label: 'Mute in community', highImpact: false },
  { value: 'community_suspend', label: 'Temporarily suspend from community', highImpact: true },
  { value: 'community_ban', label: 'Ban from community', highImpact: true },
  { value: 'member_removed', label: 'Remove member from community', highImpact: true },
  { value: 'report_dismissed', label: 'Dismiss / Reject report', highImpact: false },
];

export const ModerationPane: React.FC<ModerationPaneProps> = ({
  currentProfile,
  isCommunityModerator,
}) => {
  const { showToast } = useToast();
  const isPlatformMod =
    currentProfile?.app_role === 'moderator' || currentProfile?.app_role === 'admin';
  const hasAccess = isPlatformMod || isCommunityModerator;

  const [tab, setTab] = useState<'reports' | 'appeals' | 'feedback' | 'audit'>('reports');
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [actions, setActions] = useState<ModerationAction[]>([]);
  const [appeals, setAppeals] = useState<ModerationAppeal[]>([]);
  const [feedbackItems, setFeedbackItems] = useState<UserFeedback[]>([]);
  const [feedbackMissingTable, setFeedbackMissingTable] = useState(false);
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState<string>('open');
  const [feedbackCategoryFilter, setFeedbackCategoryFilter] = useState<string>('all');
  const [feedbackReplies, setFeedbackReplies] = useState<Record<string, string>>({});
  const [feedbackStatuses, setFeedbackStatuses] = useState<Record<string, FeedbackStatus>>({});
  const [replyingFeedbackId, setReplyingFeedbackId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [missingTable, setMissingTable] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const [targetFilter, setTargetFilter] = useState<string>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');

  // Selected report action form
  const [selectedReport, setSelectedReport] = useState<ModerationReport | null>(null);
  const [actionType, setActionType] = useState<string>('warning');
  const [actionReason, setActionReason] = useState('');
  const [durationHours, setDurationHours] = useState<string>('24');
  const [modNotes, setModNotes] = useState('');
  const [executing, setExecuting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Appeal review state
  const [appealResponses, setAppealResponses] = useState<Record<string, string>>({});
  const [reviewingAppealId, setReviewingAppealId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [reportsRes, actionsRes, appealsRes, feedbackRes] = await Promise.all([
        moderationService.listReports({
          status: statusFilter,
          targetType: targetFilter,
          severity: severityFilter,
        }),
        moderationService.listModerationActions(60),
        moderationService.listAppeals(),
        isPlatformMod
          ? feedbackService.listAllFeedback({
              status: feedbackStatusFilter,
              category: feedbackCategoryFilter,
            })
          : Promise.resolve({ items: [] as UserFeedback[], missingTable: false }),
      ]);
      setReports(reportsRes.reports);
      setMissingTable(reportsRes.missingTable);
      setActions(actionsRes);
      setAppeals(appealsRes);
      setFeedbackItems(feedbackRes.items);
      setFeedbackMissingTable(feedbackRes.missingTable);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to load moderation queue.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [
    hasAccess,
    isPlatformMod,
    statusFilter,
    targetFilter,
    severityFilter,
    feedbackStatusFilter,
    feedbackCategoryFilter,
    showToast,
  ]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const availableActions = isPlatformMod ? PLATFORM_ACTIONS : COMMUNITY_ACTIONS;

  const performExecuteAction = async () => {
    if (!selectedReport) return;
    if (!actionReason.trim()) {
      showToast('Please enter a reason for this moderation action.', 'error');
      return;
    }
    setExecuting(true);
    try {
      const parsedHours = Number.parseInt(durationHours, 10);
      const needsDuration =
        actionType === 'temp_suspend_account' ||
        actionType === 'community_mute' ||
        actionType === 'community_suspend';

      await moderationService.executeAction({
        reportId: selectedReport.id,
        actionType,
        reason: actionReason,
        durationHours: needsDuration && !Number.isNaN(parsedHours) ? parsedHours : null,
        moderatorNotes: modNotes,
        nextReportStatus: actionType === 'report_dismissed' ? 'rejected' : 'resolved',
      });
      showToast('Moderation action recorded in audit history.', 'success');
      setSelectedReport(null);
      setActionReason('');
      setModNotes('');
      setConfirmOpen(false);
      await loadAll();
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to apply moderation action.',
        'error'
      );
    } finally {
      setExecuting(false);
    }
  };

  const handleTriggerAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionReason.trim()) {
      showToast('Please enter a reason before executing this action.', 'error');
      return;
    }
    const meta = availableActions.find((a) => a.value === actionType);
    if (meta?.highImpact) {
      setConfirmOpen(true);
    } else {
      void performExecuteAction();
    }
  };

  const handleReviewAppeal = async (
    appealId: string,
    decision: 'approved' | 'denied'
  ) => {
    const response = (appealResponses[appealId] ?? '').trim();
    if (!response) {
      showToast('Please enter a decision explanation for the user.', 'error');
      return;
    }
    setReviewingAppealId(appealId);
    try {
      await moderationService.reviewAppeal({ appealId, decision, response });
      showToast(`Appeal marked as ${decision}.`, 'success');
      await loadAll();
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to review appeal.',
        'error'
      );
    } finally {
      setReviewingAppealId(null);
    }
  };

  const handleRespondToFeedback = async (ticket: UserFeedback) => {
    const reply = (feedbackReplies[ticket.id] ?? '').trim();
    const nextStatus =
      feedbackStatuses[ticket.id] ??
      (ticket.status === 'open' ? 'resolved' : ticket.status);
    setReplyingFeedbackId(ticket.id);
    try {
      await feedbackService.respondToFeedback({
        feedbackId: ticket.id,
        status: nextStatus,
        adminReply: reply || undefined,
      });
      setFeedbackReplies((prev) => ({ ...prev, [ticket.id]: '' }));
      showToast(
        reply
          ? 'Reply sent to user and ticket updated.'
          : `Ticket status updated to ${nextStatus.replace('_', ' ')}.`,
        'success'
      );
      await loadAll();
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to update support ticket.',
        'error'
      );
    } finally {
      setReplyingFeedbackId(null);
    }
  };

  if (!hasAccess) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[var(--cf-canvas)] p-8 text-center">
        <ShieldAlert className="h-10 w-10 text-[var(--cf-danger)]" />
        <h2 className="mt-3 font-serif-editorial text-xl font-semibold text-[var(--cf-ink)]">
          Moderation access required
        </h2>
        <p className="mt-1.5 max-w-sm text-sm text-[var(--cf-muted)]">
          Only authorized platform moderators and community administrators can access the Moderation Dashboard.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[var(--cf-canvas)] text-[var(--cf-ink)]">
      {/* Header */}
      <div className="flex items-start sm:items-center justify-between gap-3 border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 sm:px-5 py-3.5 sm:py-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="h-5 w-5 shrink-0 text-[var(--cf-accent)]" />
            <h1 className="font-serif-editorial text-lg sm:text-xl font-semibold leading-tight">
              Moderation Dashboard
            </h1>
            <span className="rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--cf-accent)]">
              {isPlatformMod ? 'Platform Moderator' : 'Community Moderator'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--cf-muted)]">
            Review reports, enforce safety rules, handle appeals, and inspect immutable audit logs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          aria-label="Refresh moderation queue"
          title="Refresh"
          className="inline-flex h-9 w-9 sm:h-auto sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] sm:px-3 sm:py-1.5 text-xs font-medium hover:bg-[var(--cf-surface-hover)] transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 sm:h-3.5 sm:w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 sm:px-5 py-2.5">
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
            tab === 'reports'
              ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
              : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface-hover)]'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>Reports ({reports.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('appeals')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
            tab === 'appeals'
              ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
              : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface-hover)]'
          }`}
        >
          <Scale className="h-3.5 w-3.5" />
          <span>Appeals ({appeals.filter((a) => a.status === 'pending').length})</span>
        </button>
        {isPlatformMod && (
          <button
            type="button"
            onClick={() => setTab('feedback')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === 'feedback'
                ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface-hover)]'
            }`}
          >
            <LifeBuoy className="h-3.5 w-3.5" />
            <span>
              Feedback &amp; Support (
              {feedbackItems.filter((f) => f.status === 'open' || f.status === 'in_progress').length}
              )
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
            tab === 'audit'
              ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
              : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface-hover)]'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>Audit Log ({actions.length})</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {missingTable ? (
          <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-5 text-sm text-[var(--cf-muted)]">
            Run migration <code className="font-mono">005_phase1_moderation_and_reporting.sql</code> in Supabase to initialize moderation tables and RPCs.
          </div>
        ) : tab === 'reports' ? (
          <div className="space-y-4">
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3">
              <Filter className="h-4 w-4 text-[var(--cf-muted)]" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by report status"
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs"
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="under_review">Under review</option>
                <option value="resolved">Resolved</option>
                <option value="rejected">Rejected</option>
              </select>
              <select
                value={targetFilter}
                onChange={(e) => setTargetFilter(e.target.value)}
                aria-label="Filter by target type"
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs"
              >
                <option value="all">All target types</option>
                <option value="account">Account</option>
                <option value="message">Message</option>
                <option value="post">Buzz Post</option>
                <option value="status">Status</option>
                <option value="community">Community</option>
                <option value="community_member">Community Member</option>
                <option value="attachment">Attachment</option>
              </select>
              <select
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                aria-label="Filter by severity"
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs"
              >
                <option value="all">All severities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>

            {loading ? (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-24 animate-pulse rounded-xl bg-[var(--cf-surface)]" />
                ))}
              </div>
            ) : reports.length === 0 ? (
              <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-10 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-[var(--cf-accent)]" />
                <p className="mt-2 text-sm font-medium">No reports match these filters</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="space-y-2.5 lg:col-span-7">
                  {reports.map((report) => {
                    const active = selectedReport?.id === report.id;
                    return (
                      <button
                        key={report.id}
                        type="button"
                        onClick={() => {
                          setSelectedReport(report);
                          setModNotes(report.moderator_notes || '');
                          setActionReason('');
                        }}
                        className={`w-full rounded-xl border p-4 text-left transition-colors ${
                          active
                            ? 'border-[var(--cf-accent)] bg-[var(--cf-surface)] ring-1 ring-[var(--cf-accent)]'
                            : 'border-[var(--cf-border)] bg-[var(--cf-surface)] hover:bg-[var(--cf-surface-hover)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-[var(--cf-danger-bg)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--cf-danger)]">
                              {report.severity}
                            </span>
                            <span className="rounded-full border border-[var(--cf-border)] px-2 py-0.5 text-[10px] font-medium capitalize">
                              {report.target_type.replace('_', ' ')}
                            </span>
                            <span className="rounded-full bg-[var(--cf-canvas)] px-2 py-0.5 text-[10px] capitalize text-[var(--cf-muted)]">
                              {report.status.replace('_', ' ')}
                            </span>
                          </div>
                          <span className="text-[11px] text-[var(--cf-muted)]">
                            {formatConversationDate(report.created_at)}
                          </span>
                        </div>
                        <p className="mt-2 text-sm font-semibold capitalize">
                          {report.reason.replace(/_/g, ' ')}
                        </p>
                        {report.details && (
                          <p className="mt-1 line-clamp-2 text-xs text-[var(--cf-muted)]">
                            {report.details}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Action Panel */}
                <div className="lg:col-span-5">
                  {selectedReport ? (
                    <form
                      onSubmit={handleTriggerAction}
                      className="sticky top-0 space-y-4 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4"
                    >
                      <div className="flex items-center gap-2 border-b border-[var(--cf-border)] pb-3">
                        <Gavel className="h-4 w-4 text-[var(--cf-accent)]" />
                        <h3 className="font-serif-editorial text-base font-semibold">
                          Review & Enforce
                        </h3>
                      </div>

                      <div className="space-y-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 text-xs">
                        <p className="font-semibold text-[var(--cf-ink)]">Evidence Snapshot</p>
                        <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-[var(--cf-muted)]">
                          {JSON.stringify(selectedReport.evidence_snapshot, null, 2)}
                        </pre>
                      </div>

                      <div>
                        <label className="block text-xs font-medium">Moderation Action</label>
                        <select
                          value={actionType}
                          onChange={(e) => setActionType(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs"
                        >
                          {availableActions.map((a) => (
                            <option key={a.value} value={a.value}>
                              {a.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {(actionType === 'temp_suspend_account' ||
                        actionType === 'community_mute' ||
                        actionType === 'community_suspend') && (
                        <div>
                          <label className="block text-xs font-medium">Duration (hours)</label>
                          <input
                            type="number"
                            min={1}
                            max={8760}
                            value={durationHours}
                            onChange={(e) => setDurationHours(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-medium">
                          Decision Reason (recorded in audit log)
                        </label>
                        <textarea
                          rows={2}
                          required
                          value={actionReason}
                          onChange={(e) => setActionReason(e.target.value)}
                          placeholder="State the rule violated and why this action is taken..."
                          className="mt-1 w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium">
                          Internal Moderator Notes (private)
                        </label>
                        <textarea
                          rows={2}
                          value={modNotes}
                          onChange={(e) => setModNotes(e.target.value)}
                          placeholder="Internal review notes..."
                          className="mt-1 w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={executing || !actionReason.trim()}
                        className="w-full rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
                      >
                        {executing ? 'Applying...' : 'Execute Action'}
                      </button>
                    </form>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[var(--cf-border)] p-8 text-center text-xs text-[var(--cf-muted)]">
                      Select a report to inspect evidence and take action.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : tab === 'appeals' ? (
          <div className="space-y-3">
            {appeals.length === 0 ? (
              <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-10 text-center text-sm text-[var(--cf-muted)]">
                No moderation appeals submitted.
              </div>
            ) : (
              appeals.map((appeal) => (
                <div
                  key={appeal.id}
                  className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-[var(--cf-canvas)] px-2.5 py-0.5 text-[11px] font-semibold capitalize">
                      {appeal.status.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] text-[var(--cf-muted)]">
                      {formatConversationDate(appeal.created_at)}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--cf-ink)]">{appeal.explanation}</p>
                  {appeal.status === 'pending' || appeal.status === 'under_review' ? (
                    <div className="space-y-2 border-t border-[var(--cf-border)] pt-3">
                      <textarea
                        rows={2}
                        value={appealResponses[appeal.id] ?? ''}
                        onChange={(e) =>
                          setAppealResponses((prev) => ({
                            ...prev,
                            [appeal.id]: e.target.value,
                          }))
                        }
                        placeholder="Enter moderator response to this appeal..."
                        className="w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={reviewingAppealId === appeal.id}
                          onClick={() => void handleReviewAppeal(appeal.id, 'approved')}
                          className="rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] disabled:opacity-50"
                        >
                          Approve Appeal
                        </button>
                        <button
                          type="button"
                          disabled={reviewingAppealId === appeal.id}
                          onClick={() => void handleReviewAppeal(appeal.id, 'denied')}
                          className="rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-danger)] disabled:opacity-50"
                        >
                          Deny Appeal
                        </button>
                      </div>
                    </div>
                  ) : (
                    appeal.reviewer_response && (
                      <p className="rounded-lg bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-muted)]">
                        Decision note: {appeal.reviewer_response}
                      </p>
                    )
                  )}
                </div>
              ))
            )}
          </div>
        ) : tab === 'feedback' && isPlatformMod ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3">
              <Filter className="h-4 w-4 text-[var(--cf-muted)]" />
              <select
                value={feedbackStatusFilter}
                onChange={(e) => setFeedbackStatusFilter(e.target.value)}
                aria-label="Filter support tickets by status"
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs"
              >
                <option value="all">All statuses</option>
                <option value="open">Open</option>
                <option value="in_progress">In progress</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
              <select
                value={feedbackCategoryFilter}
                onChange={(e) => setFeedbackCategoryFilter(e.target.value)}
                aria-label="Filter support tickets by category"
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs"
              >
                <option value="all">All categories</option>
                <option value="help">Help / Support</option>
                <option value="feedback">Feedback</option>
                <option value="bug">Bug Report</option>
                <option value="feature">Feature Idea</option>
              </select>
            </div>

            {feedbackMissingTable ? (
              <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-5 text-sm text-[var(--cf-muted)]">
                Run migration{' '}
                <code className="font-mono">006_user_feedback_and_support.sql</code> in
                Supabase to activate the Feedback &amp; Support inbox.
              </div>
            ) : loading ? (
              <div className="space-y-2.5">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-28 animate-pulse rounded-xl bg-[var(--cf-surface)]"
                  />
                ))}
              </div>
            ) : feedbackItems.length === 0 ? (
              <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-10 text-center text-sm text-[var(--cf-muted)]">
                No user feedback or help requests match your current filter.
              </div>
            ) : (
              <div className="space-y-3">
                {feedbackItems.map((ticket) => {
                  const selectedStatus =
                    feedbackStatuses[ticket.id] ??
                    (ticket.status === 'open' ? 'resolved' : ticket.status);
                  const replyDraft = feedbackReplies[ticket.id] ?? '';
                  return (
                    <div
                      key={ticket.id}
                      className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full bg-[var(--cf-canvas)] border border-[var(--cf-border)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--cf-accent)]">
                              {ticket.category}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                                ticket.status === 'resolved' || ticket.status === 'closed'
                                  ? 'bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]'
                                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {ticket.status.replace('_', ' ')}
                            </span>
                            <span className="text-xs font-semibold text-[var(--cf-ink)]">
                              {ticket.author?.full_name || 'User'}
                              {ticket.author?.username ? ` (@${ticket.author.username})` : ''}
                            </span>
                          </div>
                          {ticket.subject && (
                            <p className="text-sm font-semibold text-[var(--cf-ink)]">
                              {ticket.subject}
                            </p>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--cf-muted)]">
                          <Clock className="h-3 w-3" />
                          {formatConversationDate(ticket.created_at)}
                        </span>
                      </div>

                      <p className="whitespace-pre-wrap break-words rounded-lg bg-[var(--cf-canvas)] px-3 py-2.5 text-xs leading-relaxed text-[var(--cf-ink)]">
                        {ticket.message}
                      </p>

                      {ticket.admin_reply && (
                        <div className="rounded-lg border border-[var(--cf-accent)]/30 bg-[var(--cf-accent)]/8 px-3 py-2 text-xs space-y-0.5">
                          <p className="text-[11px] font-semibold text-[var(--cf-accent)]">
                            Previous reply
                            {ticket.responder?.full_name
                              ? ` by ${ticket.responder.full_name}`
                              : ''}
                            {ticket.replied_at
                              ? ` · ${formatConversationDate(ticket.replied_at)}`
                              : ''}
                          </p>
                          <p className="text-[var(--cf-ink)]">{ticket.admin_reply}</p>
                        </div>
                      )}

                      <div className="space-y-2 border-t border-[var(--cf-border)] pt-3">
                        <textarea
                          rows={2}
                          value={replyDraft}
                          onChange={(e) =>
                            setFeedbackReplies((prev) => ({
                              ...prev,
                              [ticket.id]: e.target.value,
                            }))
                          }
                          placeholder="Write a reply to notify the user..."
                          className="w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <select
                            value={selectedStatus}
                            onChange={(e) =>
                              setFeedbackStatuses((prev) => ({
                                ...prev,
                                [ticket.id]: e.target.value as FeedbackStatus,
                              }))
                            }
                            aria-label="Update ticket status"
                            className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs"
                          >
                            <option value="open">Status: Open</option>
                            <option value="in_progress">Status: In progress</option>
                            <option value="resolved">Status: Resolved</option>
                            <option value="closed">Status: Closed</option>
                          </select>

                          <button
                            type="button"
                            disabled={replyingFeedbackId === ticket.id}
                            onClick={() => void handleRespondToFeedback(ticket)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>
                              {replyingFeedbackId === ticket.id
                                ? 'Saving...'
                                : replyDraft.trim()
                                  ? 'Send Reply & Save'
                                  : 'Update Status'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {actions.length === 0 ? (
              <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-10 text-center text-sm text-[var(--cf-muted)]">
                No moderation actions logged yet.
              </div>
            ) : (
              actions.map((act) => (
                <div
                  key={act.id}
                  className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[var(--cf-canvas)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--cf-accent)]">
                        {act.scope}
                      </span>
                      <span className="text-xs font-semibold capitalize">
                        {act.action_type.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[11px] text-[var(--cf-muted)]">
                        ({act.target_type})
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--cf-muted)]">
                      <Clock className="h-3 w-3" />
                      {formatConversationDate(act.created_at)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[var(--cf-muted)]">{act.reason}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Moderation Action"
        description={`Apply "${actionType.replace(/_/g, ' ')}"? This action will be permanently recorded in the immutable moderation audit log.`}
        confirmLabel={executing ? 'Applying...' : 'Confirm Action'}
        destructive
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void performExecuteAction()}
      />
    </div>
  );
};
