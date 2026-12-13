import { getSupabaseClient } from '../lib/supabase';
import { storageService } from './storageService';
import type { UserStatus } from '../types/chat';

export const statusService = {
  async listActiveStatuses(): Promise<{ statuses: UserStatus[]; missingTable: boolean }> {
    const supabase = getSupabaseClient();
    const nowIso = new Date().toISOString();

    const { data, error } = await supabase
      .from('user_statuses')
      .select(
        `
        *,
        author:profiles!user_statuses_user_id_fkey(*),
        views:status_views(
          status_id,
          viewer_id,
          viewed_at,
          viewer:profiles!status_views_viewer_id_fkey(*)
        )
      `
      )
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: true });

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { statuses: [], missingTable: true };
      }
      throw error;
    }

    return { statuses: (data ?? []) as UserStatus[], missingTable: false };
  },

  async createTextStatus(params: {
    userId: string;
    content: string;
    bgColor: string;
  }): Promise<UserStatus> {
    const supabase = getSupabaseClient();
    const trimmed = params.content.trim();
    if (!trimmed) {
      throw new Error('Status text cannot be empty.');
    }

    const { data, error } = await supabase
      .from('user_statuses')
      .insert({
        user_id: params.userId,
        media_type: 'text',
        content: trimmed,
        bg_color: params.bgColor,
      })
      .select('*, author:profiles!user_statuses_user_id_fkey(*)')
      .single();

    if (error) throw error;
    return { ...(data as UserStatus), views: [] };
  },

  async createImageStatus(params: {
    userId: string;
    file: File;
    caption: string;
  }): Promise<UserStatus> {
    const supabase = getSupabaseClient();
    const mediaUrl = await storageService.uploadStatusImage(params.userId, params.file);

    const { data, error } = await supabase
      .from('user_statuses')
      .insert({
        user_id: params.userId,
        media_type: 'image',
        content: params.caption.trim(),
        media_url: mediaUrl,
        bg_color: '#141915',
      })
      .select('*, author:profiles!user_statuses_user_id_fkey(*)')
      .single();

    if (error) throw error;
    return { ...(data as UserStatus), views: [] };
  },

  async markStatusViewed(statusId: string, viewerId: string): Promise<boolean> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('status_views')
      .insert({
        status_id: statusId,
        viewer_id: viewerId,
        viewed_at: new Date().toISOString(),
      });

    // 23505 = unique_violation (viewer already counted on this status)
    if (error && error.code !== '23505') {
      console.error('Failed to record status view:', error);
      return false;
    }
    return true;
  },

  async deleteStatus(statusId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('user_statuses')
      .delete()
      .eq('id', statusId);
    if (error) throw error;
  },
};
