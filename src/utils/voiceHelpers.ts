import type { Attachment } from '../types/chat';

const VOICE_MARKER_REGEX = /^\[voice(?::(\d+))?\]$/;
const AUDIO_EXT_REGEX = /\.(webm|m4a|mp3|ogg|opus|wav|aac)$/i;

export function encodeVoiceMessageMarker(durationSeconds: number): string {
  const secs = Math.max(0, Math.round(durationSeconds));
  return `[voice:${secs}]`;
}

export function parseVoiceMessageMarker(
  content: string | null | undefined
): { durationSeconds: number } | null {
  if (!content) return null;
  const match = VOICE_MARKER_REGEX.exec(content.trim());
  if (!match) return null;
  return {
    durationSeconds: match[1] ? Number.parseInt(match[1], 10) : 0,
  };
}

export function formatVoiceDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function isAudioAttachment(
  att: Pick<Attachment, 'mime_type' | 'file_name'>
): boolean {
  const mime = (att.mime_type || '').toLowerCase();
  if (mime.startsWith('audio/')) return true;
  if (att.file_name.toLowerCase().startsWith('voice-note-')) return true;
  if (!mime.startsWith('video/') && AUDIO_EXT_REGEX.test(att.file_name)) {
    return true;
  }
  return false;
}

export function parseDurationFromFileName(fileName: string): number {
  const match = fileName.match(/voice-note-(\d+)s/i);
  return match?.[1] ? Number.parseInt(match[1], 10) : 0;
}

export function pickSupportedAudioMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'audio/webm', ext: 'webm' };
  }
  const candidates: Array<{ mimeType: string; ext: string }> = [
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/mp4', ext: 'm4a' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
  ];
  for (const c of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === 'function' &&
      MediaRecorder.isTypeSupported(c.mimeType)
    ) {
      return c;
    }
  }
  return { mimeType: '', ext: 'webm' };
}
