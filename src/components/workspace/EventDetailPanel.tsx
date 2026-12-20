import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Briefcase,
  Calendar,
  CalendarClock,
  Check,
  ClipboardCheck,
  Clock,
  Globe,
  Handshake,
  Layers,
  Lock,
  MapPin,
  QrCode,
  Radio,
  Repeat,
  ScanLine,
  Send,
  Share2,
  Shield,
  ShieldOff,
  Star,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { eventService } from '../../services/eventService';
import { conversationService } from '../../services/conversationService';
import { getSupabaseClient } from '../../lib/supabase';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { EventGuestsSponsorsTab } from '../events/EventGuestsSponsorsTab';
import { EventPassQrModal } from '../events/EventPassQrModal';
import { EventPassScannerModal } from '../events/EventPassScannerModal';
import { EventPlanningTab } from '../events/EventPlanningTab';
import { EventRegistrationModal } from '../events/EventRegistrationModal';
import { EventRegistrationsTab } from '../events/EventRegistrationsTab';
import { EventScheduleTab } from '../events/EventScheduleTab';
import { EventSubEventsTab } from '../events/EventSubEventsTab';
import { EventTeamsTab } from '../events/EventTeamsTab';
import { useToast } from '../../contexts/ToastContext';
import { formatConversationDate } from '../../utils/formatters';
import type {
  BuzzEvent,
  Contact,
  EventAnnouncement,
  EventBroadcastAudience,
  EventBudgetCategory,
  EventBudgetItem,
  EventBudgetStatus,
  EventCategory,
  EventComment,
  EventDocument,
  EventDocumentCategory,
  EventDocumentStatus,
  EventFeedback,
  EventGuest,
  EventGuestCategory,
  EventIncident,
  EventIncidentSeverity,
  EventIncidentStatus,
  EventMode,
  EventPassTier,
  EventRegistration,
  EventScheduleItem,
  EventScheduleStatus,
  EventSponsor,
  EventSponsorStatus,
  EventSponsorTier,
  EventStall,
  EventStallCategory,
  EventStallStatus,
  EventTask,
  EventTaskPriority,
  EventTaskStatus,
  EventTeam,
  EventTeamCategory,
  EventTeamRole,
  EventVendor,
  EventVendorStatus,
} from '../../types/chat';

interface EventDetailPanelProps {
  event: BuzzEvent;
  allEvents?: BuzzEvent[];
  currentUserId: string;
  contacts: Contact[];
  onBackMobile: () => void;
  onRefreshEvents: () => Promise<void>;
  onSelectEvent?: (eventId: string) => void;
  onLaunchOrJoinRoom?: (event: BuzzEvent) => Promise<void>;
  onOpenConversation?: (conversationId: string) => Promise<void>;
}

export const EventDetailPanel: React.FC<EventDetailPanelProps> = ({
  event,
  allEvents = [],
  currentUserId,
  contacts,
  onBackMobile,
  onRefreshEvents,
  onSelectEvent,
  onLaunchOrJoinRoom,
  onOpenConversation,
}) => {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<
    'overview' | 'subevents' | 'registrations' | 'schedule' | 'guests' | 'teams' | 'planning'
  >('overview');
  const [comments, setComments] = useState<EventComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [selectedInvites, setSelectedInvites] = useState<Set<string>>(new Set());
  const [sendingInvites, setSendingInvites] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // Corporate event state: Teams, Tasks, Registrations & Check-In
  const [teams, setTeams] = useState<EventTeam[]>([]);
  const [tasks, setTasks] = useState<EventTask[]>([]);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [corporateMissingMigration, setCorporateMissingMigration] = useState(false);

  // Event Suite Pro (Migration 010) state
  const [proMissingMigration, setProMissingMigration] = useState(false);
  const [guests, setGuests] = useState<EventGuest[]>([]);
  const [sponsors, setSponsors] = useState<EventSponsor[]>([]);
  const [schedule, setSchedule] = useState<EventScheduleItem[]>([]);
  const [announcements, setAnnouncements] = useState<EventAnnouncement[]>([]);
  const [budgetItems, setBudgetItems] = useState<EventBudgetItem[]>([]);
  const [vendors, setVendors] = useState<EventVendor[]>([]);
  const [documents, setDocuments] = useState<EventDocument[]>([]);
  const [incidents, setIncidents] = useState<EventIncident[]>([]);
  const [feedback, setFeedback] = useState<EventFeedback[]>([]);
  const [stalls, setStalls] = useState<EventStall[]>([]);
  const [festivalMissingMigration, setFestivalMissingMigration] = useState(false);

  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [myPassModalOpen, setMyPassModalOpen] = useState(false);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);

  const loadComments = useCallback(async () => {
    setLoadingComments(true);
    try {
      const list = await eventService.listComments(event.id);
      setComments(list);
    } catch (err) {
      console.error('Failed to load event comments:', err);
    } finally {
      setLoadingComments(false);
    }
  }, [event.id]);

  const loadCorporateData = useCallback(async () => {
    try {
      const [teamRes, regRes, taskList, proRes, stallRes] = await Promise.all([
        eventService.listTeams(event.id),
        eventService.listRegistrations(event.id),
        eventService.listTasks(event.id),
        eventService.listProSuite(event.id),
        eventService.listStalls(event.id),
      ]);
      if (teamRes.missingTable || regRes.missingTable) {
        setCorporateMissingMigration(true);
        setTeams([]);
        setRegistrations([]);
        setTasks([]);
      } else {
        setCorporateMissingMigration(false);
        setTeams(teamRes.teams);
        setRegistrations(regRes.registrations);
        setTasks(taskList);
      }

      setProMissingMigration(proRes.missingMigration);
      setGuests(proRes.guests);
      setSponsors(proRes.sponsors);
      setSchedule(proRes.schedule);
      setAnnouncements(proRes.announcements);
      setBudgetItems(proRes.budgetItems);
      setVendors(proRes.vendors);
      setDocuments(proRes.documents);
      setIncidents(proRes.incidents);
      setFeedback(proRes.feedback);
      setFestivalMissingMigration(stallRes.missingTable);
      setStalls(stallRes.stalls);
    } catch (err) {
      console.error('Failed to load event operations data:', err);
    }
  }, [event.id]);

  // Reset tab to overview when switching between parent festival and sub-events
  useEffect(() => {
    setActiveTab('overview');
  }, [event.id]);

  useEffect(() => {
    void loadComments();
    void loadCorporateData();
  }, [loadComments, loadCorporateData]);

  // Live Realtime updates for event-day check-ins, registrations, teams, and tasks
  useEffect(() => {
    if (corporateMissingMigration) return;
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`event-ops-${event.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_registrations', filter: `event_id=eq.${event.id}` },
        () => {
          void loadCorporateData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_teams', filter: `event_id=eq.${event.id}` },
        () => {
          void loadCorporateData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_team_members', filter: `event_id=eq.${event.id}` },
        () => {
          void loadCorporateData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_tasks', filter: `event_id=eq.${event.id}` },
        () => {
          void loadCorporateData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_schedule_items', filter: `event_id=eq.${event.id}` },
        () => {
          void loadCorporateData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_incidents', filter: `event_id=eq.${event.id}` },
        () => {
          void loadCorporateData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_announcements', filter: `event_id=eq.${event.id}` },
        () => {
          void loadCorporateData();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [event.id, corporateMissingMigration, loadCorporateData]);

  const isPrimaryHost = event.creator_id === currentUserId;
  const isHost = useMemo(
    () => isPrimaryHost || event.hosts.some((h) => h.user_id === currentUserId),
    [event.hosts, currentUserId, isPrimaryHost]
  );

  const myTeams = useMemo(
    () => teams.filter((t) => t.members.some((m) => m.user_id === currentUserId)),
    [teams, currentUserId]
  );

  const isStaff = isHost || myTeams.length > 0;

  const parentEvent = useMemo(
    () =>
      event.parent_event_id
        ? allEvents.find((e) => e.id === event.parent_event_id) ?? null
        : null,
    [allEvents, event.parent_event_id]
  );

  const subEvents = useMemo(
    () => allEvents.filter((e) => e.parent_event_id === event.id),
    [allEvents, event.id]
  );

  const canViewRoster = useMemo(
    () =>
      isHost ||
      myTeams.some(
        (t) => t.can_view_registrations || t.can_manage_registrations || t.can_checkin
      ),
    [isHost, myTeams]
  );

  const canManageRegistrations = useMemo(
    () => isHost || myTeams.some((t) => t.can_manage_registrations),
    [isHost, myTeams]
  );

  const canCheckIn = useMemo(
    () => isHost || myTeams.some((t) => t.can_checkin),
    [isHost, myTeams]
  );

  const myRegistration = useMemo(
    () => registrations.find((r) => r.user_id === currentUserId) ?? null,
    [registrations, currentUserId]
  );

  const activeRegCount = useMemo(
    () => registrations.filter((r) => r.status !== 'cancelled').length,
    [registrations]
  );

  const pendingRegCount = useMemo(
    () => registrations.filter((r) => r.status === 'pending').length,
    [registrations]
  );

  const myRsvp = useMemo(
    () => event.rsvps.find((r) => r.user_id === currentUserId) ?? null,
    [event.rsvps, currentUserId]
  );

  const goingRsvps = useMemo(
    () => event.rsvps.filter((r) => r.status === 'going'),
    [event.rsvps]
  );
  const interestedRsvps = useMemo(
    () => event.rsvps.filter((r) => r.status === 'interested'),
    [event.rsvps]
  );
  const waitlistRsvps = useMemo(
    () => event.rsvps.filter((r) => r.status === 'waitlist'),
    [event.rsvps]
  );

  const hostUserIds = useMemo(
    () => new Set(event.hosts.map((h) => h.user_id)),
    [event.hosts]
  );

  const invitableContacts = useMemo(() => {
    const existing = new Set(event.rsvps.map((r) => r.user_id));
    existing.add(currentUserId);
    return contacts.filter((c) => c.profile && !existing.has(c.profile.id));
  }, [contacts, event.rsvps, currentUserId]);

  const isPast = new Date(event.ends_at).getTime() < Date.now();
  const isCancelled = event.status === 'cancelled';

  const startDate = new Date(event.starts_at);
  const endDate = new Date(event.ends_at);
  const dateLabel = startDate.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timeRangeLabel = `${startDate.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })} – ${endDate.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })}`;

  const handleRsvp = async (status: 'going' | 'interested' | 'not_going') => {
    if (rsvpBusy || isCancelled) return;
    setRsvpBusy(true);
    try {
      const result = await eventService.rsvpEvent(event.id, status, true);
      await onRefreshEvents();
      if (result === 'waitlist') {
        showToast('Event is at capacity — you were added to the waitlist.', 'info');
      } else if (result === 'going') {
        showToast("You're marked as Going!", 'success');
      } else if (result === 'interested') {
        showToast('Marked as Interested.', 'success');
      } else {
        showToast('RSVP updated to Not Going.', 'info');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update RSVP.',
        'error'
      );
    } finally {
      setRsvpBusy(false);
    }
  };

  const handleSendInvites = async () => {
    if (selectedInvites.size === 0 || sendingInvites) return;
    setSendingInvites(true);
    try {
      const count = await eventService.inviteUsers(event.id, Array.from(selectedInvites));
      setSelectedInvites(new Set());
      setInviteOpen(false);
      await onRefreshEvents();
      showToast(
        count > 0
          ? `Sent ${count} event ${count === 1 ? 'invitation' : 'invitations'}.`
          : 'Selected contacts were already invited.',
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to send invitations.',
        'error'
      );
    } finally {
      setSendingInvites(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      await eventService.postComment(event.id, commentText);
      setCommentText('');
      await loadComments();
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to post comment.',
        'error'
      );
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await eventService.deleteComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to delete comment.',
        'error'
      );
    }
  };

  const handleToggleCoHost = async (targetUserId: string, currentlyCoHost: boolean) => {
    try {
      await eventService.manageCoHost(event.id, targetUserId, !currentlyCoHost);
      await onRefreshEvents();
      showToast(
        currentlyCoHost ? 'Co-host role removed.' : 'Promoted to Co-host.',
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to update co-host.',
        'error'
      );
    }
  };

  const handleConfirmCancel = async () => {
    setCancelling(true);
    try {
      await eventService.cancelEvent(event.id);
      setConfirmCancel(false);
      await onRefreshEvents();
      showToast('Event cancelled and attendees notified.', 'info');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Unable to cancel event.',
        'error'
      );
    } finally {
      setCancelling(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/app/hub`);
      showToast('Event link copied.', 'success');
    } catch {
      showToast('Could not copy link.', 'error');
    }
  };

  // Corporate Event Handlers
  const handleSubmitRegistration = async (formData: Record<string, string>) => {
    const res = await eventService.registerForEvent(event.id, formData);
    await Promise.all([loadCorporateData(), onRefreshEvents()]);
    if (res.status === 'pending') {
      showToast('Registration submitted — awaiting organizer approval.', 'info');
    } else if (res.status === 'waitlist') {
      showToast('Event is full — you were added to the waitlist.', 'info');
    } else {
      showToast(`Registered! Your entry pass is ${res.pass_code}.`, 'success');
      setMyPassModalOpen(true);
    }
  };

  const handleCancelRegistration = async () => {
    try {
      await eventService.cancelRegistration(event.id);
      await Promise.all([loadCorporateData(), onRefreshEvents()]);
      showToast('Your registration was cancelled.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel registration.', 'error');
    }
  };

  const handleReviewRegistration = async (
    registrationId: string,
    decision: 'approved' | 'rejected'
  ) => {
    try {
      await eventService.reviewRegistration(registrationId, decision);
      await Promise.all([loadCorporateData(), onRefreshEvents()]);
      showToast(
        decision === 'approved' ? 'Registration approved!' : 'Registration rejected.',
        decision === 'approved' ? 'success' : 'info'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to review registration.', 'error');
    }
  };

  const handleToggleCheckIn = async (registrationId: string, checkedIn: boolean) => {
    try {
      await eventService.setAttendeeCheckIn(registrationId, checkedIn);
      await loadCorporateData();
      showToast(checkedIn ? 'Attendee marked as joined!' : 'Check-in undone.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update check-in.', 'error');
    }
  };

  const handleCheckInPassCode = async (passCode: string) => {
    const result = await eventService.checkInByPassCode(event.id, passCode);
    if (result.ok) {
      await loadCorporateData();
    }
    return result;
  };

  const handleToggleRequireApproval = async (requireApproval: boolean) => {
    try {
      await eventService.updateRegistrationSettings(event.id, {
        registrationEnabled: event.registration_enabled ?? true,
        requireApproval,
      });
      await onRefreshEvents();
      showToast(
        requireApproval
          ? 'New registrations now require approval.'
          : 'New registrations are now auto-approved.',
        'success'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update setting.', 'error');
    }
  };

  const handleCreateTeam = async (params: {
    name: string;
    category: EventTeamCategory;
    description: string;
    color: string;
    canViewRegistrations: boolean;
    canManageRegistrations: boolean;
    canCheckin: boolean;
  }) => {
    try {
      await eventService.createTeam(event.id, params);
      await loadCorporateData();
      showToast(`Team "${params.name}" created.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to create team.', 'error');
    }
  };

  const handleDeleteTeam = async (teamId: string) => {
    try {
      await eventService.deleteTeam(teamId);
      await loadCorporateData();
      showToast('Team deleted.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete team.', 'error');
    }
  };

  const handleUpsertTeamMember = async (
    teamId: string,
    userId: string,
    role: EventTeamRole
  ) => {
    try {
      await eventService.upsertTeamMember(teamId, userId, role);
      await loadCorporateData();
      showToast('Team roster updated.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update team member.', 'error');
    }
  };

  const handleRemoveTeamMember = async (teamId: string, userId: string) => {
    try {
      await eventService.removeTeamMember(teamId, userId);
      await loadCorporateData();
      showToast('Member removed from team.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to remove member.', 'error');
    }
  };

  const handleCreateTask = async (
    teamId: string,
    params: {
      title: string;
      notes: string;
      assigneeId: string | null;
      priority: EventTaskPriority;
      dueAt: string | null;
    }
  ) => {
    try {
      await eventService.createTask(teamId, params);
      await loadCorporateData();
      showToast('Task added.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to create task.', 'error');
    }
  };

  const handleUpdateTaskStatus = async (taskId: string, status: EventTaskStatus) => {
    try {
      await eventService.updateTaskStatus(taskId, status);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update task.', 'error');
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    try {
      await eventService.deleteTask(taskId);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete task.', 'error');
    }
  };

  // Pro Suite Handlers (Migration 010)
  const handleUpdateTier = async (registrationId: string, tier: EventPassTier) => {
    try {
      await eventService.updateRegistrationTier(registrationId, tier);
      await loadCorporateData();
      showToast(`Pass tier updated to ${tier.toUpperCase()}.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update tier.', 'error');
    }
  };

  const handleOpenTeamChat = async (team: EventTeam) => {
    try {
      let convId = team.chat_conversation_id ?? null;
      if (!convId) {
        const memberIds = Array.from(
          new Set([
            ...team.members.map((m) => m.user_id),
            ...event.hosts.map((h) => h.user_id),
          ])
        ).filter((id) => id !== currentUserId);
        convId = await conversationService.createGroupConversation({
          title: `${event.title} · ${team.name}`,
          description: team.description || `${team.name} team coordination chat`,
          memberIds,
        });
        await eventService.linkTeamChat(team.id, convId);
        await loadCorporateData();
        showToast(`Created team chat for ${team.name}!`, 'success');
      }
      if (onOpenConversation && convId) {
        await onOpenConversation(convId);
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to open team chat.', 'error');
    }
  };

  const handleAddGuest = async (params: {
    name: string;
    roleTitle: string;
    organization: string;
    category: EventGuestCategory;
    bio: string;
    contactInfo: string;
  }) => {
    try {
      await eventService.addGuest(event.id, params);
      await loadCorporateData();
      showToast(`Added ${params.name} to Guests & Speakers.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to add guest.', 'error');
    }
  };

  const handleDeleteGuest = async (guestId: string) => {
    try {
      await eventService.deleteGuest(guestId);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to remove guest.', 'error');
    }
  };

  const handleAddSponsor = async (params: {
    name: string;
    tier: EventSponsorTier;
    contributionAmount: number;
    contributionNotes: string;
    websiteUrl: string;
    contactName: string;
    contactInfo: string;
    status: EventSponsorStatus;
  }) => {
    try {
      await eventService.addSponsor(event.id, params);
      await loadCorporateData();
      showToast(`Added sponsor ${params.name}.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to add sponsor.', 'error');
    }
  };

  const handleDeleteSponsor = async (sponsorId: string) => {
    try {
      await eventService.deleteSponsor(sponsorId);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to remove sponsor.', 'error');
    }
  };

  const handleAddScheduleItem = async (params: {
    title: string;
    startsAt: string;
    endsAt: string | null;
    location: string;
    ownerLabel: string;
    teamId: string | null;
    notes: string;
  }) => {
    try {
      await eventService.addScheduleItem(event.id, params);
      await loadCorporateData();
      showToast('Added segment to Run of Show.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to add schedule item.', 'error');
    }
  };

  const handleUpdateScheduleStatus = async (itemId: string, status: EventScheduleStatus) => {
    try {
      await eventService.updateScheduleStatus(itemId, status);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update schedule.', 'error');
    }
  };

  const handleDeleteScheduleItem = async (itemId: string) => {
    try {
      await eventService.deleteScheduleItem(itemId);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete schedule item.', 'error');
    }
  };

  const handleSendBroadcast = async (params: {
    title: string;
    body: string;
    audience: EventBroadcastAudience;
  }) => {
    try {
      const count = await eventService.sendBroadcast(event.id, params);
      await loadCorporateData();
      showToast(`Broadcast sent to ${count} ${count === 1 ? 'person' : 'people'}!`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to send broadcast.', 'error');
    }
  };

  const handleUpdateBudgetConfig = async (params: {
    totalBudget: number;
    contingencyPercent: number;
    currency: string;
  }) => {
    try {
      await eventService.updateBudgetConfig(event.id, params);
      await onRefreshEvents();
      showToast('Event budget updated.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update budget.', 'error');
    }
  };

  const handleUpsertBudgetItem = async (params: {
    itemId?: string | null;
    category: EventBudgetCategory;
    title: string;
    estimatedAmount: number;
    actualAmount: number;
    status: EventBudgetStatus;
    teamId: string | null;
    notes: string;
  }) => {
    try {
      await eventService.upsertBudgetItem(event.id, params);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to save expense.', 'error');
    }
  };

  const handleDeleteBudgetItem = async (itemId: string) => {
    try {
      await eventService.deleteBudgetItem(itemId);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete expense.', 'error');
    }
  };

  const handleAddVendor = async (params: {
    name: string;
    category: string;
    contactName: string;
    contactInfo: string;
    quotedCost: number;
    status: EventVendorStatus;
    teamId: string | null;
    notes: string;
  }) => {
    try {
      await eventService.addVendor(event.id, params);
      await loadCorporateData();
      showToast(`Added vendor ${params.name}.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to add vendor.', 'error');
    }
  };

  const handleUpdateVendorStatus = async (vendorId: string, status: EventVendorStatus) => {
    try {
      await eventService.updateVendorStatus(vendorId, status);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update vendor.', 'error');
    }
  };

  const handleDeleteVendor = async (vendorId: string) => {
    try {
      await eventService.deleteVendor(vendorId);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete vendor.', 'error');
    }
  };

  const handleAddDocument = async (params: {
    title: string;
    category: EventDocumentCategory;
    url: string;
    status: EventDocumentStatus;
    notes: string;
  }) => {
    try {
      await eventService.addDocument(event.id, params);
      await loadCorporateData();
      showToast('Document added to vault.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to add document.', 'error');
    }
  };

  const handleUpdateDocumentStatus = async (docId: string, status: EventDocumentStatus) => {
    try {
      await eventService.updateDocumentStatus(docId, status);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update document.', 'error');
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    try {
      await eventService.deleteDocument(docId);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete document.', 'error');
    }
  };

  const handleReportIncident = async (params: {
    title: string;
    location: string;
    details: string;
    severity: EventIncidentSeverity;
    assignedTeamId: string | null;
  }) => {
    try {
      await eventService.reportIncident(event.id, params);
      await loadCorporateData();
      showToast('Incident logged to Ops Desk.', 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to log incident.', 'error');
    }
  };

  const handleUpdateIncidentStatus = async (
    incidentId: string,
    status: EventIncidentStatus
  ) => {
    try {
      await eventService.updateIncidentStatus(incidentId, status);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update incident.', 'error');
    }
  };

  const handleSubmitFeedback = async (rating: number, comment: string) => {
    try {
      await eventService.submitFeedback(event.id, rating, comment);
      await loadCorporateData();
      showToast('Thank you for your feedback!', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to submit feedback.', 'error');
    }
  };

  // Festival Sub-Events & Stalls Handlers (Migration 011)
  const handleCreateSubEvent = async (params: {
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
  }) => {
    try {
      await eventService.createSubEvent(event.id, params);
      await onRefreshEvents();
      showToast(`Sub-event "${params.title}" created!`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to create sub-event.', 'error');
    }
  };

  const handleAddStall = async (params: {
    name: string;
    category: EventStallCategory;
    boothNumber: string;
    ownerName: string;
    ownerContact: string;
    feeAmount: number;
    status: EventStallStatus;
    notes: string;
  }) => {
    try {
      await eventService.addStall(event.id, params);
      await loadCorporateData();
      showToast(`Added "${params.name}" to Stalls & Zones.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to add stall.', 'error');
    }
  };

  const handleUpdateStallStatus = async (stallId: string, status: EventStallStatus) => {
    try {
      await eventService.updateStallStatus(stallId, status);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to update stall.', 'error');
    }
  };

  const handleDeleteStall = async (stallId: string) => {
    try {
      await eventService.deleteStall(stallId);
      await loadCorporateData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to delete stall.', 'error');
    }
  };

  const capacityPercent =
    event.capacity && event.capacity > 0
      ? Math.min(100, Math.round((goingRsvps.length / event.capacity) * 100))
      : null;

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-[var(--cf-canvas)] text-[var(--cf-ink)]">
      {/* Cover Banner */}
      <div
        className="relative shrink-0 px-4 sm:px-6 pt-4 pb-5 text-[#F5F0E5]"
        style={{
          background: `linear-gradient(135deg, ${event.cover_color || '#3D4B59'}, #1B211C)`,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to Hub"
            className="inline-flex md:hidden items-center gap-1 rounded-lg bg-black/25 px-2.5 py-1.5 text-xs font-medium text-[#F5F0E5] hover:bg-black/40"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <div className="flex flex-wrap items-center gap-1.5 ml-auto">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium capitalize">
              {event.visibility === 'private' ? (
                <Lock className="h-3 w-3" />
              ) : event.visibility === 'community' ? (
                <Layers className="h-3 w-3" />
              ) : (
                <Globe className="h-3 w-3" />
              )}
              <span>
                {event.community?.name
                  ? `${event.community.name} · ${event.visibility}`
                  : event.visibility}
              </span>
            </span>
            {isCancelled && (
              <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-semibold">
                Cancelled
              </span>
            )}
            {!isCancelled && isPast && (
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold">
                Past Event
              </span>
            )}
          </div>
        </div>

        <h1 className="mt-4 font-serif-editorial text-2xl sm:text-3xl font-semibold leading-tight">
          {event.title}
        </h1>

        {(parentEvent || event.prize_pool || Number(event.entry_fee) > 0 || event.team_registration_enabled) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
            {parentEvent && onSelectEvent && (
              <button
                type="button"
                onClick={() => onSelectEvent(parentEvent.id)}
                className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 font-semibold text-[#F5F0E5] hover:bg-white/25 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Part of {parentEvent.title}</span>
              </button>
            )}
            {event.team_registration_enabled && (
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold">
                Squad / Team Event
              </span>
            )}
            {Number(event.entry_fee) > 0 && (
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold">
                Entry Fee: {event.currency || 'USD'} {Number(event.entry_fee).toLocaleString()}
              </span>
            )}
            {event.prize_pool && (
              <span className="rounded-full bg-amber-400/25 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                🏆 Prize: {event.prize_pool}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6">
        {/* 3 Info Summary Cards */}
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3.5">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
            <div className="min-w-0 text-xs">
              <p className="font-semibold text-[var(--cf-ink)]">{dateLabel}</p>
              <p className="text-[var(--cf-muted)]">{timeRangeLabel}</p>
              {event.recurrence !== 'none' && (
                <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[var(--cf-accent)] capitalize">
                  <Repeat className="h-3 w-3" />
                  <span>Repeats {event.recurrence}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3.5">
            {event.event_mode === 'online' ? (
              <Radio className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
            ) : (
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
            )}
            <div className="min-w-0 text-xs">
              <p className="font-semibold text-[var(--cf-ink)]">
                {event.event_mode === 'online' ? 'Online · Buzz Room' : 'In-Person'}
              </p>
              <p className="truncate text-[var(--cf-muted)]">
                {event.event_mode === 'online'
                  ? event.room_enabled
                    ? 'Live audio/video room ready in Calls → Rooms'
                    : 'Online event'
                  : event.location || 'Location TBA'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-3.5">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
            <div className="min-w-0 flex-1 text-xs">
              <p className="font-semibold text-[var(--cf-ink)] tabular-nums">
                {goingRsvps.length}
                {event.capacity ? ` / ${event.capacity}` : ''} going
                {interestedRsvps.length > 0 ? ` · ${interestedRsvps.length} interested` : ''}
              </p>
              {capacityPercent !== null ? (
                <>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--cf-canvas)]">
                    <div
                      className="h-full rounded-full bg-[var(--cf-accent)] transition-all"
                      style={{ width: `${capacityPercent}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[10.5px] text-[var(--cf-muted)]">
                    {waitlistRsvps.length > 0
                      ? `${waitlistRsvps.length} on waitlist`
                      : `Waitlist opens at ${event.capacity}`}
                  </p>
                </>
              ) : (
                <p className="text-[var(--cf-muted)]">Open capacity</p>
              )}
            </div>
          </div>
        </div>

        {/* RSVP & Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {!isCancelled && !corporateMissingMigration && (
            myRegistration && myRegistration.status !== 'cancelled' ? (
              <button
                type="button"
                onClick={() => setMyPassModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>My QR Pass ({myRegistration.pass_code})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setRegisterModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                <span>Register</span>
              </button>
            )
          )}

          {canCheckIn && !isCancelled && !corporateMissingMigration && (
            <button
              type="button"
              onClick={() => setScannerModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-500 hover:bg-emerald-500/25"
            >
              <ScanLine className="h-3.5 w-3.5" />
              <span>Scan Check-In</span>
            </button>
          )}

          {!isCancelled && !isPast && (
            <>
              <button
                type="button"
                disabled={rsvpBusy}
                onClick={() => void handleRsvp('going')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  myRsvp?.status === 'going' || myRsvp?.status === 'waitlist'
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
                }`}
              >
                <Check className="h-3.5 w-3.5" />
                <span>
                  {myRsvp?.status === 'waitlist' ? 'On Waitlist' : 'Going'}
                </span>
              </button>

              <button
                type="button"
                disabled={rsvpBusy}
                onClick={() => void handleRsvp('interested')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  myRsvp?.status === 'interested'
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
                }`}
              >
                <Star className="h-3.5 w-3.5" />
                <span>Interested</span>
              </button>

              <button
                type="button"
                disabled={rsvpBusy}
                onClick={() => void handleRsvp('not_going')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  myRsvp?.status === 'not_going'
                    ? 'border-[var(--cf-danger)] bg-[var(--cf-danger-bg)] text-[var(--cf-danger)]'
                    : 'border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]'
                }`}
              >
                <XCircle className="h-3.5 w-3.5" />
                <span>Not Going</span>
              </button>
            </>
          )}

          {event.event_mode === 'online' &&
            event.room_enabled &&
            !isCancelled &&
            onLaunchOrJoinRoom && (
              <button
                type="button"
                onClick={() => void onLaunchOrJoinRoom(event)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
              >
                <Radio className="h-3.5 w-3.5" />
                <span>
                  {event.room_id
                    ? 'Join Live Room'
                    : isHost
                      ? 'Launch Live Room'
                      : 'Open Buzz Rooms'}
                </span>
              </button>
            )}

          {isHost && !isCancelled && (
            <button
              type="button"
              onClick={() => setInviteOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs font-semibold text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
            >
              <UserPlus className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
              <span>Invite</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-xs font-semibold text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
          >
            <Share2 className="h-3.5 w-3.5 text-[var(--cf-muted)]" />
            <span>Share</span>
          </button>

          {isHost && !isCancelled && (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--cf-danger)] hover:opacity-90"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Cancel Event</span>
            </button>
          )}
        </div>

        {/* Inline Host Invite Box */}
        {inviteOpen && isHost && (
          <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[var(--cf-ink)]">
                Invite contacts to {event.title}
              </p>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="text-xs text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
              >
                Close
              </button>
            </div>
            {invitableContacts.length === 0 ? (
              <p className="text-xs text-[var(--cf-muted)]">
                All of your contacts are already invited or attending.
              </p>
            ) : (
              <>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] divide-y divide-[var(--cf-border)]/60">
                  {invitableContacts.map((c) => {
                    const p = c.profile!;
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
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[var(--cf-surface-hover)]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar name={p.full_name} src={p.avatar_url} size="xs" />
                          <span className="truncate font-medium">
                            {c.nickname || p.full_name}
                          </span>
                        </div>
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded border ${
                            checked
                              ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                              : 'border-[var(--cf-border)]'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={selectedInvites.size === 0 || sendingInvites}
                    onClick={() => void handleSendInvites()}
                    className="rounded-lg bg-[var(--cf-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
                  >
                    {sendingInvites
                      ? 'Sending...'
                      : `Send ${selectedInvites.size} ${selectedInvites.size === 1 ? 'Invite' : 'Invites'}`}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex items-center gap-1.5 border-b border-[var(--cf-border)] pb-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'overview'
                ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>Overview</span>
          </button>

          {!event.parent_event_id && (
            <button
              type="button"
              onClick={() => setActiveTab('subevents')}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === 'subevents'
                  ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                  : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>Sub-Events &amp; Stalls</span>
              {subEvents.length + stalls.length > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                    activeTab === 'subevents'
                      ? 'bg-white/20 text-[var(--cf-accent-ink)]'
                      : 'bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                  }`}
                >
                  {subEvents.length + stalls.length}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('registrations')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'registrations'
                ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            <span>Registration &amp; Check-In</span>
            {canViewRoster && activeRegCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                  activeTab === 'registrations'
                    ? 'bg-white/20 text-[var(--cf-accent-ink)]'
                    : 'bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                }`}
              >
                {activeRegCount}
              </span>
            )}
            {canManageRegistrations && pendingRegCount > 0 && (
              <span className="h-2 w-2 rounded-full bg-amber-400" title={`${pendingRegCount} pending approval`} />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('schedule')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'schedule'
                ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            <span>Schedule</span>
            {schedule.some((s) => s.status === 'live') && (
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('guests')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'guests'
                ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
            }`}
          >
            <Handshake className="h-3.5 w-3.5" />
            <span>Guests &amp; Sponsors</span>
            {guests.length + sponsors.length > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                  activeTab === 'guests'
                    ? 'bg-white/20 text-[var(--cf-accent-ink)]'
                    : 'bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                }`}
              >
                {guests.length + sponsors.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('teams')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'teams'
                ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
            }`}
          >
            <Briefcase className="h-3.5 w-3.5" />
            <span>Teams &amp; Ops</span>
            {teams.length > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                  activeTab === 'teams'
                    ? 'bg-white/20 text-[var(--cf-accent-ink)]'
                    : 'bg-[var(--cf-surface)] text-[var(--cf-ink)]'
                }`}
              >
                {teams.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('planning')}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'planning'
                ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>{isStaff ? 'Budget, Vendors & Wrap-Up' : 'Feedback'}</span>
          </button>
        </div>

        {/* Corporate Migration Pending Notice */}
        {(activeTab === 'registrations' || activeTab === 'teams') && corporateMissingMigration && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-[var(--cf-ink)] space-y-1">
            <p className="font-semibold">Corporate Event Database Migration Needed</p>
            <p className="text-[var(--cf-muted)]">
              Run <code className="font-mono text-[var(--cf-ink)]">supabase/migrations/009_corporate_events.sql</code> in your Supabase SQL Editor to enable Event Teams, Tasks, Registrations, and QR Check-In.
            </p>
          </div>
        )}

        {(activeTab === 'schedule' || activeTab === 'guests' || activeTab === 'planning') &&
          proMissingMigration && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-[var(--cf-ink)] space-y-1">
              <p className="font-semibold">Event Suite Pro Migration Needed (010)</p>
              <p className="text-[var(--cf-muted)]">
                Run <code className="font-mono text-[var(--cf-ink)]">supabase/migrations/010_event_suite_pro.sql</code> in your Supabase SQL Editor to activate Run of Show, Broadcasts, VIP Guests &amp; Sponsors, Budget, Vendors, Permits, Incident Desk, and Post-Event Feedback.
              </p>
            </div>
          )}

        {activeTab === 'subevents' && festivalMissingMigration && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-[var(--cf-ink)] space-y-1">
            <p className="font-semibold">Festival Sub-Events &amp; Stalls Migration Needed (011)</p>
            <p className="text-[var(--cf-muted)]">
              Run <code className="font-mono text-[var(--cf-ink)]">supabase/migrations/011_event_subevents_and_stalls.sql</code> in your Supabase SQL Editor to enable Sub-Events (Hackathon, Robo War, Gaming) and Food Stalls / Fun Zones.
            </p>
          </div>
        )}

        {activeTab === 'subevents' && !festivalMissingMigration && (
          <EventSubEventsTab
            parentEvent={event}
            subEvents={subEvents}
            stalls={stalls}
            isHost={isHost}
            isStaff={isStaff}
            onSelectEvent={(id) => onSelectEvent?.(id)}
            onCreateSubEvent={handleCreateSubEvent}
            onAddStall={handleAddStall}
            onUpdateStallStatus={handleUpdateStallStatus}
            onDeleteStall={handleDeleteStall}
          />
        )}

        {/* Tab 2: Registration & Check-In */}
        {activeTab === 'registrations' && !corporateMissingMigration && (
          <EventRegistrationsTab
            event={event}
            registrations={registrations}
            myRegistration={myRegistration}
            isHost={isHost}
            canViewRoster={canViewRoster}
            canManageRegistrations={canManageRegistrations}
            canCheckIn={canCheckIn}
            onOpenRegisterModal={() => setRegisterModalOpen(true)}
            onOpenMyPassModal={() => setMyPassModalOpen(true)}
            onOpenScannerModal={() => setScannerModalOpen(true)}
            onCancelMyRegistration={handleCancelRegistration}
            onReviewRegistration={handleReviewRegistration}
            onUpdateTier={proMissingMigration ? undefined : handleUpdateTier}
            onToggleCheckIn={handleToggleCheckIn}
            onCheckInPassCode={handleCheckInPassCode}
            onToggleRequireApproval={handleToggleRequireApproval}
          />
        )}

        {/* Tab 3: Schedule & Broadcasts */}
        {activeTab === 'schedule' && !proMissingMigration && (
          <EventScheduleTab
            event={event}
            schedule={schedule}
            announcements={announcements}
            teams={teams}
            isHost={isHost}
            isStaff={isStaff}
            onAddScheduleItem={handleAddScheduleItem}
            onUpdateScheduleStatus={handleUpdateScheduleStatus}
            onDeleteScheduleItem={handleDeleteScheduleItem}
            onSendBroadcast={handleSendBroadcast}
          />
        )}

        {/* Tab 4: Guests & Sponsors */}
        {activeTab === 'guests' && !proMissingMigration && (
          <EventGuestsSponsorsTab
            guests={guests}
            sponsors={sponsors}
            currency={event.currency || 'USD'}
            isHost={isHost}
            isStaff={isStaff}
            onAddGuest={handleAddGuest}
            onDeleteGuest={handleDeleteGuest}
            onAddSponsor={handleAddSponsor}
            onDeleteSponsor={handleDeleteSponsor}
          />
        )}

        {/* Tab 5: Teams & Ops */}
        {activeTab === 'teams' && !corporateMissingMigration && (
          <EventTeamsTab
            event={event}
            currentUserId={currentUserId}
            contacts={contacts}
            teams={teams}
            tasks={tasks}
            incidents={incidents}
            isHost={isHost}
            isStaff={isStaff}
            onCreateTeam={handleCreateTeam}
            onDeleteTeam={handleDeleteTeam}
            onOpenTeamChat={proMissingMigration ? undefined : handleOpenTeamChat}
            onUpsertTeamMember={handleUpsertTeamMember}
            onRemoveTeamMember={handleRemoveTeamMember}
            onCreateTask={handleCreateTask}
            onUpdateTaskStatus={handleUpdateTaskStatus}
            onDeleteTask={handleDeleteTask}
            onReportIncident={proMissingMigration ? undefined : handleReportIncident}
            onUpdateIncidentStatus={proMissingMigration ? undefined : handleUpdateIncidentStatus}
          />
        )}

        {/* Tab 6: Budget, Vendors, Permits & Wrap-Up */}
        {activeTab === 'planning' && !proMissingMigration && (
          <EventPlanningTab
            event={event}
            currentUserId={currentUserId}
            teams={teams}
            tasks={tasks}
            registrations={registrations}
            sponsors={sponsors}
            budgetItems={budgetItems}
            vendors={vendors}
            documents={documents}
            incidents={incidents}
            feedback={feedback}
            isHost={isHost}
            isStaff={isStaff}
            onUpdateBudgetConfig={handleUpdateBudgetConfig}
            onUpsertBudgetItem={handleUpsertBudgetItem}
            onDeleteBudgetItem={handleDeleteBudgetItem}
            onAddVendor={handleAddVendor}
            onUpdateVendorStatus={handleUpdateVendorStatus}
            onDeleteVendor={handleDeleteVendor}
            onAddDocument={handleAddDocument}
            onUpdateDocumentStatus={handleUpdateDocumentStatus}
            onDeleteDocument={handleDeleteDocument}
            onSubmitFeedback={handleSubmitFeedback}
          />
        )}

        {/* Tab 1: Overview (About + Discussion | Hosts + Attendees) */}
        {activeTab === 'overview' && (
        <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
          <div className="space-y-5 min-w-0">
            <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-1.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                About this event
              </h2>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--cf-ink)]">
                {event.description || 'No description provided yet.'}
              </p>
            </section>

            {/* Event Discussion */}
            <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                  Event Discussion ({comments.length})
                </h2>
              </div>

              {loadingComments ? (
                <p className="text-xs text-[var(--cf-muted)]">Loading discussion...</p>
              ) : comments.length === 0 ? (
                <p className="text-xs text-[var(--cf-muted)]">
                  No comments yet. Ask a question or start the conversation!
                </p>
              ) : (
                <div className="space-y-2.5">
                  {comments.map((c) => {
                    const canDelete = c.user_id === currentUserId || isHost;
                    return (
                      <div
                        key={c.id}
                        className="flex items-start gap-2.5 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3"
                      >
                        <Avatar
                          name={c.author?.full_name || 'User'}
                          src={c.author?.avatar_url}
                          size="xs"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                              {c.author?.full_name || 'Member'}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="inline-flex items-center gap-1 text-[10px] text-[var(--cf-muted)]">
                                <Clock className="h-2.5 w-2.5" />
                                {formatConversationDate(c.created_at)}
                              </span>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteComment(c.id)}
                                  aria-label="Delete comment"
                                  className="rounded p-0.5 text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--cf-ink)]/90">
                            {c.content}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <form onSubmit={(e) => void handlePostComment(e)} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  maxLength={2000}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Write a comment or question..."
                  className="flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={postingComment || !commentText.trim()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Post</span>
                </button>
              </form>
            </section>
          </div>

          {/* Right Sidebar: Hosts & Attendees */}
          <div className="space-y-4">
            <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-2.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                Hosts ({event.hosts.length})
              </h3>
              <div className="space-y-2">
                {event.hosts.map((h) => (
                  <div key={h.user_id} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar
                        name={h.profile?.full_name || 'Host'}
                        src={h.profile?.avatar_url}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                          {h.profile?.full_name || 'Host'}
                        </p>
                        <p className="text-[10.5px] capitalize text-[var(--cf-accent)]">
                          {h.role === 'host' ? 'Host' : 'Co-host'}
                        </p>
                      </div>
                    </div>
                    {isPrimaryHost && h.role === 'co_host' && (
                      <button
                        type="button"
                        onClick={() => void handleToggleCoHost(h.user_id, true)}
                        title="Remove co-host"
                        className="rounded p-1 text-[var(--cf-muted)] hover:text-[var(--cf-danger)]"
                      >
                        <ShieldOff className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-2.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
                Going ({goingRsvps.length})
              </h3>
              {goingRsvps.length === 0 ? (
                <p className="text-xs text-[var(--cf-muted)]">No attendees yet.</p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {goingRsvps.map((r) => {
                    const alreadyHost = hostUserIds.has(r.user_id);
                    return (
                      <div key={r.user_id} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar
                            name={r.profile?.full_name || 'Attendee'}
                            src={r.profile?.avatar_url}
                            size="xs"
                          />
                          <span className="truncate text-xs font-medium text-[var(--cf-ink)]">
                            {r.profile?.full_name || 'Member'}
                          </span>
                        </div>
                        {isPrimaryHost && !alreadyHost && (
                          <button
                            type="button"
                            onClick={() => void handleToggleCoHost(r.user_id, false)}
                            title="Make co-host"
                            className="rounded p-1 text-[var(--cf-muted)] hover:text-[var(--cf-accent)]"
                          >
                            <Shield className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
        )}
      </div>

      <EventRegistrationModal
        open={registerModalOpen}
        event={event}
        existingRegistration={myRegistration}
        onClose={() => setRegisterModalOpen(false)}
        onSubmit={handleSubmitRegistration}
      />

      <EventPassQrModal
        open={myPassModalOpen}
        event={event}
        registration={myRegistration}
        onClose={() => setMyPassModalOpen(false)}
      />

      <EventPassScannerModal
        open={scannerModalOpen}
        eventId={event.id}
        eventTitle={event.title}
        onClose={() => setScannerModalOpen(false)}
        onCheckInPassCode={handleCheckInPassCode}
      />

      <ConfirmDialog
        open={confirmCancel}
        title="Cancel this event?"
        description={`Cancel "${event.title}"? All attendees marked Going, Interested, or Waitlisted will be notified.`}
        confirmLabel="Cancel Event"
        destructive
        loading={cancelling}
        onConfirm={() => void handleConfirmCancel()}
        onCancel={() => setConfirmCancel(false)}
      />
    </div>
  );
};
