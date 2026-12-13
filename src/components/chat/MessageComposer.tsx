import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  FileText,
  Image as ImageIcon,
  Mic,
  Paperclip,
  Pause,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { formatFileSize } from '../../utils/formatters';
import { formatCallLogPreview } from '../../utils/callHelpers';
import {
  encodeVoiceMessageMarker,
  formatVoiceDuration,
  pickSupportedAudioMime,
} from '../../utils/voiceHelpers';
import { CameraCaptureModal } from '../modals/CameraCaptureModal';
import type { Message } from '../../types/chat';

const WAVEFORM_BARS = 22;
const MAX_VOICE_SECONDS = 300; // 5 minutes max per voice note

const COMPOSER_EMOJIS = [
  '😊', '😂', '❤️', '👍', '🙏', '🎉', '✨', '🌿',
  '☕', '📌', '✅', '👏', '🤔', '😅', '🔥', '💯',
];

interface MessageComposerProps {
  replyingTo: Message | null;
  onCancelReply: () => void;
  enterToSend: boolean;
  sending: boolean;
  allowAttachments?: boolean;
  placeholder?: string;
  submitLabel?: string;
  onTyping: () => void;
  onSend: (params: { content: string; file: File | null }) => Promise<void>;
}

export const MessageComposer: React.FC<MessageComposerProps> = ({
  replyingTo,
  onCancelReply,
  enterToSend,
  sending,
  allowAttachments = true,
  placeholder = 'Write a message...',
  submitLabel = 'Send',
  onTyping,
  onSend,
}) => {
  const [content, setContent] = useState('');
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  // Voice recording state
  const [recordingState, setRecordingState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [waveformLevels, setWaveformLevels] = useState<number[]>(() =>
    Array.from({ length: WAVEFORM_BARS }, () => 18)
  );
  const [recordError, setRecordError] = useState<string | null>(null);
  const [sendingVoice, setSendingVoice] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordActionRef = useRef<'discard' | 'send'>('discard');
  const chosenMimeRef = useRef<{ mimeType: string; ext: string }>({
    mimeType: 'audio/webm',
    ext: 'webm',
  });
  const elapsedMsRef = useRef(0);
  const segmentStartRef = useRef<number | null>(null);
  const pendingDurationRef = useRef(1);
  const recordingStateRef = useRef<'idle' | 'recording' | 'paused'>('idle');
  const timerIntervalRef = useRef<number | null>(null);
  const meterIntervalRef = useRef<number | null>(null);
  const onSendRef = useRef(onSend);

  useEffect(() => {
    onSendRef.current = onSend;
  }, [onSend]);

  useEffect(() => {
    recordingStateRef.current = recordingState;
  }, [recordingState]);

  const stopRecordingResources = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (meterIntervalRef.current !== null) {
      window.clearInterval(meterIntervalRef.current);
      meterIntervalRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  }, []);

  // Release mic if composer unmounts mid-recording
  useEffect(() => {
    return () => {
      recordActionRef.current = 'discard';
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.stop();
        } catch {
          // ignore
        }
      }
      stopRecordingResources();
    };
  }, [stopRecordingResources]);

  const computeCurrentElapsedMs = () => {
    const activeDelta =
      recordingStateRef.current === 'recording' && segmentStartRef.current !== null
        ? Date.now() - segmentStartRef.current
        : 0;
    return elapsedMsRef.current + activeDelta;
  };

  const finalizeAndSendRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state === 'inactive') return;
    const totalMs = computeCurrentElapsedMs();
    pendingDurationRef.current = Math.max(1, Math.round(totalMs / 1000));
    recordActionRef.current = 'send';
    setSendingVoice(true);
    try {
      rec.stop();
    } catch {
      stopRecordingResources();
      setRecordingState('idle');
      setSendingVoice(false);
    }
  }, [stopRecordingResources]);

  const startVoiceRecording = async () => {
    setRecordError(null);
    setShowEmojiPicker(false);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setRecordError('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const picked = pickSupportedAudioMime();
      chosenMimeRef.current = picked;
      const recorder = picked.mimeType
        ? new MediaRecorder(stream, { mimeType: picked.mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      recordActionRef.current = 'discard';
      elapsedMsRef.current = 0;
      segmentStartRef.current = Date.now();
      setRecordSeconds(0);
      setWaveformLevels(Array.from({ length: WAVEFORM_BARS }, () => 18));

      // Live audio level meter (best-effort; recording still works if blocked)
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
        }
      } catch {
        // Ignore AudioContext restriction
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const action = recordActionRef.current;
        const durationSec = pendingDurationRef.current;
        const chunks = chunksRef.current;
        const rawMime =
          chosenMimeRef.current.mimeType || recorder.mimeType || 'audio/webm';
        const baseMime = rawMime.split(';')[0] || 'audio/webm';
        const ext = baseMime.includes('mp4')
          ? 'm4a'
          : baseMime.includes('ogg')
            ? 'ogg'
            : chosenMimeRef.current.ext || 'webm';

        chunksRef.current = [];
        mediaRecorderRef.current = null;
        stopRecordingResources();
        setRecordingState('idle');
        setRecordSeconds(0);

        if (action !== 'send') {
          setSendingVoice(false);
          return;
        }

        const blob = new Blob(chunks, { type: baseMime });
        if (blob.size === 0) {
          setRecordError('Recording was too short. Please try again.');
          setSendingVoice(false);
          return;
        }

        const file = new File([blob], `voice-note-${durationSec}s.${ext}`, {
          type: baseMime,
          lastModified: Date.now(),
        });

        try {
          await onSendRef.current({
            content: encodeVoiceMessageMarker(durationSec),
            file,
          });
        } finally {
          setSendingVoice(false);
        }
      };

      recorder.start(250);
      setRecordingState('recording');

      timerIntervalRef.current = window.setInterval(() => {
        const totalSec = Math.floor(computeCurrentElapsedMs() / 1000);
        setRecordSeconds(totalSec);
        if (totalSec >= MAX_VOICE_SECONDS) {
          finalizeAndSendRecording();
        }
      }, 250);

      meterIntervalRef.current = window.setInterval(() => {
        if (recordingStateRef.current !== 'recording') return;
        const analyser = analyserRef.current;
        let level = 24;
        if (analyser) {
          const buf = new Uint8Array(analyser.fftSize);
          analyser.getByteTimeDomainData(buf);
          let sumSq = 0;
          for (let i = 0; i < buf.length; i += 1) {
            const v = (buf[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / buf.length);
          level = Math.max(16, Math.min(100, Math.round(16 + rms * 320)));
        } else {
          level = 22 + Math.floor(Math.random() * 45);
        }
        setWaveformLevels((prev) => [...prev.slice(1), level]);
      }, 90);
    } catch (err: unknown) {
      stopRecordingResources();
      setRecordingState('idle');
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission denied. Please allow mic access in your browser.'
          : err instanceof Error
            ? err.message
            : 'Unable to access microphone.';
      setRecordError(msg);
    }
  };

  const cancelVoiceRecording = () => {
    recordActionRef.current = 'discard';
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        stopRecordingResources();
        setRecordingState('idle');
      }
    } else {
      stopRecordingResources();
      setRecordingState('idle');
    }
    setRecordSeconds(0);
    setRecordError(null);
  };

  const togglePauseRecording = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (
      recordingState === 'recording' &&
      typeof rec.pause === 'function' &&
      rec.state === 'recording'
    ) {
      if (segmentStartRef.current !== null) {
        elapsedMsRef.current += Date.now() - segmentStartRef.current;
        segmentStartRef.current = null;
      }
      rec.pause();
      setRecordingState('paused');
    } else if (
      recordingState === 'paused' &&
      typeof rec.resume === 'function' &&
      rec.state === 'paused'
    ) {
      segmentStartRef.current = Date.now();
      rec.resume();
      setRecordingState('recording');
    }
  };

  useEffect(() => {
    if (!showEmojiPicker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowEmojiPicker(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showEmojiPicker]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '40px';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [content]);

  useEffect(() => {
    if (!stagedFile || !stagedFile.type.startsWith('image/')) {
      setStagedPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(stagedFile);
    setStagedPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [stagedFile]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setStagedFile(file);
    }
    e.target.value = '';
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = content.trim();
    if (!trimmed && !stagedFile) return;

    const currentText = trimmed;
    const currentFile = stagedFile;
    setContent('');
    setStagedFile(null);
    setShowEmojiPicker(false);

    await onSend({ content: currentText, file: currentFile });
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (enterToSend && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div className="border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-2.5 sm:px-4 pt-2.5 sm:py-3 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
      {/* Reply Preview */}
      {replyingTo && (
        <div className="mb-2.5 flex items-center justify-between gap-3 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs">
          <div className="min-w-0">
            <p className="font-semibold text-[var(--cf-accent)]">
              Replying to {replyingTo.sender?.full_name || 'message'}
            </p>
            <p className="mt-0.5 truncate text-[var(--cf-muted)]">
              {replyingTo.deleted_at
                ? 'Message deleted'
                : formatCallLogPreview(replyingTo.content) ||
                  replyingTo.content ||
                  'Attachment'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Staged Attachment Preview */}
      {stagedFile && (
        <div className="mb-2.5 flex items-center justify-between gap-3 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2">
          <div className="flex min-w-0 items-center gap-3">
            {stagedPreviewUrl ? (
              <img
                src={stagedPreviewUrl}
                alt={stagedFile.name}
                className="h-10 w-10 rounded object-cover border border-[var(--cf-border)]"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded bg-[var(--cf-surface)] text-[var(--cf-accent)]">
                <FileText className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[var(--cf-ink)]">
                {stagedFile.name}
              </p>
              <p className="tabular-nums text-[11px] text-[var(--cf-muted)]">
                {formatFileSize(stagedFile.size)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStagedFile(null)}
            aria-label="Remove attachment"
            className="rounded p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Voice Recording Error */}
      {recordError && (
        <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-[var(--cf-danger)]/35 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]">
          <span className="min-w-0 truncate">{recordError}</span>
          <button
            type="button"
            onClick={() => setRecordError(null)}
            aria-label="Dismiss error"
            className="rounded p-0.5 hover:bg-black/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Composer Row OR Active Voice Recorder Bar */}
      {recordingState !== 'idle' ? (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cancelVoiceRecording}
            disabled={sendingVoice}
            aria-label="Cancel voice message"
            title="Cancel"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--cf-danger)] hover:bg-[var(--cf-danger-bg)] transition-colors disabled:opacity-50"
          >
            <Trash2 className="h-4.5 w-4.5" />
          </button>

          <div className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                recordingState === 'recording'
                  ? 'bg-[#EF4444] animate-pulse'
                  : 'bg-[#F59E0B]'
              }`}
            />
            <span className="shrink-0 text-xs font-semibold tabular-nums text-[var(--cf-ink)]">
              {formatVoiceDuration(recordSeconds)}
            </span>

            <div
              aria-hidden="true"
              className="flex h-6 min-w-0 flex-1 items-center gap-[2.5px] overflow-hidden"
            >
              {waveformLevels.map((lvl, idx) => (
                <span
                  key={idx}
                  style={{ height: `${lvl}%` }}
                  className={`flex-1 rounded-full transition-[height] duration-75 ${
                    recordingState === 'recording'
                      ? 'bg-[var(--cf-accent)]'
                      : 'bg-[var(--cf-muted)]/50'
                  }`}
                />
              ))}
            </div>

            <span className="hidden sm:inline shrink-0 text-[11px] text-[var(--cf-muted)]">
              {recordingState === 'paused' ? 'Paused' : 'Recording'}
            </span>
          </div>

          <button
            type="button"
            onClick={togglePauseRecording}
            disabled={sendingVoice}
            aria-label={recordingState === 'paused' ? 'Resume recording' : 'Pause recording'}
            title={recordingState === 'paused' ? 'Resume' : 'Pause'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors disabled:opacity-50"
          >
            {recordingState === 'paused' ? (
              <Mic className="h-4 w-4 text-[#EF4444]" />
            ) : (
              <Pause className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={finalizeAndSendRecording}
            disabled={sendingVoice}
            aria-label="Send voice message"
            title="Send voice message"
            className="flex h-10 w-10 sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] sm:px-4 text-sm font-medium text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">
              {sendingVoice ? 'Sending...' : 'Send'}
            </span>
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="relative flex items-end gap-2">
          <div className="relative flex items-center gap-1 pb-1">
            <button
              type="button"
              onClick={() => setShowEmojiPicker((prev) => !prev)}
              aria-label="Insert emoji"
              title="Emoji"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
            >
              <Smile className="h-4.5 w-4.5" />
            </button>

            {allowAttachments && (
              <>
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  aria-label="Open camera"
                  title="Take photo or video"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
                >
                  <Camera className="h-4.5 w-4.5" />
                </button>

                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  aria-label="Attach image"
                  title="Attach image"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
                >
                  <ImageIcon className="h-4.5 w-4.5" />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Attach document"
                  title="Attach document"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
                >
                  <Paperclip className="h-4.5 w-4.5" />
                </button>

                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFilePick}
                  className="hidden"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.zip,.md"
                  onChange={handleFilePick}
                  className="hidden"
                />
              </>
            )}

            {showEmojiPicker && (
              <div className="absolute bottom-12 left-0 z-30 grid w-56 max-w-[calc(100vw-2rem)] grid-cols-8 gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-2 shadow-sm">
                {COMPOSER_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      setContent((prev) => prev + emoji);
                      textareaRef.current?.focus();
                    }}
                    className="rounded p-1 text-base hover:bg-[var(--cf-surface)]"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          <textarea
            ref={textareaRef}
            rows={1}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              onTyping();
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label="Message text"
            className="max-h-32 min-h-[40px] min-w-0 flex-1 resize-none rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 sm:px-3.5 py-2 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
          />

          {!content.trim() && !stagedFile && allowAttachments ? (
            <button
              type="button"
              disabled={sending || sendingVoice}
              onClick={() => void startVoiceRecording()}
              aria-label="Record voice message"
              title="Record voice message"
              className="flex h-10 w-10 sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] sm:px-4 text-sm font-medium text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cf-accent)] disabled:opacity-50"
            >
              <Mic className="h-4 w-4" />
              <span className="hidden sm:inline">Voice</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={sending || (!content.trim() && !stagedFile)}
              aria-label={submitLabel}
              className="flex h-10 w-10 sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--cf-accent)] sm:px-4 text-sm font-medium text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cf-accent)] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">{submitLabel}</span>
            </button>
          )}
        </form>
      )}

      {allowAttachments && (
        <CameraCaptureModal
          open={cameraOpen}
          onClose={() => setCameraOpen(false)}
          onCaptureSend={async ({ file, caption }) => {
            await onSend({ content: caption, file });
          }}
        />
      )}
    </div>
  );
};
