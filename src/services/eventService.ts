import { getSupabaseClient } from '../lib/supabase';
import type {
  BuzzEvent,
  EventAnnouncement,
  EventBroadcastAudience,
  EventBudgetCategory,
  EventBudgetItem,
  EventBudgetStatus,
  EventCategory,
  EventCheckInResult,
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
  EventRecurrence,
  EventRegistration,
  EventRegistrationField,
  EventRegistrationStatus,
  EventRsvpStatus,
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
  EventVisibility,
} from '../types/chat';

export const DEFAULT_REGISTRATION_FIELDS: EventRegistrationField[] = [
  { key: 'id_number', label: 'Student / Employee ID', required: true },
  { key: 'department', label: 'Department / Organization', required: true },
  { key: 'phone', label: 'Phone Number', required: false },
];

export const eventService = {
  async listEvents(): Promise<{ events: BuzzEvent[]; missingTable: boolean }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('events')
      .select(
        `
        *,
        community:communities(id, name),
        hosts:event_hosts(
          event_id,
          user_id,
          role,
          added_at,
          profile:profiles!event_hosts_user_id_fkey(id, full_name, username, avatar_url)
        ),
        rsvps:event_rsvps(
          event_id,
          user_id,
          status,
          remind_enabled,
          responded_at,
          profile:profiles!event_rsvps_user_id_fkey(id, full_name, username, avatar_url)
        )
      `
      )
      .order('starts_at', { ascending: true })
      .limit(100);

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { events: [], missingTable: true };
      }
      throw error;
    }

    const normalized = (data ?? []).map((row) => ({
      ...row,
      hosts: Array.isArray(row.hosts) ? row.hosts : [],
      rsvps: Array.isArray(row.rsvps) ? row.rsvps : [],
    })) as BuzzEvent[];

    return { events: normalized, missingTable: false };
  },

  async createEvent(params: {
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
    coverUrl?: string | null;
    coverColor?: string;
    roomEnabled: boolean;
    inviteUserIds?: string[];
    registrationEnabled?: boolean;
    requireApproval?: boolean;
    registrationFields?: EventRegistrationField[];
    presetTeams?: Array<{
      name: string;
      category: EventTeamCategory;
      description: string;
      color: string;
      canViewRegistrations: boolean;
      canManageRegistrations: boolean;
      canCheckin: boolean;
    }>;
  }): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('create_buzz_event', {
      p_title: params.title.trim(),
      p_description: params.description.trim(),
      p_visibility: params.visibility,
      p_event_mode: params.eventMode,
      p_location: params.location.trim(),
      p_starts_at: params.startsAt,
      p_ends_at: params.endsAt,
      p_recurrence: params.recurrence,
      p_capacity: params.capacity,
      p_community_id: params.communityId,
      p_cover_url: params.coverUrl ?? null,
      p_cover_color: params.coverColor ?? '#3D4B59',
      p_room_enabled: params.roomEnabled,
      p_invite_user_ids: params.inviteUserIds ?? [],
    });
    if (error) throw error;
    const eventId = data as string;

    // Best-effort corporate setup (gracefully skips if migration 009 not applied yet)
    if (
      params.registrationEnabled !== undefined ||
      params.requireApproval !== undefined ||
      params.registrationFields !== undefined
    ) {
      try {
        await this.updateRegistrationSettings(eventId, {
          registrationEnabled: params.registrationEnabled ?? true,
          requireApproval: params.requireApproval ?? false,
          registrationFields: params.registrationFields ?? DEFAULT_REGISTRATION_FIELDS,
        });
      } catch (err) {
        console.warn('Could not apply registration settings (migration 009 may be pending):', err);
      }
    }

    if (params.presetTeams && params.presetTeams.length > 0) {
      for (const t of params.presetTeams) {
        try {
          await this.createTeam(eventId, t);
        } catch (err) {
          console.warn('Could not create preset team:', t.name, err);
        }
      }
    }

    return eventId;
  },

  async rsvpEvent(
    eventId: string,
    status: 'going' | 'interested' | 'not_going',
    remindEnabled = true
  ): Promise<EventRsvpStatus> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('rsvp_buzz_event', {
      p_event_id: eventId,
      p_status: status,
      p_remind_enabled: remindEnabled,
    });
    if (error) throw error;
    return data as EventRsvpStatus;
  },

  async inviteUsers(eventId: string, userIds: string[]): Promise<number> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('invite_to_buzz_event', {
      p_event_id: eventId,
      p_user_ids: userIds,
    });
    if (error) throw error;
    return (data as number) ?? 0;
  },

  async manageCoHost(
    eventId: string,
    targetUserId: string,
    makeCoHost: boolean
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('manage_event_host', {
      p_event_id: eventId,
      p_target_user_id: targetUserId,
      p_make_cohost: makeCoHost,
    });
    if (error) throw error;
  },

  async cancelEvent(eventId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('cancel_buzz_event', {
      p_event_id: eventId,
    });
    if (error) throw error;
  },

  async listComments(eventId: string): Promise<EventComment[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('event_comments')
      .select(
        '*, author:profiles!event_comments_user_id_fkey(id, full_name, username, avatar_url)'
      )
      .eq('event_id', eventId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(150);

    if (error) throw error;
    return (data ?? []) as EventComment[];
  },

  async postComment(eventId: string, content: string): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('post_event_comment', {
      p_event_id: eventId,
      p_content: content.trim(),
    });
    if (error) throw error;
    return data as string;
  },

  async deleteComment(commentId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_event_comment', {
      p_comment_id: commentId,
    });
    if (error) throw error;
  },

  // ---------------------------------------------------------------------------
  // Corporate Event Management: Registration Settings, Teams, Tasks & Check-In
  // ---------------------------------------------------------------------------

  async updateRegistrationSettings(
    eventId: string,
    settings: {
      registrationEnabled?: boolean;
      requireApproval?: boolean;
      registrationFields?: EventRegistrationField[];
    }
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('update_event_registration_settings', {
      p_event_id: eventId,
      p_registration_enabled: settings.registrationEnabled ?? true,
      p_require_approval: settings.requireApproval ?? false,
      p_registration_fields: settings.registrationFields ?? null,
    });
    if (error) throw error;
  },

  async listTeams(eventId: string): Promise<{ teams: EventTeam[]; missingTable: boolean }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('event_teams')
      .select(
        `
        *,
        members:event_team_members(
          team_id,
          event_id,
          user_id,
          role,
          added_by,
          added_at,
          profile:profiles!event_team_members_user_id_fkey(id, full_name, username, avatar_url)
        )
      `
      )
      .eq('event_id', eventId)
      .order('created_at', { ascending: true });

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { teams: [], missingTable: true };
      }
      throw error;
    }

    const teams = (data ?? []).map((row) => ({
      ...row,
      members: Array.isArray(row.members) ? row.members : [],
    })) as EventTeam[];

    return { teams, missingTable: false };
  },

  async createTeam(
    eventId: string,
    params: {
      name: string;
      category: EventTeamCategory;
      description?: string;
      color?: string;
      canViewRegistrations?: boolean;
      canManageRegistrations?: boolean;
      canCheckin?: boolean;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('create_event_team', {
      p_event_id: eventId,
      p_name: params.name.trim(),
      p_category: params.category,
      p_description: (params.description ?? '').trim(),
      p_color: params.color ?? '#3D4B59',
      p_can_view_registrations: params.canViewRegistrations ?? false,
      p_can_manage_registrations: params.canManageRegistrations ?? false,
      p_can_checkin: params.canCheckin ?? false,
    });
    if (error) throw error;
    return data as string;
  },

  async deleteTeam(teamId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_event_team', {
      p_team_id: teamId,
    });
    if (error) throw error;
  },

  async upsertTeamMember(
    teamId: string,
    userId: string,
    role: EventTeamRole = 'member'
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('upsert_event_team_member', {
      p_team_id: teamId,
      p_user_id: userId,
      p_role: role,
    });
    if (error) throw error;
  },

  async removeTeamMember(teamId: string, userId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('remove_event_team_member', {
      p_team_id: teamId,
      p_user_id: userId,
    });
    if (error) throw error;
  },

  async listTasks(eventId: string): Promise<EventTask[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('event_tasks')
      .select(
        '*, assignee:profiles!event_tasks_assignee_id_fkey(id, full_name, username, avatar_url)'
      )
      .eq('event_id', eventId)
      .order('created_at', { ascending: true });

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') return [];
      throw error;
    }
    return (data ?? []) as EventTask[];
  },

  async createTask(
    teamId: string,
    params: {
      title: string;
      notes?: string;
      assigneeId?: string | null;
      priority?: EventTaskPriority;
      dueAt?: string | null;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('create_event_task', {
      p_team_id: teamId,
      p_title: params.title.trim(),
      p_notes: (params.notes ?? '').trim(),
      p_assignee_id: params.assigneeId ?? null,
      p_priority: params.priority ?? 'medium',
      p_due_at: params.dueAt ?? null,
    });
    if (error) throw error;
    return data as string;
  },

  async updateTaskStatus(taskId: string, status: EventTaskStatus): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('update_event_task_status', {
      p_task_id: taskId,
      p_status: status,
    });
    if (error) throw error;
  },

  async deleteTask(taskId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_event_task', {
      p_task_id: taskId,
    });
    if (error) throw error;
  },

  async listRegistrations(
    eventId: string
  ): Promise<{ registrations: EventRegistration[]; missingTable: boolean }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('event_registrations')
      .select(
        `
        *,
        profile:profiles!event_registrations_user_id_fkey(id, full_name, username, avatar_url),
        checked_in_by_profile:profiles!event_registrations_checked_in_by_fkey(id, full_name, username)
      `
      )
      .eq('event_id', eventId)
      .order('registered_at', { ascending: true });

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { registrations: [], missingTable: true };
      }
      throw error;
    }
    return {
      registrations: (data ?? []) as EventRegistration[],
      missingTable: false,
    };
  },

  async registerForEvent(
    eventId: string,
    formData: Record<string, string>
  ): Promise<{ id: string; status: EventRegistrationStatus; pass_code: string }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('register_for_buzz_event', {
      p_event_id: eventId,
      p_form_data: formData,
    });
    if (error) throw error;
    return data as { id: string; status: EventRegistrationStatus; pass_code: string };
  },

  async cancelRegistration(eventId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('cancel_event_registration', {
      p_event_id: eventId,
    });
    if (error) throw error;
  },

  async reviewRegistration(
    registrationId: string,
    decision: 'approved' | 'rejected'
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('review_event_registration', {
      p_registration_id: registrationId,
      p_decision: decision,
    });
    if (error) throw error;
  },

  async setAttendeeCheckIn(registrationId: string, checkedIn: boolean): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('checkin_event_attendee', {
      p_registration_id: registrationId,
      p_checked_in: checkedIn,
    });
    if (error) throw error;
  },

  async checkInByPassCode(eventId: string, passCode: string): Promise<EventCheckInResult> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('checkin_event_by_pass_code', {
      p_event_id: eventId,
      p_pass_code: passCode.trim(),
    });
    if (error) throw error;
    return data as EventCheckInResult;
  },

  // ---------------------------------------------------------------------------
  // Event Suite Pro (Migration 010): Tiers, Team Chat, Guests, Sponsors,
  // Run of Show, Broadcasts, Budget, Vendors, Documents, Incidents & Feedback
  // ---------------------------------------------------------------------------

  async updateRegistrationTier(registrationId: string, tier: EventPassTier): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('update_event_registration_tier', {
      p_registration_id: registrationId,
      p_tier: tier,
    });
    if (error) throw error;
  },

  async linkTeamChat(teamId: string, conversationId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('link_event_team_chat', {
      p_team_id: teamId,
      p_conversation_id: conversationId,
    });
    if (error) throw error;
  },

  async listProSuite(eventId: string): Promise<{
    missingMigration: boolean;
    guests: EventGuest[];
    sponsors: EventSponsor[];
    schedule: EventScheduleItem[];
    announcements: EventAnnouncement[];
    budgetItems: EventBudgetItem[];
    vendors: EventVendor[];
    documents: EventDocument[];
    incidents: EventIncident[];
    feedback: EventFeedback[];
  }> {
    const supabase = getSupabaseClient();
    const [
      guestsRes,
      sponsorsRes,
      scheduleRes,
      annRes,
      budgetRes,
      vendorsRes,
      docsRes,
      incRes,
      fbRes,
    ] = await Promise.all([
      supabase.from('event_guests').select('*').eq('event_id', eventId).order('created_at', { ascending: true }),
      supabase.from('event_sponsors').select('*').eq('event_id', eventId).order('created_at', { ascending: true }),
      supabase.from('event_schedule_items').select('*').eq('event_id', eventId).order('starts_at', { ascending: true }),
      supabase
        .from('event_announcements')
        .select('*, sender:profiles!event_announcements_sender_id_fkey(id, full_name, username, avatar_url)')
        .eq('event_id', eventId)
        .order('created_at', { ascending: false }),
      supabase.from('event_budget_items').select('*').eq('event_id', eventId).order('created_at', { ascending: true }),
      supabase.from('event_vendors').select('*').eq('event_id', eventId).order('created_at', { ascending: true }),
      supabase.from('event_documents').select('*').eq('event_id', eventId).order('created_at', { ascending: false }),
      supabase
        .from('event_incidents')
        .select('*, reporter:profiles!event_incidents_reported_by_fkey(id, full_name, username)')
        .eq('event_id', eventId)
        .order('created_at', { ascending: false }),
      supabase
        .from('event_feedback')
        .select('*, author:profiles!event_feedback_user_id_fkey(id, full_name, username, avatar_url)')
        .eq('event_id', eventId)
        .order('created_at', { ascending: false }),
    ]);

    const firstCode = (guestsRes.error as { code?: string } | null)?.code;
    if (firstCode === '42P01' || firstCode === 'PGRST205') {
      return {
        missingMigration: true,
        guests: [],
        sponsors: [],
        schedule: [],
        announcements: [],
        budgetItems: [],
        vendors: [],
        documents: [],
        incidents: [],
        feedback: [],
      };
    }

    return {
      missingMigration: false,
      guests: (guestsRes.data ?? []) as EventGuest[],
      sponsors: (sponsorsRes.data ?? []) as EventSponsor[],
      schedule: (scheduleRes.data ?? []) as EventScheduleItem[],
      announcements: (annRes.data ?? []) as EventAnnouncement[],
      budgetItems: (budgetRes.data ?? []) as EventBudgetItem[],
      vendors: (vendorsRes.data ?? []) as EventVendor[],
      documents: (docsRes.data ?? []) as EventDocument[],
      incidents: (incRes.data ?? []) as EventIncident[],
      feedback: (fbRes.data ?? []) as EventFeedback[],
    };
  },

  async addGuest(
    eventId: string,
    params: {
      name: string;
      roleTitle?: string;
      organization?: string;
      category: EventGuestCategory;
      bio?: string;
      contactInfo?: string;
      confirmed?: boolean;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('add_event_guest', {
      p_event_id: eventId,
      p_name: params.name.trim(),
      p_role_title: (params.roleTitle ?? '').trim(),
      p_organization: (params.organization ?? '').trim(),
      p_category: params.category,
      p_bio: (params.bio ?? '').trim(),
      p_contact_info: (params.contactInfo ?? '').trim(),
      p_confirmed: params.confirmed ?? true,
    });
    if (error) throw error;
    return data as string;
  },

  async deleteGuest(guestId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_event_guest', { p_guest_id: guestId });
    if (error) throw error;
  },

  async addSponsor(
    eventId: string,
    params: {
      name: string;
      tier: EventSponsorTier;
      contributionAmount?: number;
      contributionNotes?: string;
      websiteUrl?: string;
      contactName?: string;
      contactInfo?: string;
      status?: EventSponsorStatus;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('add_event_sponsor', {
      p_event_id: eventId,
      p_name: params.name.trim(),
      p_tier: params.tier,
      p_contribution_amount: params.contributionAmount ?? 0,
      p_contribution_notes: (params.contributionNotes ?? '').trim(),
      p_website_url: (params.websiteUrl ?? '').trim(),
      p_contact_name: (params.contactName ?? '').trim(),
      p_contact_info: (params.contactInfo ?? '').trim(),
      p_status: params.status ?? 'confirmed',
    });
    if (error) throw error;
    return data as string;
  },

  async deleteSponsor(sponsorId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_event_sponsor', { p_sponsor_id: sponsorId });
    if (error) throw error;
  },

  async addScheduleItem(
    eventId: string,
    params: {
      title: string;
      startsAt: string;
      endsAt?: string | null;
      location?: string;
      ownerLabel?: string;
      teamId?: string | null;
      notes?: string;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('add_event_schedule_item', {
      p_event_id: eventId,
      p_title: params.title.trim(),
      p_starts_at: params.startsAt,
      p_ends_at: params.endsAt ?? null,
      p_location: (params.location ?? '').trim(),
      p_owner_label: (params.ownerLabel ?? '').trim(),
      p_team_id: params.teamId ?? null,
      p_notes: (params.notes ?? '').trim(),
    });
    if (error) throw error;
    return data as string;
  },

  async updateScheduleStatus(itemId: string, status: EventScheduleStatus): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('update_event_schedule_status', {
      p_item_id: itemId,
      p_status: status,
    });
    if (error) throw error;
  },

  async deleteScheduleItem(itemId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_event_schedule_item', { p_item_id: itemId });
    if (error) throw error;
  },

  async sendBroadcast(
    eventId: string,
    params: { title: string; body: string; audience: EventBroadcastAudience }
  ): Promise<number> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('send_event_broadcast', {
      p_event_id: eventId,
      p_title: params.title.trim(),
      p_body: params.body.trim(),
      p_audience: params.audience,
    });
    if (error) throw error;
    return (data as number) ?? 0;
  },

  async updateBudgetConfig(
    eventId: string,
    params: { totalBudget: number; contingencyPercent: number; currency: string }
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('update_event_budget_config', {
      p_event_id: eventId,
      p_total_budget: params.totalBudget,
      p_contingency_percent: params.contingencyPercent,
      p_currency: params.currency,
    });
    if (error) throw error;
  },

  async upsertBudgetItem(
    eventId: string,
    params: {
      itemId?: string | null;
      category: EventBudgetCategory;
      title: string;
      estimatedAmount: number;
      actualAmount: number;
      status: EventBudgetStatus;
      teamId?: string | null;
      notes?: string;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('upsert_event_budget_item', {
      p_event_id: eventId,
      p_item_id: params.itemId ?? null,
      p_category: params.category,
      p_title: params.title.trim(),
      p_estimated_amount: params.estimatedAmount,
      p_actual_amount: params.actualAmount,
      p_status: params.status,
      p_team_id: params.teamId ?? null,
      p_notes: (params.notes ?? '').trim(),
    });
    if (error) throw error;
    return data as string;
  },

  async deleteBudgetItem(itemId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_event_budget_item', { p_item_id: itemId });
    if (error) throw error;
  },

  async addVendor(
    eventId: string,
    params: {
      name: string;
      category: string;
      contactName?: string;
      contactInfo?: string;
      quotedCost?: number;
      status?: EventVendorStatus;
      teamId?: string | null;
      notes?: string;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('add_event_vendor', {
      p_event_id: eventId,
      p_name: params.name.trim(),
      p_category: params.category.trim(),
      p_contact_name: (params.contactName ?? '').trim(),
      p_contact_info: (params.contactInfo ?? '').trim(),
      p_quoted_cost: params.quotedCost ?? 0,
      p_status: params.status ?? 'shortlisted',
      p_team_id: params.teamId ?? null,
      p_notes: (params.notes ?? '').trim(),
    });
    if (error) throw error;
    return data as string;
  },

  async updateVendorStatus(vendorId: string, status: EventVendorStatus): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('update_event_vendor_status', {
      p_vendor_id: vendorId,
      p_status: status,
    });
    if (error) throw error;
  },

  async deleteVendor(vendorId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_event_vendor', { p_vendor_id: vendorId });
    if (error) throw error;
  },

  async addDocument(
    eventId: string,
    params: {
      title: string;
      category: EventDocumentCategory;
      url?: string;
      status?: EventDocumentStatus;
      notes?: string;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('add_event_document', {
      p_event_id: eventId,
      p_title: params.title.trim(),
      p_category: params.category,
      p_url: (params.url ?? '').trim(),
      p_status: params.status ?? 'pending',
      p_notes: (params.notes ?? '').trim(),
    });
    if (error) throw error;
    return data as string;
  },

  async updateDocumentStatus(docId: string, status: EventDocumentStatus): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('update_event_document_status', {
      p_doc_id: docId,
      p_status: status,
    });
    if (error) throw error;
  },

  async deleteDocument(docId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_event_document', { p_doc_id: docId });
    if (error) throw error;
  },

  async reportIncident(
    eventId: string,
    params: {
      title: string;
      location?: string;
      details?: string;
      severity: EventIncidentSeverity;
      assignedTeamId?: string | null;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('report_event_incident', {
      p_event_id: eventId,
      p_title: params.title.trim(),
      p_location: (params.location ?? '').trim(),
      p_details: (params.details ?? '').trim(),
      p_severity: params.severity,
      p_assigned_team_id: params.assignedTeamId ?? null,
    });
    if (error) throw error;
    return data as string;
  },

  async updateIncidentStatus(incidentId: string, status: EventIncidentStatus): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('update_event_incident_status', {
      p_incident_id: incidentId,
      p_status: status,
    });
    if (error) throw error;
  },

  async submitFeedback(eventId: string, rating: number, comment: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('submit_event_feedback', {
      p_event_id: eventId,
      p_rating: rating,
      p_comment: comment.trim(),
    });
    if (error) throw error;
  },

  // ---------------------------------------------------------------------------
  // Festival Sub-Events & Stalls (Migration 011)
  // ---------------------------------------------------------------------------

  async createSubEvent(
    parentEventId: string,
    params: {
      title: string;
      description?: string;
      eventCategory: EventCategory;
      eventMode: EventMode;
      location?: string;
      startsAt?: string | null;
      endsAt?: string | null;
      capacity?: number | null;
      entryFee?: number;
      prizePool?: string;
      teamRegistrationEnabled?: boolean;
      requireApproval?: boolean;
      coverColor?: string | null;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('create_buzz_sub_event', {
      p_parent_event_id: parentEventId,
      p_title: params.title.trim(),
      p_description: (params.description ?? '').trim(),
      p_event_category: params.eventCategory,
      p_event_mode: params.eventMode,
      p_location: (params.location ?? '').trim(),
      p_starts_at: params.startsAt ?? null,
      p_ends_at: params.endsAt ?? null,
      p_capacity: params.capacity ?? null,
      p_entry_fee: params.entryFee ?? 0,
      p_prize_pool: (params.prizePool ?? '').trim(),
      p_team_registration_enabled: params.teamRegistrationEnabled ?? false,
      p_require_approval: params.requireApproval ?? false,
      p_cover_color: params.coverColor ?? null,
    });
    if (error) throw error;
    return data as string;
  },

  async listStalls(
    eventId: string
  ): Promise<{ stalls: EventStall[]; missingTable: boolean }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('event_stalls')
      .select('*')
      .eq('event_id', eventId)
      .order('created_at', { ascending: true });

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { stalls: [], missingTable: true };
      }
      throw error;
    }
    return { stalls: (data ?? []) as EventStall[], missingTable: false };
  },

  async addStall(
    eventId: string,
    params: {
      name: string;
      category: EventStallCategory;
      boothNumber?: string;
      ownerName?: string;
      ownerContact?: string;
      feeAmount?: number;
      status?: EventStallStatus;
      notes?: string;
    }
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('add_event_stall', {
      p_event_id: eventId,
      p_name: params.name.trim(),
      p_category: params.category,
      p_booth_number: (params.boothNumber ?? '').trim(),
      p_owner_name: (params.ownerName ?? '').trim(),
      p_owner_contact: (params.ownerContact ?? '').trim(),
      p_fee_amount: params.feeAmount ?? 0,
      p_status: params.status ?? 'approved',
      p_notes: (params.notes ?? '').trim(),
    });
    if (error) throw error;
    return data as string;
  },

  async updateStallStatus(stallId: string, status: EventStallStatus): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('update_event_stall_status', {
      p_stall_id: stallId,
      p_status: status,
    });
    if (error) throw error;
  },

  async deleteStall(stallId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('delete_event_stall', {
      p_stall_id: stallId,
    });
    if (error) throw error;
  },
};
