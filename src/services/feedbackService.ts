import { getSupabaseClient } from '../lib/supabase';
import type { FeedbackCategory, FeedbackStatus, UserFeedback } from '../types/chat';

export const feedbackService = {
  async submitFeedback(params: {
    category: FeedbackCategory;
    subject?: string;
    message: string;
  }): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('submit_user_feedback', {
      p_category: params.category,
      p_subject: params.subject?.trim() || '',
      p_message: params.message.trim(),
    });
    if (error) throw error;
    return data as string;
  },

  async listMyFeedback(userId: string): Promise<{
    items: UserFeedback[];
    missingTable: boolean;
  }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_feedback')
      .select(
        '*, responder:profiles!user_feedback_replied_by_fkey(id, full_name, username)'
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { items: [], missingTable: true };
      }
      throw error;
    }

    return { items: (data ?? []) as UserFeedback[], missingTable: false };
  },

  async listAllFeedback(filters?: {
    status?: string;
    category?: string;
  }): Promise<{
    items: UserFeedback[];
    missingTable: boolean;
  }> {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('user_feedback')
      .select(
        '*, author:profiles!user_feedback_user_id_fkey(id, full_name, username, avatar_url), responder:profiles!user_feedback_replied_by_fkey(id, full_name, username)'
      )
      .order('created_at', { ascending: false })
      .limit(100);

    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }
    if (filters?.category && filters.category !== 'all') {
      query = query.eq('category', filters.category);
    }

    const { data, error } = await query;
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { items: [], missingTable: true };
      }
      throw error;
    }

    return { items: (data ?? []) as UserFeedback[], missingTable: false };
  },

  async respondToFeedback(params: {
    feedbackId: string;
    status: FeedbackStatus;
    adminReply?: string;
  }): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('respond_to_user_feedback', {
      p_feedback_id: params.feedbackId,
      p_status: params.status,
      p_admin_reply: params.adminReply?.trim() || null,
    });
    if (error) throw error;
  },
};
