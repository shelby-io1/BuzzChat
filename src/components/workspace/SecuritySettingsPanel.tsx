import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Flag,
  Laptop,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  Scale,
  Shield,
  ShieldAlert,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  getOrCreateLocalSessionKey,
  sessionService,
} from '../../services/sessionService';
import {
  moderationService,
  type SubmittedReportSummary,
} from '../../services/moderationService';
import { useToast } from '../../contexts/ToastContext';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { formatConversationDate } from '../../utils/formatters';
import type {
  ModerationAction,
  ModerationAppeal,
  SecurityEvent,
  UserSessionRecord,
} from '../../types/chat';

interface SecuritySettingsPanelProps {
  currentUserId: string;
}

export const SecuritySettingsPanel: React.FC<SecuritySettingsPanelProps> = ({
  currentUserId,
}) => {
  const { showToast } = useToast();
  const localSessionKey = getOrCreateLocalSessionKey();

  const [sessions, setSessions] = useState<UserSessionRecord[]>([]);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [myReports, setMyReports] = useState<SubmittedReportSummary[]>([]);
  const [myActions, setMyActions] = useState<ModerationAction[]>([]);
  const [myAppeals, setMyAppeals] = useState<ModerationAppeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingSessionsTable, setMissingSessionsTable] = useState(false);

  const [revokingScope, setRevokingScope] = useState<'others' | 'global' | null>(null);
  const [confirmScope, setConfirmScope] = useState<'others' | 'global' | null>(null);

  const [appealDraftByAction, setAppealDraftByAction] = useState<Record<string, string>>({});
  const [submittingAppealId, setSubmittingAppealId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      await sessionService.recordCurrentSession();
      const [sessRes, evRes, repRes, actRes, appRes] = await Promise.all([
        sessionService.listSessions(),
        sessionService.listSecurityEvents(25),
        moderationService.listMySubmittedReports(),
        moderationService.listModerationActions(25),
        moderationService.listAppeals(),
      ]);
      setSessions(sessRes.sessions);
      setMissingSessionsTable(sessRes.missingTable);
      setEvents(evRes.events);
      setMyReports(repRes);
      setMyActions(actRes.filter((a) => a.target_user_id === currentUserId));
      setMyAppeals(appRes.filter((a) => a.user_id === currentUserId));
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to load security details.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [currentUserId, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleConfirmRevoke = async () => {
    if (!confirmScope) return;
    setRevokingScope(confirmScope);
    try {
      await sessionService.signOutScope(confirmScope);
      if (confirmScope === 'others') {
        showToast('All other active sessions have been signed out.', 'success');
        await loadData();
      } else {
        showToast('Signed out of all devices.', 'info');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not revoke sessions.',
        'error'
      );
    } finally {
      setRevokingScope(null);
      setConfirmScope(null);
    }
  };

  const handleSubmitAppeal = async (actionId: string) => {
    const explanation = (appealDraftByAction[actionId] ?? '').trim();
    if (explanation.length < 10) {
      showToast('Please write at least 10 characters explaining your appeal.', 'error');
      return;
    }
    setSubmittingAppealId(actionId);
    try {
      await moderationService.submitAppeal(actionId, explanation);
      showToast('Appeal submitted for moderator review.', 'success');
      setAppealDraftByAction((prev) => ({ ...prev, [actionId]: '' }));
      await loadData();
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to submit appeal.',
        'error'
      );
    } finally {
      setSubmittingAppealId(null);
    }
  };

  const activeSessions = sessions.filter((s) => s.is_active);
  const inactiveSessions = sessions.filter((s) => !s.is_active);

  return (
    <div className="space-y-6">
      {/* Active Sessions */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--cf-ink)] flex items-center gap-1.5">
              <MonitorSmartphone className="h-4 w-4 text-[var(--cf-accent)]" />
              <span>Active Sessions</span>
            </h3>
            <p className="text-xs text-[var(--cf-muted)]">
              Devices where your BuzzChat account has signed in. Session revocation invalidates real Supabase Auth tokens.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-1.5 text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
            title="Refresh sessions"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        {missingSessionsTable ? (
          <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3.5 text-xs text-[var(--cf-muted)]">
            Run migration <code className="font-mono">004_phase1_sessions_and_security_logs.sql</code> in Supabase to enable Active Session tracking and Security Activity history.
          </div>
        ) : loading ? (
          <div className="space-y-2">
            <div className="h-14 animate-pulse rounded-xl bg-[var(--cf-canvas)]" />
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeSessions.map((sess) => {
              const isCurrent = sess.session_key === localSessionKey;
              const isMobile = /mobile|android|ios/i.test(sess.device_name);
              return (
                <div
                  key={sess.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3.5 py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--cf-surface)] border border-[var(--cf-border)] text-[var(--cf-accent)]">
                      {isMobile ? (
                        <Smartphone className="h-4 w-4" />
                      ) : (
                        <Laptop className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                          {sess.device_name}
                        </p>
                        {isCurrent && (
                          <span className="shrink-0 rounded-full bg-[var(--cf-accent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-accent-ink)]">
                            Current session
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--cf-muted)]">
                        {sess.browser} · {sess.os} · Last active {formatConversationDate(sess.last_active_at)}
                      </p>
                      <p className="text-[10px] text-[var(--cf-muted)]/80">
                        Signed in {formatConversationDate(sess.created_at)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(revokingScope)}
                onClick={() => setConfirmScope('others')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out other devices</span>
              </button>
              <button
                type="button"
                disabled={Boolean(revokingScope)}
                onClick={() => setConfirmScope('global')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--cf-danger)] hover:opacity-90 disabled:opacity-50"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>Sign out all devices</span>
              </button>
            </div>

            {inactiveSessions.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-medium text-[var(--cf-muted)]">
                  Previously revoked sessions
                </p>
                {inactiveSessions.slice(0, 5).map((sess) => (
                  <div
                    key={sess.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--cf-border)]/70 bg-[var(--cf-canvas)]/60 px-3 py-2 text-[11px] text-[var(--cf-muted)]"
                  >
                    <span className="truncate">
                      {sess.device_name} · Revoked{' '}
                      {sess.revoked_at ? formatConversationDate(sess.revoked_at) : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void sessionService
                          .removeInactiveSessionRow(sess.id)
                          .then(() => loadData());
                      }}
                      title="Remove from list"
                      className="rounded p-1 hover:text-[var(--cf-danger)]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Security Activity Log */}
      <section className="space-y-2.5 border-t border-[var(--cf-border)] pt-5">
        <h3 className="text-sm font-semibold text-[var(--cf-ink)] flex items-center gap-1.5">
          <Shield className="h-4 w-4 text-[var(--cf-accent)]" />
          <span>Security Activity Log</span>
        </h3>
        {events.length === 0 ? (
          <p className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3.5 text-xs text-[var(--cf-muted)]">
            No security events recorded yet. Logins, password changes, and session revocations appear here.
          </p>
        ) : (
          <div className="divide-y divide-[var(--cf-border)] rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)]">
            {events.map((ev) => (
              <div key={ev.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--cf-ink)]">{ev.summary}</p>
                  {ev.device_info && (
                    <p className="text-[11px] text-[var(--cf-muted)]">{ev.device_info}</p>
                  )}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-[var(--cf-muted)]">
                  <Clock className="h-3 w-3" />
                  {formatConversationDate(ev.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Moderation Notices & Appeals */}
      {myActions.length > 0 && (
        <section className="space-y-2.5 border-t border-[var(--cf-border)] pt-5">
          <h3 className="text-sm font-semibold text-[var(--cf-ink)] flex items-center gap-1.5">
            <Scale className="h-4 w-4 text-[var(--cf-accent)]" />
            <span>Moderation Notices &amp; Appeals</span>
          </h3>
          <div className="space-y-3">
            {myActions.map((act) => {
              const existingAppeal = myAppeals.find((a) => a.action_id === act.id);
              return (
                <div
                  key={act.id}
                  className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold capitalize text-[var(--cf-ink)]">
                      {act.action_type.replace(/_/g, ' ')}
                    </span>
                    <span className="text-[10px] text-[var(--cf-muted)]">
                      {formatConversationDate(act.created_at)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--cf-muted)]">{act.reason}</p>

                  {existingAppeal ? (
                    <div className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] p-2.5 text-xs space-y-1">
                      <p className="font-semibold capitalize">
                        Appeal status: {existingAppeal.status.replace('_', ' ')}
                      </p>
                      {existingAppeal.reviewer_response && (
                        <p className="text-[var(--cf-muted)]">
                          Moderator response: {existingAppeal.reviewer_response}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2 pt-1">
                      <textarea
                        rows={2}
                        value={appealDraftByAction[act.id] ?? ''}
                        onChange={(e) =>
                          setAppealDraftByAction((prev) => ({
                            ...prev,
                            [act.id]: e.target.value,
                          }))
                        }
                        placeholder="Believe this decision was a mistake? Explain your appeal..."
                        className="w-full resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={submittingAppealId === act.id}
                        onClick={() => void handleSubmitAppeal(act.id)}
                        className="rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] disabled:opacity-50"
                      >
                        {submittingAppealId === act.id ? 'Submitting...' : 'Submit Appeal'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* My Submitted Reports */}
      {myReports.length > 0 && (
        <section className="space-y-2.5 border-t border-[var(--cf-border)] pt-5">
          <h3 className="text-sm font-semibold text-[var(--cf-ink)] flex items-center gap-1.5">
            <Flag className="h-4 w-4 text-[var(--cf-accent)]" />
            <span>Your Submitted Reports</span>
          </h3>
          <div className="divide-y divide-[var(--cf-border)] rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)]">
            {myReports.map((rep) => (
              <div key={rep.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-medium capitalize text-[var(--cf-ink)]">
                    {rep.target_type.replace('_', ' ')} · {rep.reason.replace(/_/g, ' ')}
                  </p>
                  <p className="text-[11px] text-[var(--cf-muted)]">
                    Submitted {formatConversationDate(rep.created_at)}
                  </p>
                </div>
                <span className="rounded-full bg-[var(--cf-surface)] px-2.5 py-0.5 text-[10px] font-semibold capitalize text-[var(--cf-muted)]">
                  {rep.status.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(confirmScope)}
        title={
          confirmScope === 'global'
            ? 'Sign out of all devices?'
            : 'Sign out of all other devices?'
        }
        description={
          confirmScope === 'global'
            ? 'This will revoke your Supabase Auth tokens everywhere, including this browser. You will need to sign in again.'
            : 'All other browsers and devices will be signed out immediately. This browser stays signed in.'
        }
        confirmLabel={revokingScope ? 'Signing out...' : 'Confirm Sign Out'}
        destructive={confirmScope === 'global'}
        onCancel={() => setConfirmScope(null)}
        onConfirm={() => void handleConfirmRevoke()}
      />
    </div>
  );
};
