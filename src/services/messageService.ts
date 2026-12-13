import { getSupabaseClient } from '../lib/supabase';
import { storageService } from './storageService';
import { encodePollMessageMarker } from '../utils/pollHelpers';
import type {
  Attachment,
  Message,
  MessageReaction,
  MessageType,
  PinnedMessage,
  Poll,
  PollOption,
  PollVote,
} from '../types/chat';

function isMissingRelationOrColumnError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  const msg = ((error as { message?: string })?.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the')
  );
}

async function fetchPollsForMessageIds(messageIds: string[]): Promise<Map<string, Poll>> {
  const map = new Map<string, Poll>();
  if (messageIds.length === 0) return map;

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from('polls')
    .select(
      `
      *,
      options:poll_options(*),
      votes:poll_votes(*, voter:profiles!poll_votes_user_id_fkey(*))
    `
    )
    .in('message_id', messageIds);

  if (error) {
    if (!isMissingRelationOrColumnError(error)) {
      console.error('Failed to fetch polls:', error);
    }
    return map;
  }

  for (const row of (data ?? []) as Array<
    Omit<Poll, 'options' | 'votes'> & {
      options?: PollOption[];
      votes?: PollVote[];
    }
  >) {
    const sortedOptions = [...(row.options ?? [])].sort(
      (a, b) => a.position - b.position
    );
    map.set(row.message_id, {
      ...row,
      options: sortedOptions,
      votes: row.votes ?? [],
    });
  }
  return map;
}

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

    // Hydrate reply_to references, polls, and sign attachment URLs
    const pollMap = await fetchPollsForMessageIds(rawMessages.map((m) => m.id));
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
          poll: pollMap.get(msg.id) ?? null,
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
    const pollMap = await fetchPollsForMessageIds([msg.id]);
    msg.poll = pollMap.get(msg.id) ?? null;
    return msg;
  },

  async sendMessage(params: {
    id: string;
    clientId?: string;
    conversationId: string;
    senderId: string;
    content: string;
    messageType: MessageType;
    replyToId?: string | null;
    file?: File | null;
    isForwarded?: boolean;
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

    const basePayload: Record<string, unknown> = {
      id: params.id,
      conversation_id: params.conversationId,
      sender_id: params.senderId,
      reply_to_id: params.replyToId ?? null,
      content: params.content,
      message_type: params.messageType,
    };
    if (params.clientId) {
      basePayload.client_id = params.clientId;
    }
    if (params.isForwarded) {
      basePayload.is_forwarded = true;
    }

    let { data: inserted, error } = await supabase
      .from('messages')
      .insert(basePayload)
      .select('*, sender:profiles!messages_sender_id_fkey(*)')
      .single();

    if (error && isMissingRelationOrColumnError(error)) {
      delete basePayload.is_forwarded;
      delete basePayload.client_id;
      const retry = await supabase
        .from('messages')
        .insert(basePayload)
        .select('*, sender:profiles!messages_sender_id_fkey(*)')
        .single();
      inserted = retry.data;
      error = retry.error;
    }

    // Idempotent retry: if this message ID / client_id was already persisted, fetch it cleanly
    if (error && (error as { code?: string }).code === '23505') {
      const existing = await this.fetchMessageById(params.id);
      if (existing) return existing;
    }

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

    // Prefer server-authoritative RPC (uses server now() and preserves original delivered_at)
    const { error: rpcError } = await supabase.rpc('mark_messages_read', {
      p_conversation_id: conversationId,
      p_message_ids: messageIds.length > 0 ? messageIds : null,
    });

    if (!rpcError) return;

    const rpcCode = (rpcError as { code?: string }).code;
    if (rpcCode !== 'PGRST202' && rpcCode !== '42883') {
      throw rpcError;
    }

    // Legacy fallback if migration 002 hasn't been applied yet
    const now = new Date().toISOString();
    const { error: memberErr } = await supabase
      .from('conversation_members')
      .update({ last_read_at: now })
      .eq('conversation_id', conversationId)
      .eq('user_id', userId);
    if (memberErr) throw memberErr;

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

  // PINNED MESSAGES
  async listPinnedMessages(conversationId: string): Promise<PinnedMessage[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('pinned_messages')
      .select(
        `
        *,
        pinned_by_profile:profiles!pinned_messages_pinned_by_fkey(*),
        message:messages!pinned_messages_message_id_fkey(
          *,
          sender:profiles!messages_sender_id_fkey(*)
        )
      `
      )
      .eq('conversation_id', conversationId)
      .order('pinned_at', { ascending: false });

    if (error) {
      if (isMissingRelationOrColumnError(error)) return [];
      throw error;
    }

    return ((data ?? []) as PinnedMessage[]).filter(
      (row) => row.message && !row.message.deleted_at
    );
  },

  async pinMessage(
    conversationId: string,
    messageId: string,
    userId: string
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from('pinned_messages').upsert(
      {
        conversation_id: conversationId,
        message_id: messageId,
        pinned_by: userId,
        pinned_at: new Date().toISOString(),
      },
      { onConflict: 'conversation_id,message_id' }
    );
    if (error) throw error;
  },

  async unpinMessage(conversationId: string, messageId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('pinned_messages')
      .delete()
      .eq('conversation_id', conversationId)
      .eq('message_id', messageId);
    if (error) throw error;
  },

  // POLLS & VOTING
  async createPollMessage(params: {
    id?: string;
    conversationId: string;
    senderId: string;
    question: string;
    options: string[];
    allowMultiple: boolean;
    replyToId?: string | null;
    isForwarded?: boolean;
  }): Promise<Message> {
    const supabase = getSupabaseClient();
    const cleanQuestion = params.question.trim();
    const cleanOptions = params.options.map((o) => o.trim()).filter(Boolean);
    if (!cleanQuestion) throw new Error('Poll question is required.');
    if (cleanOptions.length < 2) {
      throw new Error('Please provide at least 2 poll options.');
    }

    const messageId = params.id ?? crypto.randomUUID();
    const marker = encodePollMessageMarker(cleanQuestion);

    const savedMessage = await this.sendMessage({
      id: messageId,
      conversationId: params.conversationId,
      senderId: params.senderId,
      content: marker,
      messageType: 'text',
      replyToId: params.replyToId ?? null,
      isForwarded: params.isForwarded,
    });

    const { data: pollRow, error: pollError } = await supabase
      .from('polls')
      .insert({
        message_id: messageId,
        conversation_id: params.conversationId,
        created_by: params.senderId,
        question: cleanQuestion,
        allow_multiple: params.allowMultiple,
      })
      .select('*')
      .single();

    if (pollError) {
      await supabase.from('messages').delete().eq('id', messageId);
      throw pollError;
    }

    const optionRows = cleanOptions.map((label, position) => ({
      poll_id: pollRow.id as string,
      label,
      position,
    }));

    const { data: insertedOptions, error: optError } = await supabase
      .from('poll_options')
      .insert(optionRows)
      .select('*');

    if (optError) {
      await supabase.from('messages').delete().eq('id', messageId);
      throw optError;
    }

    const sortedOptions = ((insertedOptions ?? []) as PollOption[]).sort(
      (a, b) => a.position - b.position
    );

    return {
      ...savedMessage,
      poll: {
        ...(pollRow as Omit<Poll, 'options' | 'votes'>),
        options: sortedOptions,
        votes: [],
      },
    };
  },

  async votePoll(params: {
    pollId: string;
    optionId: string;
    userId: string;
    allowMultiple: boolean;
    alreadyVoted: boolean;
  }): Promise<PollVote | null> {
    const supabase = getSupabaseClient();

    if (params.alreadyVoted) {
      const { error } = await supabase
        .from('poll_votes')
        .delete()
        .eq('poll_id', params.pollId)
        .eq('option_id', params.optionId)
        .eq('user_id', params.userId);
      if (error) throw error;
      return null;
    }

    if (!params.allowMultiple) {
      const { error: clearErr } = await supabase
        .from('poll_votes')
        .delete()
        .eq('poll_id', params.pollId)
        .eq('user_id', params.userId);
      if (clearErr) throw clearErr;
    }

    const { data, error } = await supabase
      .from('poll_votes')
      .insert({
        poll_id: params.pollId,
        option_id: params.optionId,
        user_id: params.userId,
      })
      .select('*, voter:profiles!poll_votes_user_id_fkey(*)')
      .single();

    if (error) throw error;
    return data as PollVote;
  },

  async closePoll(pollId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('polls')
      .update({ is_closed: true })
      .eq('id', pollId);
    if (error) throw error;
  },

  // FORWARD MESSAGE TO ONE OR MORE CONVERSATIONS
  async forwardMessage(params: {
    sourceMessage: Message;
    targetConversationIds: string[];
    senderId: string;
    showForwardedLabel?: boolean;
  }): Promise<Message[]> {
    const supabase = getSupabaseClient();
    const { sourceMessage, targetConversationIds, senderId } = params;
    const isForwarded = params.showForwardedLabel ?? true;
    const results: Message[] = [];

    // Pre-download attachment once if source message has media/document/voice
    let cachedFile: File | null = null;
    const firstAtt = sourceMessage.attachments?.[0];
    if (firstAtt) {
      const { data: blob, error: dlError } = await supabase.storage
        .from('chat-attachments')
        .download(firstAtt.storage_path);
      if (dlError || !blob) {
        throw dlError ?? new Error('Unable to access source attachment to forward.');
      }
      cachedFile = new File([blob], firstAtt.file_name, {
        type: firstAtt.mime_type || blob.type || 'application/octet-stream',
        lastModified: Date.now(),
      });
    }

    for (const conversationId of targetConversationIds) {
      if (sourceMessage.poll) {
        const forwardedPollMsg = await this.createPollMessage({
          conversationId,
          senderId,
          question: sourceMessage.poll.question,
          options: sourceMessage.poll.options.map((o) => o.label),
          allowMultiple: sourceMessage.poll.allow_multiple,
          isForwarded,
        });
        results.push(forwardedPollMsg);
      } else {
        const messageType: MessageType = cachedFile
          ? cachedFile.type.startsWith('image/')
            ? 'image'
            : 'document'
          : 'text';
        const forwardedMsg = await this.sendMessage({
          id: crypto.randomUUID(),
          conversationId,
          senderId,
          content: sourceMessage.content,
          messageType,
          file: cachedFile,
          isForwarded,
        });
        results.push(forwardedMsg);
      }
    }

    return results;
  },
};
