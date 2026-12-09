import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, RotateCcw, Send, X } from 'lucide-react';

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCaptureSend: (params: { file: File; caption: string }) => Promise<void>;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  open,
  onClose,
  onCaptureSend,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [sending, setSending] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (preferredFacing: 'user' | 'environment') => {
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

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: preferredFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          // Fallback to any default camera (e.g. desktop webcam when environment isn't present)
          stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
          setFacingMode('user');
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
    [stopCamera]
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
    setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
  };

  const handleSnapPhoto = () => {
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
        setCapturedFile(file);
      },
      'image/jpeg',
      0.88
    );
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Take a photo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-4 backdrop-blur-sm"
      onClick={() => {
        if (!sending) onClose();
      }}
    >
      <div
        className="relative flex h-[85vh] max-h-[680px] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#333D34] bg-[#141915] text-[#F5F0E5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-[#A7C496]" />
            <h2 className="font-serif-editorial text-base font-semibold">
              {capturedFile ? 'Preview Photo' : 'Camera'}
            </h2>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            aria-label="Close camera"
            className="rounded-lg p-1.5 text-[#E9E2D0]/80 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Viewport */}
        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-black">
          {capturedPreviewUrl ? (
            <img
              src={capturedPreviewUrl}
              alt="Captured preview"
              className="max-h-full max-w-full object-contain"
            />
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
              title="Retake photo"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-[#F5F0E5] hover:bg-white/15 transition-colors disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Retake</span>
            </button>
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add a caption..."
              className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-[#F5F0E5] placeholder:text-[#A6A17F] focus:border-[#6E8462] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 text-xs font-semibold text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{sending ? 'Sending...' : 'Send'}</span>
            </button>
          </form>
        ) : (
          <div className="flex items-center justify-center gap-8 border-t border-white/10 bg-[#1B211C] px-4 py-4">
            <div className="w-11" />
            <button
              type="button"
              disabled={starting || Boolean(cameraError)}
              onClick={handleSnapPhoto}
              aria-label="Capture photo"
              title="Take photo"
              className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-[#F5F0E5] bg-white/20 p-1 hover:bg-white/30 active:scale-95 transition-all disabled:opacity-40"
            >
              <span className="h-full w-full rounded-full bg-[#F5F0E5]" />
            </button>
            <button
              type="button"
              disabled={starting}
              onClick={handleFlipCamera}
              aria-label="Flip camera"
              title={facingMode === 'user' ? 'Switch to back camera' : 'Switch to front camera'}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-[#F5F0E5] hover:bg-white/25 transition-colors disabled:opacity-40"
            >
              <RefreshCw className={`h-5 w-5 ${starting ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
