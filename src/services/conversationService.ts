import { getSupabaseClient } from '../lib/supabase';
import type {
  Conversation,
  ConversationMember,
  GroupKind,
  MemberRole,
  RequestStatus,
} from '../types/chat';

interface RawConversationRow {
  id: string;
  type: 'direct' | 'group';
  group_kind?: GroupKind | null;
  lock_anonymous_aliases?: boolean | null;
  community_id?: string | null;
  title: string | null;
  description: string;
  avatar_url: string | null;
  created_by: string;
  request_status?: RequestStatus | null;
  requested_by?: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  created_at: string;
  updated_at: string;
  conversation_members: Array<
    ConversationMember & {
      profile: ConversationMember['profile'];
    }
  >;
}

export const conversationService = {
  async listConversations(currentUserId: string): Promise<Conversation[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('conversations')
      .select(
        `
        *,
        conversation_members (
          *,
          profile:profiles (*)
        )
      `
      )
      .order('last_message_at', { ascending: false });

    if (error) throw error;
    const rows = (data ?? []) as RawConversationRow[];

    // Exclude conversations deleted by the current user (direct "delete for me")
    const visibleRows = rows.filter((row) => {
      const myMem = row.conversation_members.find((m) => m.user_id === currentUserId);
      return !myMem?.deleted_at;
    });

    // Fetch unread counts efficiently in parallel per conversation membership
    const conversations = await Promise.all(
      visibleRows.map(async (row) => {
        const myMembership = row.conversation_members.find((m) => m.user_id === currentUserId);
        let unreadCount = 0;

        if (myMembership) {
          const cutoffIso =
            myMembership.cleared_at &&
            new Date(myMembership.cleared_at).getTime() >
              new Date(myMembership.last_read_at).getTime()
              ? myMembership.cleared_at
              : myMembership.last_read_at;

          const { count } = await supabase
            .from('messages')
            .select('id', { count: 'exact', head: true })
            .eq('conversation_id', row.id)
            .neq('sender_id', currentUserId)
            .is('deleted_at', null)
            .gt('created_at', cutoffIso);
          unreadCount = count ?? 0;
        }

        const isClearedLatest =
          Boolean(myMembership?.cleared_at) &&
          new Date(row.last_message_at).getTime() <=
            new Date(myMembership!.cleared_at!).getTime();

        return {
          id: row.id,
          type: row.type,
          group_kind: row.group_kind ?? 'standard',
          lock_anonymous_aliases: Boolean(row.lock_anonymous_aliases),
          community_id: row.community_id ?? null,
          title: row.title,
          description: row.description,
          avatar_url: row.avatar_url,
          created_by: row.created_by,
          request_status: row.request_status ?? 'accepted',
          requested_by: row.requested_by ?? null,
          last_message_at: row.last_message_at,
          last_message_preview: isClearedLatest ? null : row.last_message_preview,
          created_at: row.created_at,
          updated_at: row.updated_at,
          members: row.conversation_members,
          unread_count: unreadCount,
        } satisfies Conversation;
      })
    );

    return conversations;
  },

  async createOrGetDirectConversation(targetUserId: string): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('create_direct_conversation', {
      target_user_id: targetUserId,
    });
    if (error) throw error;
    return data as string;
  },

  async createGroupConversation(params: {
    title: string;
    description: string;
    memberIds: string[];
    groupKind?: GroupKind;
    lockAnonymousAliases?: boolean;
    communityId?: string | null;
    creatorAlias?: string | null;
    creatorAvatar?: string | null;
  }): Promise<string> {
    const supabase = getSupabaseClient();
    const kind = params.groupKind ?? 'standard';
    const { data, error } = await supabase.rpc('create_space_conversation', {
      p_title: params.title.trim(),
      p_description: params.description.trim(),
      p_member_ids: params.memberIds,
      p_group_kind: kind,
      p_lock_anonymous_aliases: Boolean(params.lockAnonymousAliases),
      p_community_id: params.communityId ?? null,
      p_creator_alias: params.creatorAlias ?? null,
      p_creator_avatar: params.creatorAvatar ?? null,
    });

    if (error) {
      const code = (error as { code?: string }).code;
      if (kind === 'standard' && (code === 'PGRST202' || code === '42883')) {
        const fallback = await supabase.rpc('create_group_conversation', {
          p_title: params.title.trim(),
          p_description: params.description.trim(),
          p_member_ids: params.memberIds,
        });
        if (fallback.error) throw fallback.error;
        return fallback.data as string;
      }
      throw error;
    }
    return data as string;
  },

  async updateMyAnonymousIdentity(params: {
    conversationId: string;
    alias: string;
    avatar: string;
  }): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('update_my_anonymous_identity', {
      p_conversation_id: params.conversationId,
      p_alias: params.alias.trim(),
      p_avatar: params.avatar,
    });
    if (error) throw error;
  },

  async updateGroupMetadata(
    conversationId: string,
    updates: {
      title?: string;
      description?: string;
      avatar_url?: string | null;
      lock_anonymous_aliases?: boolean;
      community_id?: string | null;
    }
  ) {
    const supabase = getSupabaseClient();
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof updates.title === 'string') payload.title = updates.title.trim();
    if (typeof updates.description === 'string') payload.description = updates.description.trim();
    if (updates.avatar_url !== undefined) payload.avatar_url = updates.avatar_url;
    if (typeof updates.lock_anonymous_aliases === 'boolean') {
      payload.lock_anonymous_aliases = updates.lock_anonymous_aliases;
    }
    if (updates.community_id !== undefined) {
      payload.community_id = updates.community_id;
    }

    const { error } = await supabase
      .from('conversations')
      .update(payload)
      .eq('id', conversationId);
    if (error) throw error;
  },

  async updateMemberPreferences(
    conversationId: string,
    userId: string,
    updates: Partial<
      Pick<
        ConversationMember,
        | 'is_pinned'
        | 'is_archived'
        | 'is_muted'
        | 'muted_until'
        | 'is_favorite'
        | 'is_locked'
        | 'cleared_at'
        | 'deleted_at'
        | 'last_read_at'
      >
    >
  ) {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('conversation_members')
      .update(updates)
      .eq('conversation_id', conversationId)
      .eq('user_id', userId);
    if (error) throw error;
  },

  async clearChatForMe(conversationId: string, userId: string) {
    const now = new Date().toISOString();
    await this.updateMemberPreferences(conversationId, userId, {
      cleared_at: now,
      last_read_at: now,
    });
  },

  async deleteDirectChatForMe(conversationId: string, userId: string) {
    const now = new Date().toISOString();
    await this.updateMemberPreferences(conversationId, userId, {
      cleared_at: now,
      deleted_at: now,
      last_read_at: now,
      is_pinned: false,
      is_archived: false,
      is_locked: false,
      is_favorite: false,
    });
  },

  async addGroupMembers(conversationId: string, userIds: string[]) {
    const supabase = getSupabaseClient();
    const rows = userIds.map((user_id) => ({
      conversation_id: conversationId,
      user_id,
      role: 'member' as MemberRole,
    }));
    const { error } = await supabase
      .from('conversation_members')
      .upsert(rows, { onConflict: 'conversation_id,user_id' });
    if (error) throw error;
  },

  async removeMember(conversationId: string, userId: string) {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('conversation_members')
      .delete()
      .eq('conversation_id', conversationId)
      .eq('user_id', userId);
    if (error) throw error;
  },

  async updateMemberRole(conversationId: string, userId: string, role: MemberRole) {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('conversation_members')
      .update({ role })
      .eq('conversation_id', conversationId)
      .eq('user_id', userId);
    if (error) throw error;
  },

  async acceptRequest(conversationId: string) {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('accept_conversation_request', {
      p_conversation_id: conversationId,
    });
    if (error) throw error;
  },

  async declineRequest(conversationId: string) {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('decline_conversation_request', {
      p_conversation_id: conversationId,
    });
    if (error) throw error;
  },

  async deleteConversation(conversationId: string) {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('conversations').delete().eq('id', conversationId);
    if (error) throw error;
  },
};
