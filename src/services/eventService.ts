import { getSupabaseClient } from '../lib/supabase';
import type {
  BuzzEvent,
  EventComment,
  EventMode,
  EventRecurrence,
  EventRsvpStatus,
  EventVisibility,
} from '../types/chat';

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
    return data as string;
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
};
