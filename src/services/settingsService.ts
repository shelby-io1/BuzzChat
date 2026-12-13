import { getSupabaseClient } from '../lib/supabase';
import type { UserSettings } from '../types/chat';

export const settingsService = {
  async getOrCreateSettings(userId: string): Promise<UserSettings> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw error;
    if (data) return data as UserSettings;

    const { data: created, error: insertError } = await supabase
      .from('user_settings')
      .upsert({ user_id: userId }, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (insertError) throw insertError;
    return created as UserSettings;
  },

  async updateSettings(
    userId: string,
    updates: Partial<Omit<UserSettings, 'user_id' | 'updated_at'>>
  ): Promise<UserSettings> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('user_settings')
      .upsert(
        {
          user_id: userId,
          ...updates,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      )
      .select('*')
      .single();

    if (error) {
      const missingColMatch =
        error.message?.match(/Could not find the '([^']+)' column/i) ||
        error.message?.match(/column "([^"]+)" of relation/i);
      if (missingColMatch?.[1]) {
        throw new Error(
          `Database column "${missingColMatch[1]}" is missing in user_settings. Please run the latest SQL migration in Supabase SQL Editor.`
        );
      }
      throw new Error(error.message || 'Failed to update settings.');
    }
    return data as UserSettings;
  },
};
