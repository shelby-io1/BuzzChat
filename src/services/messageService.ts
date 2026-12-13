import { getSupabaseClient } from '../lib/supabase';
import { storageService } from './storageService';
import type { Attachment, Message, MessageReaction, MessageType } from '../types/chat';

export const messageService = {
  async listMessages(
    conversationId: string,
    currentUserId?: string,
    limit = 100,
    clearedAt?: string | null
  ): Promise<Message[]> {
    const supabase = getSupabaseClient();
    let query = supabase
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
      .eq('conversation_id', conversationId);

    if (clearedAt) {
      query = query.gt('created_at', clearedAt);
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    // Reverse so we keep the latest `limit` messages in chronological order (oldest -> newest)
    let rawMessages = ((data ?? []) as Message[]).reverse();

    // Filter out messages the current user chose "Delete for me" on
    if (currentUserId && rawMessages.length > 0) {
      const { data: hiddenRows, error: hiddenError } = await supabase
        .from('message_deletions')
        .select('message_id')
        .eq('user_id', currentUserId)
        .in(
          'message_id',
          rawMessages.map((m) => m.id)
        );
      if (!hiddenError && hiddenRows && hiddenRows.length > 0) {
        const hiddenIds = new Set(hiddenRows.map((r) => r.message_id as string));
        rawMessages = rawMessages.filter((m) => !hiddenIds.has(m.id));
      }
    }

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

    // Upload media to storage BEFORE inserting the message row so recipients
    // do not receive a realtime message with missing attachment metadata
    const uploaded = params.file
      ? await storageService.uploadChatAttachment({
          conversationId: params.conversationId,
          messageId: params.id,
          file: params.file,
        })
      : null;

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
    if (uploaded) {
      const kind = uploaded.mimeType.startsWith('image/') ? 'image' : 'document';
      const { data: attRow, error: attError } = await supabase
        .from('attachments')
        .insert({
          message_id: params.id,
          conversation_id: params.conversationId,
          uploader_id: params.senderId,
          storage_path: uploaded.storagePath,
          file_name: uploaded.fileName,
          file_size: uploaded.fileSize,
          mime_type: uploaded.mimeType,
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

  async deleteMessageForMe(messageId: string, userId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('message_deletions')
      .upsert(
        {
          message_id: messageId,
          user_id: userId,
          deleted_at: new Date().toISOString(),
        },
        { onConflict: 'message_id,user_id' }
      );
    if (error) throw error;
  },

  async deleteMessageForEveryone(
    messageId: string,
    showDeletedNotice: boolean
  ): Promise<{ mode: 'notice'; updated: Message } | { mode: 'silent' }> {
    const supabase = getSupabaseClient();
    if (!showDeletedNotice) {
      const { error } = await supabase
        .from('messages')
        .delete()
        .eq('id', messageId);
      if (error) throw error;
      return { mode: 'silent' };
    }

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
    return { mode: 'notice', updated: data as Message };
  },

  async markAllPendingDelivered(): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('mark_pending_messages_delivered');
    if (error) {
      const code = (error as { code?: string }).code;
      if (code !== 'PGRST202' && code !== '42883') {
        console.error('Failed to mark pending messages delivered:', error);
      }
    }
  },

  async markMessageDelivered(messageId: string, userId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('message_receipts')
      .upsert(
        {
          message_id: messageId,
          user_id: userId,
          delivered_at: new Date().toISOString(),
          read_at: null,
        },
        { onConflict: 'message_id,user_id', ignoreDuplicates: true }
      );
    if (error) {
      console.error('Failed to mark message delivered:', error);
    }
  },

  async toggleReaction(
    messageId: string,
    userId: string,
    emoji: string,
    alreadyReacted: boolean
  ): Promise<MessageReaction | null> {
    const supabase = getSupabaseClient();
    // Always remove any previous reaction by this user on this message
    // so each participant has at most 1 emoji reaction per message
    const { error: deleteError } = await supabase
      .from('message_reactions')
      .delete()
      .eq('message_id', messageId)
      .eq('user_id', userId);
    if (deleteError) throw deleteError;

    if (alreadyReacted) {
      return null;
    }

    const { data, error } = await supabase
      .from('message_reactions')
      .insert({
        message_id: messageId,
        user_id: userId,
        emoji,
      })
      .select('*')
      .single();
    if (error) throw error;
    return data as MessageReaction;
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

  async listConversationAttachments(
    conversationId: string,
    clearedAt?: string | null
  ): Promise<Attachment[]> {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('attachments')
      .select('*')
      .eq('conversation_id', conversationId);

    if (clearedAt) {
      query = query.gt('created_at', clearedAt);
    }

    const { data, error } = await query.order('created_at', { ascending: false });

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

  async listCallHistory(currentUserId?: string, limit = 80): Promise<Message[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('messages')
      .select('*, sender:profiles!messages_sender_id_fkey(*)')
      .is('deleted_at', null)
      .like('content', '[call:%')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    let rows = (data ?? []) as Message[];

    if (currentUserId && rows.length > 0) {
      const { data: hiddenRows, error: hiddenError } = await supabase
        .from('message_deletions')
        .select('message_id')
        .eq('user_id', currentUserId)
        .in(
          'message_id',
          rows.map((r) => r.id)
        );
      if (!hiddenError && hiddenRows && hiddenRows.length > 0) {
        const hiddenIds = new Set(hiddenRows.map((r) => r.message_id as string));
        rows = rows.filter((r) => !hiddenIds.has(r.id));
      }
    }

    return rows;
  },

  async deleteCallLogRecords(messageIds: string[], userId: string): Promise<void> {
    if (messageIds.length === 0) return;
    const supabase = getSupabaseClient();
    const rows = messageIds.map((message_id) => ({
      message_id,
      user_id: userId,
      deleted_at: new Date().toISOString(),
    }));
    const { error } = await supabase
      .from('message_deletions')
      .upsert(rows, { onConflict: 'message_id,user_id', ignoreDuplicates: true });
    if (error) throw error;
  },
};
