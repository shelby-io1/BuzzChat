import { getSupabaseClient } from '../lib/supabase';
import type {
  BuzzEvent,
  EventCheckInResult,
  EventComment,
  EventMode,
  EventRecurrence,
  EventRegistration,
  EventRegistrationField,
  EventRegistrationStatus,
  EventRsvpStatus,
  EventTask,
  EventTaskPriority,
  EventTaskStatus,
  EventTeam,
  EventTeamCategory,
  EventTeamRole,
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
};
