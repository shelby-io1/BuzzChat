import { getSupabaseClient } from '../lib/supabase';
import { storageService } from './storageService';
import type { StatusView, UserStatus } from '../types/chat';

export type RecordStatusViewOutcome =
  | 'recorded'
  | 'already_viewed'
  | 'blocked_anonymous_disallowed'
  | 'forbidden'
  | 'error';

export interface RecordStatusViewResult {
  outcome: RecordStatusViewOutcome;
  isAnonymous?: boolean;
}

interface MaskedStatusViewRow {
  view_id: string;
  status_id: string;
  viewed_at: string;
  is_anonymous: boolean;
  viewer_id: string | null;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
  anonymous_avatar: string | null;
}

interface AuthorAnonPermissionRow {
  user_id: string;
  allow_anonymous_status_views: boolean;
}

export const statusService = {
  async listActiveStatuses(
    currentUserId?: string
  ): Promise<{ statuses: UserStatus[]; missingTable: boolean }> {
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
          viewed_at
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

    const rows = (data ?? []) as UserStatus[];
    if (rows.length === 0) {
      return { statuses: [], missingTable: false };
    }

    const myStatusIds = currentUserId
      ? rows.filter((s) => s.user_id === currentUserId).map((s) => s.id)
      : [];
    const otherAuthorIds = Array.from(
      new Set(
        rows
          .filter((s) => !currentUserId || s.user_id !== currentUserId)
          .map((s) => s.user_id)
      )
    );

    const viewsByStatus = new Map<string, StatusView[]>();
    const allowAnonByAuthor = new Map<string, boolean>();

    const [myViewsRes, permsRes] = await Promise.all([
      myStatusIds.length > 0
        ? supabase.rpc('get_my_status_views', { p_status_ids: myStatusIds })
        : Promise.resolve({ data: null, error: null }),
      otherAuthorIds.length > 0
        ? supabase.rpc('get_status_anonymous_permissions', {
            p_author_ids: otherAuthorIds,
          })
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (!myViewsRes.error && Array.isArray(myViewsRes.data)) {
      for (const v of myViewsRes.data as MaskedStatusViewRow[]) {
        const list = viewsByStatus.get(v.status_id) ?? [];
        list.push({
          view_id: v.view_id,
          status_id: v.status_id,
          viewer_id: v.is_anonymous ? null : v.viewer_id,
          viewed_at: v.viewed_at,
          is_anonymous: v.is_anonymous,
          display_name: v.display_name,
          username: v.is_anonymous ? null : v.username,
          avatar_url: v.is_anonymous ? null : v.avatar_url,
          anonymous_avatar: v.is_anonymous ? v.anonymous_avatar : null,
        });
        viewsByStatus.set(v.status_id, list);
      }
    }

    if (!permsRes.error && Array.isArray(permsRes.data)) {
      for (const row of permsRes.data as AuthorAnonPermissionRow[]) {
        allowAnonByAuthor.set(row.user_id, Boolean(row.allow_anonymous_status_views));
      }
    }

    const enriched = rows.map((status) => {
      const isMine = Boolean(currentUserId && status.user_id === currentUserId);
      const maskedViews =
        isMine && !myViewsRes.error
          ? viewsByStatus.get(status.id) ?? []
          : status.views ?? [];
      return {
        ...status,
        views: maskedViews,
        allow_anonymous_views: isMine
          ? true
          : allowAnonByAuthor.get(status.user_id) ?? true,
      };
    });

    return { statuses: enriched, missingTable: false };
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

  async markStatusViewed(
    statusId: string,
    viewerId: string,
    options?: { forceNormal?: boolean; wantsAnonymous?: boolean }
  ): Promise<RecordStatusViewResult> {
    const supabase = getSupabaseClient();
    const forceNormal = Boolean(options?.forceNormal);
    const wantsAnonymous = Boolean(options?.wantsAnonymous) && !forceNormal;

    const { data, error } = await supabase.rpc('record_status_view', {
      p_status_id: statusId,
      p_force_normal: forceNormal,
    });

    if (!error && data && typeof data === 'object') {
      const payload = data as { status?: string; is_anonymous?: boolean };
      if (payload.status === 'blocked_anonymous_disallowed') {
        return { outcome: 'blocked_anonymous_disallowed' };
      }
      if (payload.status === 'already_viewed') {
        return { outcome: 'already_viewed' };
      }
      if (payload.status === 'recorded') {
        return { outcome: 'recorded', isAnonymous: Boolean(payload.is_anonymous) };
      }
      if (payload.status === 'forbidden') {
        return { outcome: 'forbidden' };
      }
      return { outcome: 'recorded' };
    }

    // Fallback only if RPC is not deployed yet AND user is NOT requesting anonymous mode
    // (Never fall back to a normal insert when user wanted anonymous viewing!)
    const code = (error as { code?: string } | null)?.code;
    if ((code === 'PGRST202' || code === '42883') && !wantsAnonymous) {
      const { error: insertErr } = await supabase.from('status_views').insert({
        status_id: statusId,
        viewer_id: viewerId,
        viewed_at: new Date().toISOString(),
      });
      if (insertErr && insertErr.code !== '23505') {
        console.error('Failed to record status view:', insertErr);
        return { outcome: 'error' };
      }
      return { outcome: 'recorded', isAnonymous: false };
    }

    if (error) {
      console.error('Failed to record status view:', error);
    }
    return { outcome: 'error' };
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
