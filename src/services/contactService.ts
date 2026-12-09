import { getSupabaseClient } from '../lib/supabase';
import type { Contact, Profile } from '../types/chat';

export const contactService = {
  async listContacts(ownerId: string): Promise<Contact[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('contacts')
      .select('*, profile:profiles!contacts_contact_user_id_fkey(*)')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? []) as Contact[];
  },

  async searchDirectoryUsers(query: string, currentUserId: string): Promise<Profile[]> {
    const supabase = getSupabaseClient();
    const clean = query.trim().replace(/^@+/, '');
    if (!clean) {
      return [];
    }

    const { data, error } = await supabase.rpc('search_directory_users', {
      p_query: clean,
    });

    if (!error) {
      return ((data ?? []) as Profile[]).filter((p) => p.id !== currentUserId);
    }

    // Graceful fallback if the SQL migration hasn't been applied yet:
    // enforce exact username match (case-insensitive, no partial wildcards).
    const code = (error as { code?: string }).code;
    if (code === 'PGRST202' || code === '42883') {
      const escaped = clean
        .replace(/\\/g, '\\\\')
        .replace(/%/g, '\\%')
        .replace(/_/g, '\\_');
      const { data: fallbackData, error: fallbackError } = await supabase
        .from('profiles')
        .select('*')
        .neq('id', currentUserId)
        .ilike('username', escaped)
        .limit(25);
      if (fallbackError) throw fallbackError;
      return (fallbackData ?? []) as Profile[];
    }

    throw error;
  },

  async addContact(ownerId: string, contactUserId: string, nickname?: string): Promise<Contact> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('contacts')
      .upsert(
        {
          owner_id: ownerId,
          contact_user_id: contactUserId,
          nickname: nickname?.trim() || null,
        },
        { onConflict: 'owner_id,contact_user_id' }
      )
      .select('*, profile:profiles!contacts_contact_user_id_fkey(*)')
      .single();

    if (error) throw error;
    return data as Contact;
  },

  async updateContactNickname(contactId: string, nickname: string): Promise<Contact> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('contacts')
      .update({ nickname: nickname.trim() || null })
      .eq('id', contactId)
      .select('*, profile:profiles!contacts_contact_user_id_fkey(*)')
      .single();

    if (error) throw error;
    return data as Contact;
  },

  async removeContact(contactId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('contacts').delete().eq('id', contactId);
    if (error) throw error;
  },
};
