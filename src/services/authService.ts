import { getSupabaseClient } from '../lib/supabase';
import type { Profile } from '../types/chat';

function isEmailIdentifier(identifier: string): boolean {
  const trimmed = identifier.trim();
  return trimmed.includes('@') && !trimmed.startsWith('@');
}

async function callServerLoginApi(payload: {
  action: 'signin' | 'resend' | 'verify_otp';
  identifier: string;
  password?: string;
  token?: string;
  emailRedirectTo?: string;
}): Promise<{ access_token?: string; refresh_token?: string; ok?: boolean }> {
  const res = await fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Username sign-in requires the deployed /api/login endpoint. Please sign in with your email address.'
    );
  }

  const data = (await res.json()) as {
    error?: string;
    access_token?: string;
    refresh_token?: string;
    ok?: boolean;
  };

  if (!res.ok) {
    throw new Error(data.error || 'Authentication request failed.');
  }

  return data;
}

export const authService = {
  async signUp(params: {
    email: string;
    password: string;
    fullName: string;
    username: string;
  }) {
    const supabase = getSupabaseClient();
    const cleanEmail = params.email.trim().toLowerCase();
    const cleanUsername = params.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanFullName = params.fullName.trim();

    if (cleanUsername.length < 2) {
      throw new Error('Username must contain at least 2 alphanumeric characters.');
    }

    const { data: available, error: availError } = await supabase.rpc(
      'is_username_available',
      { p_username: cleanUsername }
    );

    if (!availError && available === false) {
      throw new Error('That username is already taken. Please choose another.');
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: params.password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          full_name: cleanFullName,
          username: cleanUsername,
        },
      },
    });

    if (error) throw error;
    return data;
  },

  async signIn(identifier: string, password: string) {
    const trimmed = identifier.trim();
    if (!trimmed) {
      throw new Error('Please enter your email address or username.');
    }

    const supabase = getSupabaseClient();
    if (isEmailIdentifier(trimmed)) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmed.toLowerCase(),
        password,
      });
      if (error) throw error;
      return data;
    }

    const serverSession = await callServerLoginApi({
      action: 'signin',
      identifier: trimmed,
      password,
    });

    if (!serverSession.access_token || !serverSession.refresh_token) {
      throw new Error('Invalid login credentials.');
    }

    const { data, error } = await supabase.auth.setSession({
      access_token: serverSession.access_token,
      refresh_token: serverSession.refresh_token,
    });
    if (error) throw error;
    return data;
  },

  async resendVerificationEmail(identifier: string) {
    const trimmed = identifier.trim();
    if (!trimmed) {
      throw new Error('Please enter your email address or username.');
    }

    const supabase = getSupabaseClient();
    if (isEmailIdentifier(trimmed)) {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: trimmed.toLowerCase(),
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });
      if (error) throw error;
      return;
    }

    await callServerLoginApi({
      action: 'resend',
      identifier: trimmed,
      emailRedirectTo: `${window.location.origin}/login`,
    });
  },

  async verifyEmailOtp(identifier: string, token: string) {
    const trimmed = identifier.trim();
    if (!trimmed) {
      throw new Error('Please enter your email address or username.');
    }

    const cleanToken = token.trim().replace(/\s+/g, '');
    if (cleanToken.length < 6) {
      throw new Error('Please enter the verification code from your email.');
    }

    const supabase = getSupabaseClient();
    if (isEmailIdentifier(trimmed)) {
      const { data, error } = await supabase.auth.verifyOtp({
        email: trimmed.toLowerCase(),
        token: cleanToken,
        type: 'signup',
      });
      if (error) throw error;
      return data;
    }

    const serverSession = await callServerLoginApi({
      action: 'verify_otp',
      identifier: trimmed,
      token: cleanToken,
    });

    if (!serverSession.access_token || !serverSession.refresh_token) {
      throw new Error('Invalid or expired verification code.');
    }

    const { data, error } = await supabase.auth.setSession({
      access_token: serverSession.access_token,
      refresh_token: serverSession.refresh_token,
    });
    if (error) throw error;
    return data;
  },

  async signOut() {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },

  async updatePassword(newPassword: string) {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  },

  async ensureProfile(userId: string, email: string | undefined, metadata?: Record<string, unknown>): Promise<Profile> {
    const supabase = getSupabaseClient();
    const { data: existing, error: fetchError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (existing) return existing as Profile;

    const fallbackBase = (email?.split('@')[0] ?? 'member').replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() || 'member';
    const rawUsername = typeof metadata?.username === 'string' && metadata.username.trim()
      ? metadata.username.trim().toLowerCase()
      : `${fallbackBase}_${userId.slice(0, 5)}`;
    const fullName = typeof metadata?.full_name === 'string' && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : fallbackBase;

    const { data: created, error: insertError } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          username: rawUsername,
          full_name: fullName,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (insertError) {
      if (insertError.code === '23505') {
        const uniqueUsername = `${rawUsername.slice(0, 24)}_${userId.slice(0, 5)}`;
        const { data: retried, error: retryError } = await supabase
          .from('profiles')
          .upsert(
            {
              id: userId,
              username: uniqueUsername,
              full_name: fullName,
            },
            { onConflict: 'id' }
          )
          .select('*')
          .single();
        if (retryError) throw retryError;
        return retried as Profile;
      }
      throw insertError;
    }
    return created as Profile;
  },

  async updateProfile(
    userId: string,
    updates: Partial<Pick<Profile, 'full_name' | 'username' | 'bio' | 'avatar_url' | 'last_seen_at'>>
  ): Promise<Profile> {
    const supabase = getSupabaseClient();
    const payload: Record<string, unknown> = {
      ...updates,
      updated_at: new Date().toISOString(),
    };
    if (typeof updates.username === 'string') {
      const cleaned = updates.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (cleaned.length < 2) {
        throw new Error('Username must be at least 2 characters.');
      }
      if (cleaned.length > 32) {
        throw new Error('Username must be 32 characters or fewer.');
      }
      payload.username = cleaned;
    }
    if (typeof updates.full_name === 'string') {
      const cleanedName = updates.full_name.trim();
      if (!cleanedName) {
        throw new Error('Display name cannot be empty.');
      }
      payload.full_name = cleanedName;
    }

    const { data, error } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', userId)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new Error('That username is already taken. Please choose another.');
      }
      throw error;
    }
    return data as Profile;
  },
};
