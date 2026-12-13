import { getSupabaseClient } from '../lib/supabase';
import type { SecurityEvent, UserSessionRecord } from '../types/chat';

const SESSION_KEY_STORAGE = 'buzzchat_device_session_key_v1';

export function getOrCreateLocalSessionKey(): string {
  try {
    const existing = window.localStorage.getItem(SESSION_KEY_STORAGE);
    if (existing && existing.length >= 16) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(SESSION_KEY_STORAGE, generated);
    return generated;
  } catch {
    return `sess_${Date.now()}`;
  }
}

export function detectDeviceMetadata(): {
  deviceName: string;
  browser: string;
  os: string;
} {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';

  let browser = 'Web Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const isMobile = /Mobile|Android|iPhone|iPad/i.test(ua);
  const deviceName = `${browser} on ${os}${isMobile ? ' (Mobile)' : ''}`;

  return { deviceName, browser, os };
}

export const sessionService = {
  async recordCurrentSession(): Promise<UserSessionRecord | null> {
    const supabase = getSupabaseClient();
    const sessionKey = getOrCreateLocalSessionKey();
    const { deviceName, browser, os } = detectDeviceMetadata();

    const { data, error } = await supabase.rpc('upsert_my_session', {
      p_session_key: sessionKey,
      p_device_name: deviceName,
      p_browser: browser,
      p_os: os,
    });

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === 'PGRST202' || code === '42883' || code === '42P01') {
        return null;
      }
      console.error('Failed to record session:', error);
      return null;
    }

    return data as UserSessionRecord;
  },

  async listSessions(): Promise<{
    sessions: UserSessionRecord[];
    missingTable: boolean;
  }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_sessions')
      .select('*')
      .order('last_active_at', { ascending: false })
      .limit(25);

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { sessions: [], missingTable: true };
      }
      throw error;
    }

    return {
      sessions: (data ?? []) as UserSessionRecord[],
      missingTable: false,
    };
  },

  async listSecurityEvents(limit = 30): Promise<{
    events: SecurityEvent[];
    missingTable: boolean;
  }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('security_events')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      const code = (error as { code?: string }).code;
      if (code === '42P01' || code === 'PGRST205') {
        return { events: [], missingTable: true };
      }
      throw error;
    }

    return {
      events: (data ?? []) as SecurityEvent[],
      missingTable: false,
    };
  },

  async logSecurityEvent(eventType: string, summary: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { deviceName } = detectDeviceMetadata();
    const { error } = await supabase.rpc('log_security_event', {
      p_event_type: eventType,
      p_summary: summary,
      p_device_info: deviceName,
    });
    if (error) {
      const code = (error as { code?: string }).code;
      if (code !== 'PGRST202' && code !== '42883') {
        console.error('Failed to log security event:', error);
      }
    }
  },

  /**
   * Real Supabase Auth session revocation:
   * - 'others': revokes all OTHER refresh/access sessions via Supabase Auth API, keeping this device signed in
   * - 'global': revokes ALL sessions including this device
   * - 'local': signs out only this device
   */
  async signOutScope(scope: 'local' | 'others' | 'global'): Promise<void> {
    const supabase = getSupabaseClient();
    const sessionKey = getOrCreateLocalSessionKey();

    // Record session revocation in our audit/tracking table before global/local sign-out invalidates the token
    await supabase
      .rpc('mark_sessions_revoked', {
        p_scope: scope,
        p_keep_session_key: sessionKey,
      })
      .then(() => undefined, () => undefined);

    const { error } = await supabase.auth.signOut({ scope });
    if (error) throw error;
  },

  async removeInactiveSessionRow(sessionId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('user_sessions')
      .delete()
      .eq('id', sessionId);
    if (error) throw error;
  },
};
