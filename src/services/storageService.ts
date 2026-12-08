import { getSupabaseClient } from '../lib/supabase';

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']);

function resolveImageMime(file: File): string | null {
  if (file.type && file.type.startsWith('image/')) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!IMAGE_EXTENSIONS.has(ext)) return null;
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return `image/${ext}`;
}

export const storageService = {
  validateFile(file: File, imagesOnly = false) {
    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new Error('File size must be 15 MB or less.');
    }
    if (imagesOnly && !resolveImageMime(file)) {
      throw new Error('Please select a valid image file (PNG, JPG, WEBP, GIF, or AVIF).');
    }
  },

  async uploadAvatar(userIdOrGroupId: string, file: File): Promise<string> {
    this.validateFile(file, true);
    const supabase = getSupabaseClient();
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const contentType = resolveImageMime(file) ?? 'image/jpeg';
    const path = `${userIdOrGroupId}/${Date.now()}.${ext}`;

    const { error } = await supabase.storage
      .from('avatars')
      .upload(path, file, { upsert: true, contentType });

    if (error) throw error;

    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    return data.publicUrl;
  },

  async uploadChatAttachment(params: {
    conversationId: string;
    messageId: string;
    file: File;
  }): Promise<{ storagePath: string; signedUrl: string }> {
    this.validateFile(params.file, false);
    const supabase = getSupabaseClient();
    const safeName = params.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${params.conversationId}/${params.messageId}_${safeName}`;

    const { error } = await supabase.storage
      .from('chat-attachments')
      .upload(storagePath, params.file, {
        upsert: false,
        contentType: params.file.type || 'application/octet-stream',
      });

    if (error) throw error;

    const signedUrl = await this.getAttachmentSignedUrl(storagePath);
    return { storagePath, signedUrl };
  },

  async getAttachmentSignedUrl(storagePath: string): Promise<string> {
    const cached = signedUrlCache.get(storagePath);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return cached.url;
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from('chat-attachments')
      .createSignedUrl(storagePath, 3600);

    if (error || !data?.signedUrl) {
      return '';
    }

    signedUrlCache.set(storagePath, {
      url: data.signedUrl,
      expiresAt: Date.now() + 3600 * 1000,
    });
    return data.signedUrl;
  },

  async downloadAttachment(storagePath: string, fileName: string) {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from('chat-attachments')
      .download(storagePath);
    if (error || !data) throw error ?? new Error('Download failed.');

    const blobUrl = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  },
};
