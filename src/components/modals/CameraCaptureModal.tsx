import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, RotateCcw, Send, Video, X } from 'lucide-react';

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCaptureSend: (params: { file: File; caption: string }) => Promise<void> | void;
  photoOnly?: boolean;
  confirmLabel?: string;
}

const MAX_RECORD_SECONDS = 30;
const HOLD_THRESHOLD_MS = 260;

function pickSupportedVideoMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
    return undefined;
  }
  const candidates = [
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function formatRecTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  open,
  onClose,
  onCaptureSend,
  photoOnly = false,
  confirmLabel = 'Send',
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const holdTimerRef = useRef<number | null>(null);
  const recIntervalRef = useRef<number | null>(null);
  const recStartMsRef = useRef<number>(0);
  const pointerPressedRef = useRef<boolean>(false);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>(
    photoOnly ? 'user' : 'environment'
  );
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedMs, setRecordElapsedMs] = useState(0);

  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedKind, setCapturedKind] = useState<'image' | 'video'>('image');
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [sending, setSending] = useState(false);

  const clearTimers = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (recIntervalRef.current !== null) {
      window.clearInterval(recIntervalRef.current);
      recIntervalRef.current = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    clearTimers();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore recorder stop errors during teardown
      }
    }
    mediaRecorderRef.current = null;
    recordedChunksRef.current = [];
    setIsRecording(false);
    setRecordElapsedMs(0);

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [clearTimers]);

  const startCamera = useCallback(
    async (preferredFacing: 'user' | 'environment') => {
      const hadStream = Boolean(streamRef.current);
      stopCamera();
      setCameraError(null);
      setStarting(true);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Camera access requires a secure HTTPS connection and browser permission.'
        );
        setStarting(false);
        return;
      }

      // Give Android Camera2 HAL a brief moment to release the previous lens on flip
      if (hadStream) {
        await new Promise<void>((r) => window.setTimeout(r, 220));
      }

      const tryAcquire = async (
        videoConstraint: MediaTrackConstraints | true,
        withAudio: boolean
      ): Promise<MediaStream | null> => {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: videoConstraint,
            audio: withAudio,
          });
        } catch {
          return null;
        }
      };

      try {
        const exactVideo: MediaTrackConstraints = {
          facingMode: { exact: preferredFacing },
        };
        const idealVideo: MediaTrackConstraints = {
          facingMode: preferredFacing,
        };

        const stream = photoOnly
          ? (await tryAcquire(exactVideo, false)) ??
            (await tryAcquire(idealVideo, false)) ??
            (await tryAcquire(true, false))
          : (await tryAcquire(exactVideo, true)) ??
            (await tryAcquire(exactVideo, false)) ??
            (await tryAcquire(idealVideo, true)) ??
            (await tryAcquire(idealVideo, false)) ??
            (await tryAcquire(true, true)) ??
            (await tryAcquire(true, false));

        if (!stream) {
          throw new Error('Camera unavailable');
        }

        const detected = stream.getVideoTracks()[0]?.getSettings?.().facingMode;
        if (detected === 'user' || detected === 'environment') {
          setFacingMode(detected);
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch {
        setCameraError(
          'Camera permission was denied or no camera was detected on this device.'
        );
      } finally {
        setStarting(false);
      }
    },
    [stopCamera, photoOnly]
  );

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCapturedFile(null);
      setCaption('');
      setCameraError(null);
      return;
    }
    if (!capturedFile) {
      void startCamera(facingMode);
    }
    return () => {
      stopCamera();
    };
  }, [open, capturedFile, facingMode, startCamera, stopCamera]);

  useEffect(() => {
    if (!capturedFile) {
      setCapturedPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(capturedFile);
    setCapturedPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [capturedFile]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, sending, onClose]);

  if (!open) return null;

  const handleFlipCamera = () => {
    if (isRecording || starting) return;
    setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
  };

  const snapPhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `photo_${Date.now()}.jpg`, {
          type: 'image/jpeg',
          lastModified: Date.now(),
        });
        stopCamera();
        setCapturedKind('image');
        setCapturedFile(file);
      },
      'image/jpeg',
      0.88
    );
  };

  const stopVideoRecording = () => {
    clearTimers();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        setIsRecording(false);
      }
    }
  };

  const startVideoRecording = () => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      // Fallback to photo if MediaRecorder is not supported
      snapPhoto();
      return;
    }

    const mimeType = pickSupportedVideoMime();
    recordedChunksRef.current = [];
    try {
      const options: MediaRecorderOptions = {
        videoBitsPerSecond: 1_200_000,
        audioBitsPerSecond: 96_000,
        ...(mimeType ? { mimeType } : {}),
      };
      const recorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        clearTimers();
        setIsRecording(false);
        setRecordElapsedMs(0);

        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        if (chunks.length === 0) return;

        const actualMime = recorder.mimeType || mimeType || 'video/webm';
        const isMp4 = actualMime.includes('mp4');
        const blob = new Blob(chunks, { type: actualMime });
        const file = new File(
          [blob],
          `video_${Date.now()}.${isMp4 ? 'mp4' : 'webm'}`,
          { type: actualMime, lastModified: Date.now() }
        );

        stopCamera();
        setCapturedKind('video');
        setCapturedFile(file);
      };

      recorder.start(250);
      setIsRecording(true);
      recStartMsRef.current = Date.now();
      setRecordElapsedMs(0);

      recIntervalRef.current = window.setInterval(() => {
        const elapsed = Date.now() - recStartMsRef.current;
        setRecordElapsedMs(elapsed);
        if (elapsed >= MAX_RECORD_SECONDS * 1000) {
          stopVideoRecording();
        }
      }, 100);
    } catch {
      snapPhoto();
    }
  };

  // Shutter gesture: in photoOnly mode always snap photo; otherwise tap = photo, press & hold = video
  const handleShutterPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (starting || Boolean(cameraError)) return;
    e.preventDefault();
    if (photoOnly) {
      snapPhoto();
      return;
    }
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointerPressedRef.current = true;

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (pointerPressedRef.current) {
        startVideoRecording();
      }
    }, HOLD_THRESHOLD_MS);
  };

  const handleShutterPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!pointerPressedRef.current) return;
    e.preventDefault();
    pointerPressedRef.current = false;

    if (holdTimerRef.current !== null) {
      // Released before hold threshold -> take photo!
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
      snapPhoto();
      return;
    }

    if (isRecording || mediaRecorderRef.current?.state === 'recording') {
      stopVideoRecording();
    }
  };

  const handleRetake = () => {
    setCapturedFile(null);
    setCaption('');
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!capturedFile || sending) return;
    setSending(true);
    try {
      await onCaptureSend({ file: capturedFile, caption: caption.trim() });
      setCapturedFile(null);
      setCaption('');
      onClose();
    } finally {
      setSending(false);
    }
  };

  const progressRatio = Math.min(1, recordElapsedMs / (MAX_RECORD_SECONDS * 1000));
  const ringCircumference = 2 * Math.PI * 34;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Camera"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm"
      onClick={() => {
        if (!sending && !isRecording) onClose();
      }}
    >
      <div
        className="relative flex h-[85vh] max-h-[680px] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#333D34] bg-[#141915] text-[#F5F0E5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            {capturedFile ? (
              capturedKind === 'video' ? (
                <Video className="h-4 w-4 text-[#A7C496]" />
              ) : (
                <Camera className="h-4 w-4 text-[#A7C496]" />
              )
            ) : (
              <Camera className="h-4 w-4 text-[#A7C496]" />
            )}
            <h2 className="font-serif-editorial text-base font-semibold">
              {capturedFile
                ? capturedKind === 'video'
                  ? 'Preview Video'
                  : 'Preview Photo'
                : 'Camera'}
            </h2>
          </div>

          {isRecording && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#B83B32]/90 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-white">
              <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
              <span>{formatRecTime(recordElapsedMs / 1000)}</span>
            </div>
          )}

          <button
            type="button"
            disabled={sending || isRecording}
            onClick={onClose}
            aria-label="Close camera"
            className="rounded-lg p-1.5 text-[#E9E2D0]/80 hover:bg-white/10 hover:text-white transition-colors disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Viewport */}
        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
          {capturedPreviewUrl ? (
            capturedKind === 'video' ? (
              <video
                src={capturedPreviewUrl}
                controls
                autoPlay
                loop
                playsInline
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <img
                src={capturedPreviewUrl}
                alt="Captured preview"
                className="max-h-full max-w-full object-contain"
              />
            )
          ) : cameraError ? (
            <div className="max-w-xs px-6 text-center space-y-3">
              <p className="text-sm text-[#E9E2D0]">{cameraError}</p>
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-medium text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)]"
              >
                Try Again
              </button>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${
                  facingMode === 'user' ? '-scale-x-100' : ''
                }`}
              />
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs text-[#E9E2D0]">
                  Opening camera...
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom Controls */}
        {capturedFile ? (
          <form
            onSubmit={handleSend}
            className="flex items-center gap-2 border-t border-white/10 bg-[#1B211C] px-4 py-3"
          >
            <button
              type="button"
              disabled={sending}
              onClick={handleRetake}
              title="Retake"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-[#F5F0E5] hover:bg-white/15 transition-colors disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Retake</span>
            </button>
            {photoOnly ? (
              <div className="flex-1" />
            ) : (
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Add a caption..."
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-[#F5F0E5] placeholder:text-[#A6A17F] focus:border-[#6E8462] focus:outline-none"
              />
            )}
            <button
              type="submit"
              disabled={sending}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 text-xs font-semibold text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{sending ? 'Saving...' : confirmLabel}</span>
            </button>
          </form>
        ) : (
          <div className="flex flex-col items-center gap-2 border-t border-white/10 bg-[#1B211C] px-4 py-3.5 select-none">
            <p className="text-[11px] text-[#A6A17F]">
              {photoOnly
                ? 'Tap to take a photo'
                : isRecording
                  ? 'Release to stop recording'
                  : 'Tap for photo · Hold for video'}
            </p>
            <div className="flex items-center justify-center gap-8">
              <div className="w-11" />
              <button
                type="button"
                disabled={starting || Boolean(cameraError)}
                onPointerDown={handleShutterPointerDown}
                onPointerUp={handleShutterPointerUp}
                onPointerCancel={handleShutterPointerUp}
                onContextMenu={(e) => e.preventDefault()}
                aria-label="Tap for photo or hold to record video"
                title="Tap for photo, hold for video"
                className="relative flex h-[76px] w-[76px] items-center justify-center rounded-full touch-none focus-visible:outline-2 focus-visible:outline-[#F5F0E5] disabled:opacity-40"
              >
                {/* SVG Progress Ring (fills red while holding to record video) */}
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
                  viewBox="0 0 76 76"
                >
                  <circle
                    cx="38"
                    cy="38"
                    r="34"
                    fill="none"
                    stroke="rgba(245, 240, 229, 0.35)"
                    strokeWidth="4"
                  />
                  {isRecording && (
                    <circle
                      cx="38"
                      cy="38"
                      r="34"
                      fill="none"
                      stroke="#EF4444"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringCircumference * (1 - progressRatio)}
                    />
                  )}
                </svg>

                <span
                  className={`transition-all duration-150 ${
                    isRecording
                      ? 'h-9 w-9 rounded-xl bg-[#EF4444]'
                      : 'h-14 w-14 rounded-full bg-[#F5F0E5] active:scale-90'
                  }`}
                />
              </button>
              <button
                type="button"
                disabled={starting || isRecording}
                onClick={handleFlipCamera}
                aria-label="Flip camera"
                title={facingMode === 'user' ? 'Switch to back camera' : 'Switch to front camera'}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-[#F5F0E5] hover:bg-white/25 transition-colors disabled:opacity-30"
              >
                <RefreshCw className={`h-5 w-5 ${starting ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
