import { getSupabaseClient } from '../lib/supabase';

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();
const inFlightSignedUrls = new Map<string, Promise<string>>();

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
]);
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']);

function resolveImageMime(file: File): string | null {
  if (file.type && ALLOWED_IMAGE_MIMES.has(file.type.toLowerCase())) {
    return file.type.toLowerCase();
  }
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!IMAGE_EXTENSIONS.has(ext)) return null;
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return `image/${ext}`;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

async function downsizeImageFile(
  file: File,
  options: { maxDimension: number; quality: number }
): Promise<File> {
  const mime = resolveImageMime(file);
  if (!mime || mime === 'image/gif' || typeof document === 'undefined') {
    return file;
  }

  try {
    const img = await loadImageElement(file);
    const { naturalWidth: width, naturalHeight: height } = img;
    if (!width || !height) return file;

    const longest = Math.max(width, height);
    const scale = longest > options.maxDimension ? options.maxDimension / longest : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP for transparent/PNG images and JPEG for photos
    const outputMime =
      mime === 'image/png' || mime === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, outputMime, options.quality)
    );

    if (!blob) return file;
    // Keep original if dimensions didn't shrink and compressed output isn't smaller
    if (scale === 1 && blob.size >= file.size) {
      return file;
    }

    const finalMime = blob.type || outputMime;
    const nextExt = finalMime === 'image/webp' ? 'webp' : 'jpg';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([blob], `${baseName}.${nextExt}`, {
      type: finalMime,
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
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
    const processed = await downsizeImageFile(file, {
      maxDimension: 512,
      quality: 0.82,
    });
    const supabase = getSupabaseClient();
    const ext = processed.name.split('.').pop()?.toLowerCase() || 'jpg';
    const contentType = resolveImageMime(processed) ?? 'image/jpeg';
    const path = `${userIdOrGroupId}/${Date.now()}.${ext}`;

    const { error } = await supabase.storage
      .from('avatars')
      .upload(path, processed, { upsert: true, contentType });

    if (error) throw error;

    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    return data.publicUrl;
  },

  async uploadWallpaper(userId: string, file: File): Promise<string> {
    this.validateFile(file, true);
    const processed = await downsizeImageFile(file, {
      maxDimension: 1600,
      quality: 0.82,
    });
    const supabase = getSupabaseClient();
    const ext = processed.name.split('.').pop()?.toLowerCase() || 'jpg';
    const contentType = resolveImageMime(processed) ?? 'image/jpeg';
    const path = `${userId}/wallpaper_${Date.now()}.${ext}`;

    const { error } = await supabase.storage
      .from('avatars')
      .upload(path, processed, { upsert: true, contentType });

    if (error) throw error;

    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    return data.publicUrl;
  },

  async uploadStatusImage(userId: string, file: File): Promise<string> {
    this.validateFile(file, true);
    const processed = await downsizeImageFile(file, {
      maxDimension: 1280,
      quality: 0.82,
    });
    const supabase = getSupabaseClient();
    const ext = processed.name.split('.').pop()?.toLowerCase() || 'jpg';
    const contentType = resolveImageMime(processed) ?? 'image/jpeg';
    const path = `${userId}/status_${Date.now()}.${ext}`;

    const { error } = await supabase.storage
      .from('avatars')
      .upload(path, processed, { upsert: true, contentType });

    if (error) throw error;

    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    return data.publicUrl;
  },

  async uploadChatAttachment(params: {
    conversationId: string;
    messageId: string;
    file: File;
  }): Promise<{
    storagePath: string;
    signedUrl: string;
    fileName: string;
    fileSize: number;
    mimeType: string;
  }> {
    this.validateFile(params.file, false);
    const isImage = Boolean(resolveImageMime(params.file));
    const processed = isImage
      ? await downsizeImageFile(params.file, {
          maxDimension: 1280,
          quality: 0.8,
        })
      : params.file;

    const supabase = getSupabaseClient();
    const safeName = processed.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${params.conversationId}/${params.messageId}_${safeName}`;
    const mimeType = processed.type || 'application/octet-stream';

    const { error } = await supabase.storage
      .from('chat-attachments')
      .upload(storagePath, processed, {
        upsert: false,
        contentType: mimeType,
      });

    if (error) throw error;

    const signedUrl = await this.getAttachmentSignedUrl(storagePath);
    return {
      storagePath,
      signedUrl,
      fileName: processed.name,
      fileSize: processed.size,
      mimeType,
    };
  },

  async getAttachmentSignedUrl(storagePath: string): Promise<string> {
    const cached = signedUrlCache.get(storagePath);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return cached.url;
    }

    const pending = inFlightSignedUrls.get(storagePath);
    if (pending) return pending;

    const promise = (async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.storage
        .from('chat-attachments')
        .createSignedUrl(storagePath, 3600);

      if (error || !data?.signedUrl) {
        if (error) console.error('Failed to sign attachment URL:', error);
        return '';
      }

      signedUrlCache.set(storagePath, {
        url: data.signedUrl,
        expiresAt: Date.now() + 3600 * 1000,
      });
      return data.signedUrl;
    })().finally(() => {
      inFlightSignedUrls.delete(storagePath);
    });

    inFlightSignedUrls.set(storagePath, promise);
    return promise;
  },

  async deleteAttachment(storagePath: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.storage
      .from('chat-attachments')
      .remove([storagePath]);
    if (error) {
      console.error('Failed to delete attachment from storage:', error);
    } else {
      signedUrlCache.delete(storagePath);
    }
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
