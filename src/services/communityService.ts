import { getSupabaseClient } from '../lib/supabase';
import type { Community, CommunityMember } from '../types/chat';

interface RawCommunityRow {
  id: string;
  name: string;
  description: string;
  avatar_url: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  community_members: CommunityMember[];
}

function isMissingTableError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  const msg = ((error as { message?: string })?.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

export const communityService = {
  async listCommunities(): Promise<Community[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('communities')
      .select(
        `
        *,
        community_members (
          *,
          profile:profiles (*)
        )
      `
      )
      .order('updated_at', { ascending: false });

    if (error) {
      if (isMissingTableError(error)) return [];
      throw error;
    }

    return ((data ?? []) as RawCommunityRow[]).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      avatar_url: row.avatar_url,
      created_by: row.created_by,
      created_at: row.created_at,
      updated_at: row.updated_at,
      members: row.community_members ?? [],
    }));
  },

  async createCommunity(params: {
    name: string;
    description: string;
    memberIds: string[];
    groupIds: string[];
  }): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('create_community', {
      p_name: params.name.trim(),
      p_description: params.description.trim(),
      p_member_ids: params.memberIds,
      p_group_ids: params.groupIds,
    });
    if (error) throw error;
    return data as string;
  },

  async leaveCommunity(communityId: string, userId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('community_members')
      .delete()
      .eq('community_id', communityId)
      .eq('user_id', userId);
    if (error) throw error;
  },

  async deleteCommunity(communityId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('communities')
      .delete()
      .eq('id', communityId);
    if (error) throw error;
  },
};
