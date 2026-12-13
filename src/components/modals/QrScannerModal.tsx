import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Image as ImageIcon,
  QrCode,
  RefreshCw,
  X,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (username: string) => void;
  onSwitchToMyQr?: () => void;
}

type JsQrFn = (
  data: Uint8ClampedArray,
  width: number,
  height: number
) => { data: string } | null;

interface NativeBarcodeDetector {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (options?: {
  formats?: string[];
}) => NativeBarcodeDetector;

/**
 * Extracts a BuzzChat username from a scanned QR code string:
 *  - https://.../app/search?u=alice  -> alice
 *  - @alice                          -> alice
 *  - alice                           -> alice
 */
export function extractUsernameFromQr(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const url = new URL(trimmed);
    const uParam = url.searchParams.get('u');
    if (uParam) {
      const clean = uParam.trim().replace(/^@+/, '').toLowerCase();
      if (/^[a-z0-9_]{2,32}$/.test(clean)) return clean;
    }
    const atMatch = url.pathname.match(/\/@([a-zA-Z0-9_]{2,32})\/?$/);
    if (atMatch?.[1]) {
      return atMatch[1].toLowerCase();
    }
  } catch {
    // Not a full URL; inspect as raw handle
  }

  const handle = trimmed.replace(/^@+/, '').toLowerCase();
  if (/^[a-z0-9_]{2,32}$/.test(handle)) {
    return handle;
  }

  return null;
}

let cachedJsQr: JsQrFn | null = null;

async function loadJsQrFallback(): Promise<JsQrFn | null> {
  if (cachedJsQr) return cachedJsQr;
  try {
    const url = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/+esm';
    const mod = (await import(/* @vite-ignore */ url)) as { default?: JsQrFn };
    if (typeof mod?.default === 'function') {
      cachedJsQr = mod.default;
      return cachedJsQr;
    }
  } catch (err) {
    console.warn('Could not load jsQR fallback:', err);
  }
  return null;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  onClose,
  onDetected,
  onSwitchToMyQr,
}) => {
  const { showToast } = useToast();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const handledRef = useRef(false);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [startingCamera, setStartingCamera] = useState(false);
  const [decodingImage, setDecodingImage] = useState(false);
  const [decoderStatus, setDecoderStatus] = useState<'loading' | 'ready' | 'unsupported'>('loading');

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleRawQrValue = useCallback(
    (rawValue: string) => {
      if (handledRef.current) return;
      const username = extractUsernameFromQr(rawValue);
      if (!username) {
        showToast('QR code is not a BuzzChat user link.', 'error');
        return;
      }
      handledRef.current = true;
      try {
        navigator.vibrate?.(40);
      } catch {
        // Ignore unsupported vibration
      }
      stopStream();
      showToast(`Found @${username}`, 'success');
      onDetected(username);
      onClose();
    },
    [onDetected, onClose, showToast, stopStream]
  );

  // Escape to close
  useEffect(() => {
    if (!open) return;
    handledRef.current = false;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Camera + Continuous QR Decode Loop
  useEffect(() => {
    if (!open) {
      stopStream();
      return;
    }

    let cancelled = false;
    let rafTimer: number | null = null;
    let nativeDetector: NativeBarcodeDetector | null = null;
    let jsQr: JsQrFn | null = null;

    const start = async () => {
      setCameraError(null);
      setStartingCamera(true);
      setDecoderStatus('loading');

      // 1. Initialize QR decoder (Native BarcodeDetector -> jsQR ESM fallback)
      const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
        .BarcodeDetector;
      if (Ctor) {
        try {
          nativeDetector = new Ctor({ formats: ['qr_code'] });
        } catch {
          nativeDetector = null;
        }
      }
      if (!nativeDetector) {
        jsQr = await loadJsQrFallback();
      }
      if (cancelled) return;

      if (!nativeDetector && !jsQr) {
        setDecoderStatus('unsupported');
      } else {
        setDecoderStatus('ready');
      }

      // 2. Start camera stream
      if (!navigator.mediaDevices?.getUserMedia) {
        setStartingCamera(false);
        setCameraError('Camera access requires HTTPS. You can still upload a QR photo from your gallery.');
        return;
      }

      try {
        stopStream();
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setStartingCamera(false);

        // 3. Scan frames every ~180ms
        const scanTick = async () => {
          if (cancelled || handledRef.current) return;
          const video = videoRef.current;
          if (video && video.readyState >= 2 && video.videoWidth > 0) {
            try {
              if (nativeDetector) {
                const found = await nativeDetector.detect(video);
                const raw = found.find((f) => f.rawValue)?.rawValue;
                if (raw) {
                  handleRawQrValue(raw);
                  return;
                }
              } else if (jsQr && canvasRef.current) {
                const canvas = canvasRef.current;
                const scale = Math.min(1, 640 / video.videoWidth);
                const w = Math.round(video.videoWidth * scale);
                const h = Math.round(video.videoHeight * scale);
                if (canvas.width !== w || canvas.height !== h) {
                  canvas.width = w;
                  canvas.height = h;
                }
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, w, h);
                  const imgData = ctx.getImageData(0, 0, w, h);
                  const decoded = jsQr(imgData.data, w, h);
                  if (decoded?.data) {
                    handleRawQrValue(decoded.data);
                    return;
                  }
                }
              }
            } catch {
              // Ignore single-frame decode hiccups
            }
          }
          if (!cancelled && !handledRef.current) {
            rafTimer = window.setTimeout(() => void scanTick(), 180);
          }
        };

        if (nativeDetector || jsQr) {
          rafTimer = window.setTimeout(() => void scanTick(), 300);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setStartingCamera(false);
          setCameraError(
            err instanceof Error
              ? err.message
              : 'Camera permission was denied. You can still upload a QR photo from your gallery.'
          );
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      if (rafTimer !== null) window.clearTimeout(rafTimer);
      stopStream();
    };
  }, [open, facingMode, stopStream, handleRawQrValue]);

  const handleUploadQrImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setDecodingImage(true);
    try {
      const bitmap = await createImageBitmap(file);
      let rawValue: string | null = null;

      const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
        .BarcodeDetector;
      if (Ctor) {
        try {
          const detector = new Ctor({ formats: ['qr_code'] });
          const results = await detector.detect(bitmap);
          rawValue = results.find((r) => r.rawValue)?.rawValue ?? null;
        } catch {
          rawValue = null;
        }
      }

      if (!rawValue) {
        const jsQr = await loadJsQrFallback();
        if (jsQr) {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            rawValue = jsQr(imgData.data, canvas.width, canvas.height)?.data ?? null;
          }
        }
      }

      bitmap.close?.();

      if (!rawValue) {
        showToast('No QR code found in that image. Try a clearer photo.', 'error');
        return;
      }

      handleRawQrValue(rawValue);
    } catch {
      showToast('Could not read that image.', 'error');
    } finally {
      setDecodingImage(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[#141915] text-[#F5F0E5] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-[var(--cf-accent)]" />
            <h2 id="qr-scanner-title" className="font-serif-editorial text-base font-semibold">
              Scan BuzzChat QR
            </h2>
          </div>
          <div className="flex items-center gap-1">
            {!cameraError && (
              <button
                type="button"
                onClick={() =>
                  setFacingMode((prev) =>
                    prev === 'environment' ? 'user' : 'environment'
                  )
                }
                title="Flip camera"
                aria-label="Flip camera"
                className="rounded-lg p-1.5 text-[#E9E2D0]/80 hover:bg-white/10 hover:text-white"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close scanner"
              className="rounded-lg p-1.5 text-[#E9E2D0]/80 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live Camera Viewfinder */}
        <div className="relative aspect-square w-full overflow-hidden bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-cover ${
              facingMode === 'user' ? '-scale-x-100' : ''
            } ${cameraError ? 'hidden' : 'block'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {/* Corner Viewfinder Frame */}
          {!cameraError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-56 w-56">
                <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-3 border-t-3 border-[var(--cf-accent)]" />
                <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-3 border-t-3 border-[var(--cf-accent)]" />
                <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-3 border-l-3 border-[var(--cf-accent)]" />
                <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-3 border-r-3 border-[var(--cf-accent)]" />
                <span className="absolute inset-x-3 top-1/2 h-0.5 -translate-y-1/2 animate-pulse rounded-full bg-[var(--cf-accent)]/80" />
              </div>
            </div>
          )}

          {startingCamera && !cameraError && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs text-[#E9E2D0]">
              Starting camera...
            </div>
          )}

          {cameraError && (
            <div className="flex h-full flex-col items-center justify-center gap-2.5 px-6 text-center">
              <AlertCircle className="h-8 w-8 text-amber-400" />
              <p className="text-xs leading-relaxed text-[#E9E2D0]/85">
                {cameraError}
              </p>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="space-y-3 border-t border-white/10 bg-[#1B211C] p-4">
          <p className="text-center text-[11px] text-[#A6A17F]">
            {decoderStatus === 'unsupported'
              ? 'Live QR decoding is unavailable offline. Upload a QR screenshot or type their @username.'
              : 'Point your camera at a friend’s BuzzChat QR code, or upload a QR image from your gallery.'}
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={decodingImage}
              onClick={() => galleryInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-medium text-[#F5F0E5] hover:bg-white/15 transition-colors disabled:opacity-50"
            >
              <ImageIcon className="h-4 w-4 text-[var(--cf-accent)]" />
              <span>{decodingImage ? 'Reading...' : 'Upload QR Photo'}</span>
            </button>

            {onSwitchToMyQr && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToMyQr();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--cf-accent)] px-3 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors"
              >
                <QrCode className="h-4 w-4" />
                <span>My QR Code</span>
              </button>
            )}
          </div>

          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadQrImage}
            className="hidden"
          />
        </div>
      </div>
    </div>
  );
};
