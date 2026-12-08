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
    let request = supabase
      .from('profiles')
      .select('*')
      .neq('id', currentUserId)
      .order('full_name', { ascending: true })
      .limit(25);

    if (clean) {
      const escaped = clean
        .replace(/[,()]/g, '')
        .replace(/\\/g, '\\\\')
        .replace(/%/g, '\\%')
        .replace(/_/g, '\\_');
      request = request.or(
        `username.ilike.%${escaped}%,full_name.ilike.%${escaped}%,email.ilike.%${escaped}%`
      );
    }

    const { data, error } = await request;
    if (error) throw error;
    return (data ?? []) as Profile[];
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
