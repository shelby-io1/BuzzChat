import { getSupabaseClient } from '../lib/supabase';
import type { ChatList, Profile, UserBlock } from '../types/chat';

export async function hashChatLockPin(pin: string): Promise<string> {
  const clean = pin.trim();
  const data = new TextEncoder().encode(`buzzchat_lock_v1:${clean}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const bytes = Array.from(new Uint8Array(hashBuffer));
    return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic hash for non-HTTPS local preview
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

export const chatControlService = {
  async listChatLists(userId: string): Promise<ChatList[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('chat_lists')
      .select('id, user_id, name, created_at, items:chat_list_items(conversation_id)')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') return [];
      throw error;
    }

    return (data ?? []).map((row) => ({
      id: row.id as string,
      user_id: row.user_id as string,
      name: row.name as string,
      created_at: row.created_at as string,
      conversation_ids: Array.isArray(row.items)
        ? (row.items as Array<{ conversation_id: string }>).map((i) => i.conversation_id)
        : [],
    }));
  },

  async createChatList(userId: string, name: string): Promise<ChatList> {
    const supabase = getSupabaseClient();
    const clean = name.trim();
    if (!clean) throw new Error('List name cannot be empty.');
    if (clean.length > 32) throw new Error('List name must be 32 characters or fewer.');

    const { data, error } = await supabase
      .from('chat_lists')
      .insert({ user_id: userId, name: clean })
      .select('id, user_id, name, created_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new Error('You already have a list with that name.');
      }
      throw error;
    }

    return {
      id: data.id as string,
      user_id: data.user_id as string,
      name: data.name as string,
      created_at: data.created_at as string,
      conversation_ids: [],
    };
  },

  async deleteChatList(listId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('chat_lists').delete().eq('id', listId);
    if (error) throw error;
  },

  async toggleConversationInList(
    listId: string,
    conversationId: string,
    currentlyInList: boolean
  ): Promise<void> {
    const supabase = getSupabaseClient();
    if (currentlyInList) {
      const { error } = await supabase
        .from('chat_list_items')
        .delete()
        .eq('list_id', listId)
        .eq('conversation_id', conversationId);
      if (error) throw error;
    } else {
      const { error } = await supabase
        .from('chat_list_items')
        .upsert(
          { list_id: listId, conversation_id: conversationId },
          { onConflict: 'list_id,conversation_id', ignoreDuplicates: true }
        );
      if (error) throw error;
    }
  },

  async listBlockedUsers(blockerId: string): Promise<UserBlock[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_blocks')
      .select(
        'blocker_id, blocked_id, created_at, blocked_profile:profiles!user_blocks_blocked_id_fkey(*)'
      )
      .eq('blocker_id', blockerId)
      .order('created_at', { ascending: false });

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') return [];
      throw error;
    }

    return (data ?? []).map((row) => ({
      blocker_id: row.blocker_id as string,
      blocked_id: row.blocked_id as string,
      created_at: row.created_at as string,
      blocked_profile: (row.blocked_profile as unknown as Profile | null) ?? undefined,
    }));
  },

  async blockUser(blockerId: string, blockedId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('user_blocks')
      .upsert(
        { blocker_id: blockerId, blocked_id: blockedId },
        { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true }
      );
    if (error) throw error;
  },

  async unblockUser(blockerId: string, blockedId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('user_blocks')
      .delete()
      .eq('blocker_id', blockerId)
      .eq('blocked_id', blockedId);
    if (error) throw error;
  },
};
