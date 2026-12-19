import { getSupabaseClient } from '../lib/supabase';
import type {
  BuzzRoom,
  EventRecurrence,
  RoomMessage,
  RoomRole,
  RoomType,
  RoomVisibility,
} from '../types/chat';

export interface LiveKitTokenResponse {
  token: string;
  url: string;
  roomName: string;
  role: RoomRole;
}

export const roomService = {
  async listRooms(): Promise<{ rooms: BuzzRoom[]; missingTable: boolean }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('rooms')
      .select(
        `
        *,
        host:profiles!rooms_host_id_fkey(id, full_name, username, avatar_url),
        community:communities(id, name),
        participants:room_participants(
          room_id,
          user_id,
          role,
          is_muted,
          hand_raised,
          hand_raised_at,
          is_kicked,
          joined_at,
          left_at,
          profile:profiles!room_participants_user_id_fkey(id, full_name, username, avatar_url)
        )
      `
      )
      .neq('status', 'ended')
      .order('created_at', { ascending: false })
      .limit(80);

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { rooms: [], missingTable: true };
      }
      throw error;
    }

    const normalized = (data ?? []).map((row) => ({
      ...row,
      participants: Array.isArray(row.participants) ? row.participants : [],
    })) as BuzzRoom[];

    return { rooms: normalized, missingTable: false };
  },

  async createRoom(params: {
    title: string;
    topic?: string;
    roomType: RoomType;
    visibility: RoomVisibility;
    scheduledFor?: string | null;
    recurrence?: EventRecurrence;
    maxParticipants?: number;
    communityId?: string | null;
    eventId?: string | null;
    inviteUserIds?: string[];
  }): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('create_buzz_room', {
      p_title: params.title.trim(),
      p_topic: params.topic?.trim() || '',
      p_room_type: params.roomType,
      p_visibility: params.visibility,
      p_scheduled_for: params.scheduledFor ?? null,
      p_recurrence: params.recurrence ?? 'none',
      p_max_participants: params.maxParticipants ?? 50,
      p_community_id: params.communityId ?? null,
      p_event_id: params.eventId ?? null,
      p_invite_user_ids: params.inviteUserIds ?? [],
    });
    if (error) throw error;
    return data as string;
  },

  async joinRoom(roomId: string): Promise<RoomRole> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('join_buzz_room', {
      p_room_id: roomId,
    });
    if (error) throw error;
    return data as RoomRole;
  },

  async leaveRoom(roomId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('leave_buzz_room', {
      p_room_id: roomId,
    });
    if (error) throw error;
  },

  async toggleHandRaise(roomId: string, raised: boolean): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('toggle_room_hand_raise', {
      p_room_id: roomId,
      p_raised: raised,
    });
    if (error) throw error;
  },

  async moderateParticipant(
    roomId: string,
    targetUserId: string,
    action:
      | 'approve_speaker'
      | 'move_to_listener'
      | 'make_moderator'
      | 'remove_moderator'
      | 'force_mute'
      | 'dismiss_hand'
      | 'kick'
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('manage_room_participant', {
      p_room_id: roomId,
      p_target_user_id: targetUserId,
      p_action: action,
    });
    if (error) throw error;
  },

  async endRoom(roomId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('end_buzz_room', {
      p_room_id: roomId,
    });
    if (error) throw error;
  },

  async listRoomMessages(roomId: string): Promise<RoomMessage[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('room_messages')
      .select(
        '*, sender:profiles!room_messages_sender_id_fkey(id, full_name, username, avatar_url)'
      )
      .eq('room_id', roomId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(150);

    if (error) throw error;
    return (data ?? []) as RoomMessage[];
  },

  async postRoomMessage(roomId: string, content: string): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('post_room_message', {
      p_room_id: roomId,
      p_content: content.trim(),
    });
    if (error) throw error;
    return data as string;
  },

  async fetchLiveKitToken(roomId: string): Promise<LiveKitTokenResponse> {
    const supabase = getSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      throw new Error('Sign in required to join LiveKit audio/video.');
    }

    const res = await fetch('/api/rooms/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ roomId }),
    });

    const payload = (await res.json().catch(() => ({}))) as Partial<LiveKitTokenResponse> & {
      error?: string;
      code?: string;
    };

    if (!res.ok || !payload.token || !payload.url) {
      const err = new Error(
        payload.error || 'LiveKit room token endpoint is unavailable.'
      ) as Error & { code?: string };
      err.code = payload.code;
      throw err;
    }

    return {
      token: payload.token,
      url: payload.url,
      roomName: payload.roomName || '',
      role: payload.role || 'listener',
    };
  },
};
