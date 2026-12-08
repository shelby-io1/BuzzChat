import { getSupabaseClient } from '../lib/supabase';
import { storageService } from './storageService';
import type { Attachment, Message, MessageType } from '../types/chat';

export const messageService = {
  async listMessages(conversationId: string, limit = 100): Promise<Message[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('messages')
      .select(
        `
        *,
        sender:profiles!messages_sender_id_fkey(*),
        attachments(*),
        receipts:message_receipts(*),
        reactions:message_reactions(*)
      `
      )
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(limit);

    if (error) throw error;
    const rawMessages = (data ?? []) as Message[];

    // Hydrate reply_to references from loaded messages and sign attachment URLs
    const byId = new Map(rawMessages.map((m) => [m.id, m]));
    const hydrated = await Promise.all(
      rawMessages.map(async (msg) => {
        const replyTo = msg.reply_to_id ? byId.get(msg.reply_to_id) ?? null : null;
        let attachments = msg.attachments ?? [];
        if (attachments.length > 0) {
          attachments = await Promise.all(
            attachments.map(async (att) => ({
              ...att,
              signed_url: await storageService.getAttachmentSignedUrl(att.storage_path),
            }))
          );
        }
        return {
          ...msg,
          reply_to: replyTo,
          attachments,
        };
      })
    );

    return hydrated;
  },

  async fetchMessageById(messageId: string): Promise<Message | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('messages')
      .select(
        `
        *,
        sender:profiles!messages_sender_id_fkey(*),
        attachments(*),
        receipts:message_receipts(*),
        reactions:message_reactions(*)
      `
      )
      .eq('id', messageId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    const msg = data as Message;
    if (msg.attachments && msg.attachments.length > 0) {
      msg.attachments = await Promise.all(
        msg.attachments.map(async (att) => ({
          ...att,
          signed_url: await storageService.getAttachmentSignedUrl(att.storage_path),
        }))
      );
    }
    return msg;
  },

  async sendMessage(params: {
    id: string;
    conversationId: string;
    senderId: string;
    content: string;
    messageType: MessageType;
    replyToId?: string | null;
    file?: File | null;
  }): Promise<Message> {
    const supabase = getSupabaseClient();
    const { data: inserted, error } = await supabase
      .from('messages')
      .insert({
        id: params.id,
        conversation_id: params.conversationId,
        sender_id: params.senderId,
        reply_to_id: params.replyToId ?? null,
        content: params.content,
        message_type: params.messageType,
      })
      .select('*, sender:profiles!messages_sender_id_fkey(*)')
      .single();

    if (error) throw error;

    const attachments: Attachment[] = [];
    if (params.file) {
      const uploaded = await storageService.uploadChatAttachment({
        conversationId: params.conversationId,
        messageId: params.id,
        file: params.file,
      });

      const kind = params.file.type.startsWith('image/') ? 'image' : 'document';
      const { data: attRow, error: attError } = await supabase
        .from('attachments')
        .insert({
          message_id: params.id,
          conversation_id: params.conversationId,
          uploader_id: params.senderId,
          storage_path: uploaded.storagePath,
          file_name: params.file.name,
          file_size: params.file.size,
          mime_type: params.file.type || 'application/octet-stream',
          kind,
        })
        .select('*')
        .single();

      if (attError) throw attError;
      attachments.push({
        ...(attRow as Attachment),
        signed_url: uploaded.signedUrl,
      });
    }

    return {
      ...(inserted as Message),
      attachments,
      receipts: [],
      reactions: [],
    };
  },

  async editMessage(messageId: string, content: string): Promise<Message> {
    const supabase = getSupabaseClient();
    const trimmed = content.trim();
    if (!trimmed) throw new Error('Message cannot be empty.');

    const { data, error } = await supabase
      .from('messages')
      .update({
        content: trimmed,
        edited_at: new Date().toISOString(),
      })
      .eq('id', messageId)
      .select('*')
      .single();

    if (error) throw error;
    return data as Message;
  },

  async deleteMessage(messageId: string): Promise<Message> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('messages')
      .update({
        content: '',
        deleted_at: new Date().toISOString(),
      })
      .eq('id', messageId)
      .select('*')
      .single();

    if (error) throw error;
    return data as Message;
  },

  async toggleReaction(messageId: string, userId: string, emoji: string, alreadyReacted: boolean) {
    const supabase = getSupabaseClient();
    if (alreadyReacted) {
      const { error } = await supabase
        .from('message_reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', userId)
        .eq('emoji', emoji);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('message_reactions').insert({
        message_id: messageId,
        user_id: userId,
        emoji,
      });
      if (error) throw error;
    }
  },

  async markMessagesRead(
    conversationId: string,
    userId: string,
    messageIds: string[],
    sendReadReceipt: boolean
  ) {
    const supabase = getSupabaseClient();
    const now = new Date().toISOString();

    await supabase
      .from('conversation_members')
      .update({ last_read_at: now })
      .eq('conversation_id', conversationId)
      .eq('user_id', userId);

    if (messageIds.length === 0) return;

    const rows = messageIds.map((message_id) => ({
      message_id,
      user_id: userId,
      delivered_at: now,
      read_at: sendReadReceipt ? now : null,
    }));

    const { error } = await supabase
      .from('message_receipts')
      .upsert(rows, { onConflict: 'message_id,user_id' });
    if (error) throw error;
  },

  async listConversationAttachments(conversationId: string): Promise<Attachment[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('attachments')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    const rows = (data ?? []) as Attachment[];
    return Promise.all(
      rows.map(async (att) => ({
        ...att,
        signed_url: await storageService.getAttachmentSignedUrl(att.storage_path),
      }))
    );
  },

  async searchMessagesAcrossWorkspace(query: string): Promise<Message[]> {
    const supabase = getSupabaseClient();
    const clean = query.trim();
    if (!clean) return [];

    const escaped = clean
      .replace(/\\/g, '\\\\')
      .replace(/%/g, '\\%')
      .replace(/_/g, '\\_');
    const { data, error } = await supabase
      .from('messages')
      .select('*, sender:profiles!messages_sender_id_fkey(*)')
      .is('deleted_at', null)
      .ilike('content', `%${escaped}%`)
      .order('created_at', { ascending: false })
      .limit(20);

    if (error) throw error;
    return (data ?? []) as Message[];
  },
};
