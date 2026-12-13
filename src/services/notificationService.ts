import { getSupabaseClient } from '../lib/supabase';
import type { AppNotification, UserSettings } from '../types/chat';

export function isWithinDndWindow(settings: UserSettings | null | undefined): boolean {
  if (!settings?.dnd_enabled) return false;
  const startStr = settings.dnd_start_time || '22:00';
  const endStr = settings.dnd_end_time || '07:00';
  const [sh, sm] = startStr.split(':').map(Number);
  const [eh, em] = endStr.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return false;

  const now = new Date();
  const currentMin = now.getHours() * 60 + now.getMinutes();
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;

  if (startMin === endMin) return false;
  if (startMin < endMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight window (e.g. 22:00 -> 07:00)
  return currentMin >= startMin || currentMin < endMin;
}

export const notificationService = {
  async listNotifications(limit = 50): Promise<{
    notifications: AppNotification[];
    missingTable: boolean;
  }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { notifications: [], missingTable: true };
      }
      throw error;
    }

    return {
      notifications: (data ?? []) as AppNotification[],
      missingTable: false,
    };
  },

  async markRead(notificationId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('id', notificationId);
    if (error) throw error;
  },

  async markAllRead(userId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('is_read', false);
    if (error) throw error;
  },

  async deleteNotification(notificationId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('id', notificationId);
    if (error) throw error;
  },
};
