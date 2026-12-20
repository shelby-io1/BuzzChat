import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Crown,
  ListTodo,
  MessageSquare,
  Plus,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { EVENT_TEAM_PRESETS, type EventTeamPreset } from '../../utils/eventPresets';
import type {
  BuzzEvent,
  Contact,
  EventIncident,
  EventIncidentSeverity,
  EventIncidentStatus,
  EventTask,
  EventTaskPriority,
  EventTaskStatus,
  EventTeam,
  EventTeamCategory,
  EventTeamRole,
} from '../../types/chat';

interface EventTeamsTabProps {
  event: BuzzEvent;
  currentUserId: string;
  contacts: Contact[];
  teams: EventTeam[];
  tasks: EventTask[];
  incidents?: EventIncident[];
  isHost: boolean;
  isStaff?: boolean;
  onCreateTeam: (params: {
    name: string;
    category: EventTeamCategory;
    description: string;
    color: string;
    canViewRegistrations: boolean;
    canManageRegistrations: boolean;
    canCheckin: boolean;
  }) => Promise<void>;
  onDeleteTeam: (teamId: string) => Promise<void>;
  onOpenTeamChat?: (team: EventTeam) => Promise<void>;
  onUpsertTeamMember: (
    teamId: string,
    userId: string,
    role: EventTeamRole
  ) => Promise<void>;
  onRemoveTeamMember: (teamId: string, userId: string) => Promise<void>;
  onCreateTask: (
    teamId: string,
    params: {
      title: string;
      notes: string;
      assigneeId: string | null;
      priority: EventTaskPriority;
      dueAt: string | null;
    }
  ) => Promise<void>;
  onUpdateTaskStatus: (taskId: string, status: EventTaskStatus) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onReportIncident?: (params: {
    title: string;
    location: string;
    details: string;
    severity: EventIncidentSeverity;
    assignedTeamId: string | null;
  }) => Promise<void>;
  onUpdateIncidentStatus?: (
    incidentId: string,
    status: EventIncidentStatus
  ) => Promise<void>;
}

const TEAM_COLORS = [
  '#2F6F4E',
  '#7A3E3E',
  '#8B5E3C',
  '#3D4B59',
  '#4A3F57',
  '#596B4F',
];

export const EventTeamsTab: React.FC<EventTeamsTabProps> = ({
  event,
  currentUserId,
  contacts,
  teams,
  tasks,
  incidents = [],
  isHost,
  isStaff = false,
  onCreateTeam,
  onDeleteTeam,
  onOpenTeamChat,
  onUpsertTeamMember,
  onRemoveTeamMember,
  onCreateTask,
  onUpdateTaskStatus,
  onDeleteTask,
  onReportIncident,
  onUpdateIncidentStatus,
}) => {
  const [showCreateTeam, setShowCreateTeam] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [teamCategory, setTeamCategory] = useState<EventTeamCategory>('custom');
  const [teamDesc, setTeamDesc] = useState('');
  const [teamColor, setTeamColor] = useState(TEAM_COLORS[3]);
  const [canViewReg, setCanViewReg] = useState(false);
  const [canManageReg, setCanManageReg] = useState(false);
  const [canCheckin, setCanCheckin] = useState(false);
  const [creatingTeam, setCreatingTeam] = useState(false);

  const [addingMemberTeamId, setAddingMemberTeamId] = useState<string | null>(null);
  const [memberRolePick, setMemberRolePick] = useState<EventTeamRole>('member');

  const [addingTaskTeamId, setAddingTaskTeamId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState<string>('');
  const [taskPriority, setTaskPriority] = useState<EventTaskPriority>('medium');
  const [savingTask, setSavingTask] = useState(false);

  const [chatBusyTeamId, setChatBusyTeamId] = useState<string | null>(null);
  const [showIncidentForm, setShowIncidentForm] = useState(false);
  const [incTitle, setIncTitle] = useState('');
  const [incLocation, setIncLocation] = useState('');
  const [incSeverity, setIncSeverity] = useState<EventIncidentSeverity>('medium');
  const [incTeamId, setIncTeamId] = useState('');
  const [savingIncident, setSavingIncident] = useState(false);

  const handleIncidentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onReportIncident || incTitle.trim().length < 2 || savingIncident) return;
    setSavingIncident(true);
    try {
      await onReportIncident({
        title: incTitle.trim(),
        location: incLocation.trim(),
        details: '',
        severity: incSeverity,
        assignedTeamId: incTeamId || null,
      });
      setIncTitle('');
      setIncLocation('');
      setIncTeamId('');
      setShowIncidentForm(false);
    } finally {
      setSavingIncident(false);
    }
  };

  // Pool of candidate BuzzChat users (contacts + event RSVPs + hosts)
  const candidatePeople = useMemo(() => {
    const map = new Map<
      string,
      { id: string; full_name: string; username: string; avatar_url: string | null }
    >();
    for (const c of contacts) {
      if (c.profile) {
        map.set(c.profile.id, {
          id: c.profile.id,
          full_name: c.nickname || c.profile.full_name,
          username: c.profile.username,
          avatar_url: c.profile.avatar_url,
        });
      }
    }
    for (const r of event.rsvps) {
      if (r.profile && !map.has(r.profile.id)) {
        map.set(r.profile.id, {
          id: r.profile.id,
          full_name: r.profile.full_name,
          username: r.profile.username,
          avatar_url: r.profile.avatar_url,
        });
      }
    }
    for (const h of event.hosts) {
      if (h.profile && !map.has(h.profile.id)) {
        map.set(h.profile.id, {
          id: h.profile.id,
          full_name: h.profile.full_name,
          username: h.profile.username,
          avatar_url: h.profile.avatar_url,
        });
      }
    }
    return Array.from(map.values());
  }, [contacts, event.rsvps, event.hosts]);

  const existingTeamNames = useMemo(
    () => new Set(teams.map((t) => t.name.toLowerCase())),
    [teams]
  );

  const taskSummary = useMemo(() => {
    const total = tasks.length;
    const done = tasks.filter((t) => t.status === 'done').length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, pct };
  }, [tasks]);

  const handleQuickAddPreset = async (preset: EventTeamPreset) => {
    setCreatingTeam(true);
    try {
      await onCreateTeam({
        name: preset.name,
        category: preset.category,
        description: preset.description,
        color: preset.color,
        canViewRegistrations: preset.canViewRegistrations,
        canManageRegistrations: preset.canManageRegistrations,
        canCheckin: preset.canCheckin,
      });
    } finally {
      setCreatingTeam(false);
    }
  };

  const handleCreateCustomTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (teamName.trim().length < 2 || creatingTeam) return;
    setCreatingTeam(true);
    try {
      await onCreateTeam({
        name: teamName.trim(),
        category: teamCategory,
        description: teamDesc.trim(),
        color: teamColor,
        canViewRegistrations: canViewReg || canManageReg || canCheckin,
        canManageRegistrations: canManageReg,
        canCheckin,
      });
      setTeamName('');
      setTeamDesc('');
      setCanViewReg(false);
      setCanManageReg(false);
      setCanCheckin(false);
      setShowCreateTeam(false);
    } finally {
      setCreatingTeam(false);
    }
  };

  const handleSubmitTask = async (e: React.FormEvent, teamId: string) => {
    e.preventDefault();
    if (taskTitle.trim().length < 2 || savingTask) return;
    setSavingTask(true);
    try {
      await onCreateTask(teamId, {
        title: taskTitle.trim(),
        notes: taskNotes.trim(),
        assigneeId: taskAssigneeId || null,
        priority: taskPriority,
        dueAt: null,
      });
      setTaskTitle('');
      setTaskNotes('');
      setTaskAssigneeId('');
      setTaskPriority('medium');
      setAddingTaskTeamId(null);
    } finally {
      setSavingTask(false);
    }
  };

  const cycleTaskStatus = (status: EventTaskStatus): EventTaskStatus => {
    if (status === 'todo') return 'in_progress';
    if (status === 'in_progress') return 'done';
    return 'todo';
  };

  return (
    <div className="space-y-4">
      {/* Event Operations Header & Readiness */}
      <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
              <Briefcase className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
              <span>Organizing Teams &amp; Operations ({teams.length})</span>
            </h2>
            <p className="text-[11px] text-[var(--cf-muted)]">
              Assign teams for Registration, Security, Decor, Logistics, and track event-day tasks.
            </p>
          </div>

          {isHost && (
            <button
              type="button"
              onClick={() => setShowCreateTeam((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Team</span>
            </button>
          )}
        </div>

        {taskSummary.total > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[var(--cf-ink)]">
                Overall Checklist Readiness
              </span>
              <span className="tabular-nums text-[var(--cf-muted)]">
                {taskSummary.done} / {taskSummary.total} tasks done ({taskSummary.pct}%)
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--cf-canvas)]">
              <div
                className="h-full rounded-full bg-[var(--cf-accent)] transition-all duration-300"
                style={{ width: `${taskSummary.pct}%` }}
              />
            </div>
          </div>
        )}

        {/* Quick-Add Presets for Hosts */}
        {isHost && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--cf-border)]/60">
            <span className="text-[10.5px] font-medium text-[var(--cf-muted)] mr-1">
              Quick add:
            </span>
            {EVENT_TEAM_PRESETS.filter(
              (p) => !existingTeamNames.has(p.name.toLowerCase())
            ).map((preset) => (
              <button
                key={preset.category}
                type="button"
                disabled={creatingTeam}
                onClick={() => void handleQuickAddPreset(preset)}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--cf-ink)] hover:border-[var(--cf-accent)] hover:text-[var(--cf-accent)] disabled:opacity-50"
              >
                <Plus className="h-3 w-3" />
                <span>{preset.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Custom Team Creation Form */}
      {showCreateTeam && isHost && (
        <form
          onSubmit={(e) => void handleCreateCustomTeam(e)}
          className="rounded-xl border border-[var(--cf-accent)]/40 bg-[var(--cf-surface)] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--cf-ink)]">
              Create Custom Event Team
            </h3>
            <button
              type="button"
              onClick={() => setShowCreateTeam(false)}
              className="text-xs text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
            >
              Cancel
            </button>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--cf-ink)]">
                Team Name *
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="e.g., Stage & Sound, VIP Desk, Sponsors"
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--cf-ink)]">
                Category
              </label>
              <select
                value={teamCategory}
                onChange={(e) => setTeamCategory(e.target.value as EventTeamCategory)}
                className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)]"
              >
                <option value="registration">Registration</option>
                <option value="security">Security</option>
                <option value="decor">Decor</option>
                <option value="logistics">Logistics</option>
                <option value="media">Media &amp; AV</option>
                <option value="hospitality">Hospitality</option>
                <option value="technical">Technical</option>
                <option value="custom">Custom</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--cf-ink)]">
              Responsibilities
            </label>
            <input
              type="text"
              maxLength={300}
              value={teamDesc}
              onChange={(e) => setTeamDesc(e.target.value)}
              placeholder="What does this team handle before and during the event?"
              className="mt-1 w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--cf-ink)]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={canViewReg || canManageReg || canCheckin}
                onChange={(e) => setCanViewReg(e.target.checked)}
                className="accent-[var(--cf-accent)]"
              />
              <span>View registration list</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={canManageReg}
                onChange={(e) => setCanManageReg(e.target.checked)}
                className="accent-[var(--cf-accent)]"
              />
              <span>Approve / reject registrations</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={canCheckin}
                onChange={(e) => setCanCheckin(e.target.checked)}
                className="accent-[var(--cf-accent)]"
              />
              <span>Scan QR &amp; mark check-in</span>
            </label>
          </div>

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-1.5">
              {TEAM_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setTeamColor(hex)}
                  aria-label={`Team color ${hex}`}
                  className={`h-5 w-5 rounded-full border-2 ${
                    teamColor === hex ? 'border-[var(--cf-ink)] scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <button
              type="submit"
              disabled={creatingTeam || teamName.trim().length < 2}
              className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
            >
              {creatingTeam ? 'Creating...' : 'Create Team'}
            </button>
          </div>
        </form>
      )}

      {/* Teams List */}
      {teams.length === 0 ? (
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-6 text-center space-y-1.5">
          <Users className="mx-auto h-6 w-6 text-[var(--cf-muted)]" />
          <p className="text-xs font-semibold text-[var(--cf-ink)]">No teams configured yet</p>
          <p className="text-xs text-[var(--cf-muted)]">
            {isHost
              ? 'Use the quick-add buttons above to spin up Registration, Security, or Decor teams.'
              : 'Event organizers haven’t created operational teams for this event yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {teams.map((team) => {
            const teamTasks = tasks.filter((t) => t.team_id === team.id);
            const doneCount = teamTasks.filter((t) => t.status === 'done').length;
            const myMembership = team.members.find((m) => m.user_id === currentUserId);
            const isTeamLead = myMembership?.role === 'lead';
            const isTeamMember = Boolean(myMembership);
            const canManageTeam = isHost || isTeamLead;
            const canSeeTasks = isHost || isTeamMember;
            const memberIds = new Set(team.members.map((m) => m.user_id));
            const addablePeople = candidatePeople.filter((p) => !memberIds.has(p.id));

            return (
              <section
                key={team.id}
                className="overflow-hidden rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)]"
              >
                {/* Team Header */}
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--cf-border)]/70 p-4">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className="mt-1 h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: team.color || '#3D4B59' }}
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-[var(--cf-ink)]">
                          {team.name}
                        </h3>
                        {team.can_checkin && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-500">
                            <Shield className="h-2.5 w-2.5" />
                            Check-In
                          </span>
                        )}
                        {team.can_manage_registrations && (
                          <span className="rounded-full bg-[var(--cf-accent)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--cf-accent)]">
                            Approvals
                          </span>
                        )}
                        {team.can_view_registrations &&
                          !team.can_checkin &&
                          !team.can_manage_registrations && (
                            <span className="rounded-full bg-[var(--cf-canvas)] px-2 py-0.5 text-[10px] font-medium text-[var(--cf-muted)] border border-[var(--cf-border)]">
                              Roster View
                            </span>
                          )}
                      </div>
                      {team.description && (
                        <p className="text-xs text-[var(--cf-muted)]">{team.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {onOpenTeamChat && (isHost || isTeamMember) && (
                      <button
                        type="button"
                        disabled={chatBusyTeamId === team.id}
                        onClick={async () => {
                          setChatBusyTeamId(team.id);
                          try {
                            await onOpenTeamChat(team);
                          } finally {
                            setChatBusyTeamId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--cf-accent)]/40 bg-[var(--cf-accent)]/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--cf-accent)] hover:bg-[var(--cf-accent)]/20 disabled:opacity-50"
                      >
                        <MessageSquare className="h-3 w-3" />
                        <span>
                          {chatBusyTeamId === team.id
                            ? 'Opening...'
                            : team.chat_conversation_id
                              ? 'Team Chat'
                              : 'Start Team Chat'}
                        </span>
                      </button>
                    )}
                    {canManageTeam && (
                      <button
                        type="button"
                        onClick={() =>
                          setAddingMemberTeamId((prev) =>
                            prev === team.id ? null : team.id
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
                      >
                        <UserPlus className="h-3 w-3 text-[var(--cf-accent)]" />
                        <span>Add Member</span>
                      </button>
                    )}
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => void onDeleteTeam(team.id)}
                        title="Delete team"
                        className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Add Member Inline Picker */}
                {addingMemberTeamId === team.id && canManageTeam && (
                  <div className="border-b border-[var(--cf-border)]/70 bg-[var(--cf-canvas)]/70 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[var(--cf-ink)]">
                        Add person to {team.name}
                      </span>
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="text-[var(--cf-muted)]">Role:</span>
                        <select
                          value={memberRolePick}
                          onChange={(e) =>
                            setMemberRolePick(e.target.value as EventTeamRole)
                          }
                          className="rounded border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-0.5 text-[11px] text-[var(--cf-ink)]"
                        >
                          <option value="member">Member</option>
                          <option value="lead">Team Lead</option>
                        </select>
                      </div>
                    </div>

                    {addablePeople.length === 0 ? (
                      <p className="text-xs text-[var(--cf-muted)]">
                        Everyone from your contacts and event attendees is already in this team.
                      </p>
                    ) : (
                      <div className="max-h-36 overflow-y-auto rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] divide-y divide-[var(--cf-border)]/60">
                        {addablePeople.map((person) => (
                          <div
                            key={person.id}
                            className="flex items-center justify-between px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Avatar
                                name={person.full_name}
                                src={person.avatar_url}
                                size="xs"
                              />
                              <span className="truncate font-medium text-[var(--cf-ink)]">
                                {person.full_name}
                              </span>
                              <span className="text-[10.5px] text-[var(--cf-muted)]">
                                @{person.username}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void onUpsertTeamMember(team.id, person.id, memberRolePick)
                              }
                              className="inline-flex items-center gap-1 rounded-md bg-[var(--cf-accent)] px-2 py-1 text-[11px] font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
                            >
                              <Plus className="h-3 w-3" />
                              <span>Add</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Team Members */}
                <div className="p-4 space-y-3">
                  <div className="space-y-1.5">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                      Members ({team.members.length})
                    </p>
                    {team.members.length === 0 ? (
                      <p className="text-xs text-[var(--cf-muted)]">
                        No members assigned yet.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {team.members.map((m) => (
                          <div
                            key={m.user_id}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cf-border)] bg-[var(--cf-canvas)] pl-1.5 pr-2 py-1 text-xs"
                          >
                            <Avatar
                              name={m.profile?.full_name || 'Member'}
                              src={m.profile?.avatar_url}
                              size="xs"
                            />
                            <span className="font-medium text-[var(--cf-ink)]">
                              {m.profile?.full_name || 'Member'}
                            </span>
                            {m.role === 'lead' && (
                              <span
                                title="Team Lead"
                                className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-500"
                              >
                                <Crown className="h-2.5 w-2.5" />
                                Lead
                              </span>
                            )}
                            {canManageTeam && (
                              <div className="flex items-center gap-0.5 ml-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onUpsertTeamMember(
                                      team.id,
                                      m.user_id,
                                      m.role === 'lead' ? 'member' : 'lead'
                                    )
                                  }
                                  title={
                                    m.role === 'lead' ? 'Set as member' : 'Promote to Team Lead'
                                  }
                                  className="rounded p-0.5 text-[var(--cf-muted)] hover:text-amber-500"
                                >
                                  <Crown className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onRemoveTeamMember(team.id, m.user_id)
                                  }
                                  title="Remove from team"
                                  className="rounded p-0.5 text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                                >
                                  <UserMinus className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Team Tasks & Checklists (visible to organizers & team members) */}
                  {canSeeTasks && (
                    <div className="space-y-2 pt-2 border-t border-[var(--cf-border)]/60">
                      <div className="flex items-center justify-between">
                        <p className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                          <ListTodo className="h-3 w-3" />
                          <span>
                            Tasks ({doneCount}/{teamTasks.length} done)
                          </span>
                        </p>
                        {canManageTeam && (
                          <button
                            type="button"
                            onClick={() =>
                              setAddingTaskTeamId((prev) =>
                                prev === team.id ? null : team.id
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--cf-accent)] hover:underline"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Add Task</span>
                          </button>
                        )}
                      </div>

                      {addingTaskTeamId === team.id && canManageTeam && (
                        <form
                          onSubmit={(e) => void handleSubmitTask(e, team.id)}
                          className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 space-y-2"
                        >
                          <input
                            type="text"
                            required
                            maxLength={160}
                            value={taskTitle}
                            onChange={(e) => setTaskTitle(e.target.value)}
                            placeholder="Task title (e.g., Set up registration desk & QR tablets)"
                            className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 py-1.5 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={taskAssigneeId}
                              onChange={(e) => setTaskAssigneeId(e.target.value)}
                              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-1.5 text-xs text-[var(--cf-ink)]"
                            >
                              <option value="">Unassigned</option>
                              {team.members.map((m) => (
                                <option key={m.user_id} value={m.user_id}>
                                  {m.profile?.full_name || 'Member'}
                                </option>
                              ))}
                            </select>
                            <select
                              value={taskPriority}
                              onChange={(e) =>
                                setTaskPriority(e.target.value as EventTaskPriority)
                              }
                              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-1.5 text-xs text-[var(--cf-ink)]"
                            >
                              <option value="low">Low priority</option>
                              <option value="medium">Medium priority</option>
                              <option value="high">High priority</option>
                            </select>
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setAddingTaskTeamId(null)}
                              className="rounded-lg px-2.5 py-1 text-xs text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={savingTask || taskTitle.trim().length < 2}
                              className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              <span>Save Task</span>
                            </button>
                          </div>
                        </form>
                      )}

                      {teamTasks.length === 0 ? (
                        <p className="text-xs text-[var(--cf-muted)]">
                          No checklist tasks yet.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {teamTasks.map((task) => {
                            const nextStatus = cycleTaskStatus(task.status);
                            return (
                              <div
                                key={task.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--cf-border)]/70 bg-[var(--cf-canvas)] px-3 py-2"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void onUpdateTaskStatus(task.id, nextStatus)
                                    }
                                    title={`Mark as ${nextStatus.replace('_', ' ')}`}
                                    className="shrink-0 text-[var(--cf-muted)] hover:text-[var(--cf-accent)]"
                                  >
                                    {task.status === 'done' ? (
                                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                    ) : task.status === 'in_progress' ? (
                                      <Clock className="h-4 w-4 text-amber-500" />
                                    ) : (
                                      <Circle className="h-4 w-4" />
                                    )}
                                  </button>
                                  <div className="min-w-0">
                                    <p
                                      className={`truncate text-xs font-medium ${
                                        task.status === 'done'
                                          ? 'line-through text-[var(--cf-muted)]'
                                          : 'text-[var(--cf-ink)]'
                                      }`}
                                    >
                                      {task.title}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--cf-muted)]">
                                      <span
                                        className={`capitalize font-medium ${
                                          task.priority === 'high'
                                            ? 'text-[var(--cf-danger)]'
                                            : task.priority === 'medium'
                                              ? 'text-amber-500'
                                              : 'text-[var(--cf-muted)]'
                                        }`}
                                      >
                                        {task.priority}
                                      </span>
                                      <span>·</span>
                                      <span className="capitalize">
                                        {task.status.replace('_', ' ')}
                                      </span>
                                      {task.assignee?.full_name && (
                                        <>
                                          <span>·</span>
                                          <span>{task.assignee.full_name}</span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {canManageTeam && (
                                  <button
                                    type="button"
                                    onClick={() => void onDeleteTask(task.id)}
                                    aria-label="Delete task"
                                    className="rounded p-1 text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Live On-Site Incident / Issue Desk (Staff & Organizers) */}
      {(isHost || isStaff) && onReportIncident && (
        <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--cf-ink)]">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                <span>
                  On-Site Incident &amp; Issue Desk (
                  {incidents.filter((i) => i.status !== 'resolved').length} open)
                </span>
              </h2>
              <p className="text-[11px] text-[var(--cf-muted)]">
                Log live venue, AV, security, or crowd issues and dispatch them to a team.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowIncidentForm((p) => !p)}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Report Issue</span>
            </button>
          </div>

          {showIncidentForm && (
            <form
              onSubmit={(e) => void handleIncidentSubmit(e)}
              className="grid gap-2 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 sm:grid-cols-2"
            >
              <input
                type="text"
                required
                placeholder="Issue description * (e.g., Mic 2 dead at Main Stage)"
                value={incTitle}
                onChange={(e) => setIncTitle(e.target.value)}
                className="sm:col-span-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <input
                type="text"
                placeholder="Location (e.g., Gate 2, Hall B)"
                value={incLocation}
                onChange={(e) => setIncLocation(e.target.value)}
                className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs text-[var(--cf-ink)]"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={incSeverity}
                  onChange={(e) => setIncSeverity(e.target.value as EventIncidentSeverity)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-1.5 text-xs text-[var(--cf-ink)]"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
                <select
                  value={incTeamId}
                  onChange={(e) => setIncTeamId(e.target.value)}
                  className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-1.5 text-xs text-[var(--cf-ink)]"
                >
                  <option value="">Assign team</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIncidentForm(false)}
                  className="rounded-lg px-3 py-1 text-xs text-[var(--cf-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingIncident || incTitle.trim().length < 2}
                  className="rounded-lg bg-amber-600 px-3.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {savingIncident ? 'Logging...' : 'Log Incident'}
                </button>
              </div>
            </form>
          )}

          {incidents.length === 0 ? (
            <p className="text-xs text-[var(--cf-muted)]">
              All clear — no on-site incidents reported.
            </p>
          ) : (
            <div className="space-y-2">
              {incidents.map((inc) => {
                const assignedTeam = teams.find((t) => t.id === inc.assigned_team_id);
                return (
                  <div
                    key={inc.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                      inc.status === 'resolved'
                        ? 'border-[var(--cf-border)] bg-[var(--cf-canvas)] opacity-75'
                        : inc.severity === 'critical' || inc.severity === 'high'
                          ? 'border-[var(--cf-danger)]/50 bg-[var(--cf-danger-bg)]/40'
                          : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            inc.severity === 'critical'
                              ? 'bg-red-600 text-white'
                              : inc.severity === 'high'
                                ? 'bg-amber-500/20 text-amber-500'
                                : 'bg-[var(--cf-surface)] text-[var(--cf-muted)]'
                          }`}
                        >
                          {inc.severity}
                        </span>
                        <span
                          className={`font-semibold ${
                            inc.status === 'resolved'
                              ? 'line-through text-[var(--cf-muted)]'
                              : 'text-[var(--cf-ink)]'
                          }`}
                        >
                          {inc.title}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-[var(--cf-muted)]">
                        {[
                          inc.location && `Location: ${inc.location}`,
                          assignedTeam && `Team: ${assignedTeam.name}`,
                          inc.reporter?.full_name && `Reported by ${inc.reporter.full_name}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    {onUpdateIncidentStatus && (
                      <select
                        aria-label="Incident status"
                        value={inc.status}
                        onChange={(e) =>
                          void onUpdateIncidentStatus(
                            inc.id,
                            e.target.value as EventIncidentStatus
                          )
                        }
                        className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-2 py-1 text-[11px] font-medium text-[var(--cf-ink)]"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
