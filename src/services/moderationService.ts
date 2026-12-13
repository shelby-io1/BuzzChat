import { getSupabaseClient } from '../lib/supabase';
import type {
  ModerationAction,
  ModerationAppeal,
  ModerationReport,
  ReportReason,
  ReportTargetType,
} from '../types/chat';

export const REPORT_REASONS: Array<{ value: ReportReason; label: string }> = [
  { value: 'spam', label: 'Spam or unwanted promotion' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'bullying', label: 'Bullying or intimidation' },
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'hate_or_abuse', label: 'Hate speech or abusive behavior' },
  { value: 'sexual_or_inappropriate', label: 'Sexual exploitation or inappropriate content' },
  { value: 'threats_or_violence', label: 'Threats or violence' },
  { value: 'scam_or_fraud', label: 'Scam or fraud' },
  { value: 'copyright', label: 'Copyright infringement' },
  { value: 'other', label: 'Other' },
];

export interface SubmittedReportSummary {
  id: string;
  target_type: ReportTargetType;
  reason: ReportReason;
  status: string;
  created_at: string;
  resolved_at: string | null;
}

export const moderationService = {
  async submitReport(params: {
    targetType: ReportTargetType;
    targetId: string;
    reason: ReportReason;
    details?: string;
    communityId?: string | null;
  }): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('submit_report', {
      p_target_type: params.targetType,
      p_target_id: params.targetId,
      p_reason: params.reason,
      p_details: params.details?.trim() || '',
      p_community_id: params.communityId ?? null,
    });
    if (error) throw error;
    return data as string;
  },

  async listMySubmittedReports(): Promise<SubmittedReportSummary[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('get_my_submitted_reports');
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === 'PGRST202' || code === '42883') return [];
      throw error;
    }
    return (data ?? []) as SubmittedReportSummary[];
  },

  async listReports(filters?: {
    status?: string;
    targetType?: string;
    severity?: string;
    reason?: string;
  }): Promise<{ reports: ModerationReport[]; missingTable: boolean }> {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('reports')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status);
    }
    if (filters?.targetType && filters.targetType !== 'all') {
      query = query.eq('target_type', filters.targetType);
    }
    if (filters?.severity && filters.severity !== 'all') {
      query = query.eq('severity', filters.severity);
    }
    if (filters?.reason && filters.reason !== 'all') {
      query = query.eq('reason', filters.reason);
    }

    const { data, error } = await query;
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { reports: [], missingTable: true };
      }
      throw error;
    }

    return {
      reports: (data ?? []) as ModerationReport[],
      missingTable: false,
    };
  },

  async listModerationActions(limit = 60): Promise<ModerationAction[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('moderation_actions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') return [];
      throw error;
    }
    return (data ?? []) as ModerationAction[];
  },

  async executeAction(params: {
    reportId: string;
    actionType: string;
    reason: string;
    durationHours?: number | null;
    moderatorNotes?: string;
    nextReportStatus?: 'under_review' | 'resolved' | 'rejected';
  }): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('execute_moderation_action', {
      p_report_id: params.reportId,
      p_action_type: params.actionType,
      p_reason: params.reason.trim(),
      p_duration_hours: params.durationHours ?? null,
      p_moderator_notes: params.moderatorNotes?.trim() || null,
      p_next_report_status: params.nextReportStatus ?? 'resolved',
    });
    if (error) throw error;
    return data as string;
  },

  async listAppeals(): Promise<ModerationAppeal[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('moderation_appeals')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') return [];
      throw error;
    }
    return (data ?? []) as ModerationAppeal[];
  },

  async submitAppeal(actionId: string, explanation: string): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('submit_moderation_appeal', {
      p_action_id: actionId,
      p_explanation: explanation.trim(),
    });
    if (error) throw error;
    return data as string;
  },

  async reviewAppeal(params: {
    appealId: string;
    decision: 'under_review' | 'approved' | 'denied';
    response: string;
  }): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('review_moderation_appeal', {
      p_appeal_id: params.appealId,
      p_decision: params.decision,
      p_response: params.response.trim(),
    });
    if (error) throw error;
  },
};
