import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Keyboard,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { extractEventPassCode } from '../../utils/eventPresets';
import type { EventCheckInResult } from '../../types/chat';

interface EventPassScannerModalProps {
  open: boolean;
  eventId: string;
  eventTitle: string;
  onClose: () => void;
  onCheckInPassCode: (passCode: string) => Promise<EventCheckInResult>;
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

export const EventPassScannerModal: React.FC<EventPassScannerModalProps> = ({
  open,
  eventId,
  eventTitle,
  onClose,
  onCheckInPassCode,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const lastScannedRef = useRef<{ code: string; at: number } | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [startingCamera, setStartingCamera] = useState(false);
  const [decodingImage, setDecodingImage] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [submittingManual, setSubmittingManual] = useState(false);
  const [lastResult, setLastResult] = useState<EventCheckInResult | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const processPassCode = useCallback(
    async (raw: string) => {
      if (busyRef.current) return;
      const parsed = extractEventPassCode(raw, eventId);
      if (!parsed) {
        setLastResult({
          ok: false,
          message: 'Unrecognized QR code. Scan a BuzzChat Event Entry Pass.',
        });
        return;
      }
      if (parsed.wrongEvent) {
        setLastResult({
          ok: false,
          message: 'This pass belongs to a different event.',
        });
        return;
      }

      const now = Date.now();
      if (
        lastScannedRef.current &&
        lastScannedRef.current.code === parsed.passCode &&
        now - lastScannedRef.current.at < 2500
      ) {
        return;
      }
      lastScannedRef.current = { code: parsed.passCode, at: now };

      busyRef.current = true;
      try {
        const result = await onCheckInPassCode(parsed.passCode);
        setLastResult(result);
        try {
          navigator.vibrate?.(result.ok ? 40 : [40, 40, 40]);
        } catch {
          // Ignore unsupported vibration
        }
      } catch (err: unknown) {
        setLastResult({
          ok: false,
          message: err instanceof Error ? err.message : 'Check-in failed.',
        });
      } finally {
        busyRef.current = false;
      }
    },
    [eventId, onCheckInPassCode]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      setLastResult(null);
      setManualCode('');
      return;
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, stopStream]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let rafTimer: number | null = null;
    let nativeDetector: NativeBarcodeDetector | null = null;
    let jsQr: JsQrFn | null = null;

    const start = async () => {
      setCameraError(null);
      setStartingCamera(true);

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

      if (!navigator.mediaDevices?.getUserMedia) {
        setStartingCamera(false);
        setCameraError('Camera access requires HTTPS. You can type a pass code or upload a QR photo below.');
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

        const scanTick = async () => {
          if (cancelled) return;
          const video = videoRef.current;
          if (!busyRef.current && video && video.readyState >= 2 && video.videoWidth > 0) {
            try {
              if (nativeDetector) {
                const found = await nativeDetector.detect(video);
                const raw = found.find((f) => f.rawValue)?.rawValue;
                if (raw) {
                  await processPassCode(raw);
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
                    await processPassCode(decoded.data);
                  }
                }
              }
            } catch {
              // Ignore single-frame decode hiccups
            }
          }
          if (!cancelled) {
            rafTimer = window.setTimeout(() => void scanTick(), 220);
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
              : 'Camera permission was denied. Type a pass code or upload a QR photo.'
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
  }, [open, facingMode, stopStream, processPassCode]);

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
        setLastResult({
          ok: false,
          message: 'No QR code found in that image.',
        });
        return;
      }

      await processPassCode(rawValue);
    } catch {
      setLastResult({
        ok: false,
        message: 'Could not read that image.',
      });
    } finally {
      setDecodingImage(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim() || submittingManual) return;
    setSubmittingManual(true);
    try {
      const result = await onCheckInPassCode(manualCode.trim().toUpperCase());
      setLastResult(result);
      if (result.ok) setManualCode('');
    } catch (err: unknown) {
      setLastResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Check-in failed.',
      });
    } finally {
      setSubmittingManual(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan Event Entry Pass"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[#141915] text-[#F5F0E5] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Camera className="h-4 w-4 text-[var(--cf-accent)]" />
              <h2 className="font-serif-editorial text-sm font-semibold">
                Gate Check-In Scanner
              </h2>
            </div>
            <p className="truncate text-[10.5px] text-[#A6A17F]">{eventTitle}</p>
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

        {/* Live Camera */}
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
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

          {!cameraError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-44 w-44">
                <span className="absolute left-0 top-0 h-7 w-7 rounded-tl-xl border-l-3 border-t-3 border-[var(--cf-accent)]" />
                <span className="absolute right-0 top-0 h-7 w-7 rounded-tr-xl border-r-3 border-t-3 border-[var(--cf-accent)]" />
                <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-xl border-b-3 border-l-3 border-[var(--cf-accent)]" />
                <span className="absolute bottom-0 right-0 h-7 w-7 rounded-br-xl border-b-3 border-r-3 border-[var(--cf-accent)]" />
              </div>
            </div>
          )}

          {startingCamera && !cameraError && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs text-[#E9E2D0]">
              Starting camera...
            </div>
          )}

          {cameraError && (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-5 text-center">
              <AlertCircle className="h-7 w-7 text-amber-400" />
              <p className="text-xs leading-relaxed text-[#E9E2D0]/85">
                {cameraError}
              </p>
            </div>
          )}
        </div>

        {/* Live Result Banner */}
        {lastResult && (
          <div
            className={`flex items-start gap-2 border-t border-white/10 px-4 py-2.5 text-xs ${
              lastResult.ok && !lastResult.already_checked_in
                ? 'bg-emerald-950/90 text-emerald-200'
                : lastResult.ok && lastResult.already_checked_in
                  ? 'bg-amber-950/90 text-amber-200'
                  : 'bg-red-950/90 text-red-200'
            }`}
          >
            {lastResult.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{lastResult.message}</p>
            </div>
          </div>
        )}

        {/* Manual Code + Upload Controls */}
        <div className="space-y-2.5 border-t border-white/10 bg-[#1B211C] p-4">
          <form onSubmit={(e) => void handleManualSubmit(e)} className="flex gap-2">
            <div className="relative flex-1">
              <Keyboard className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A6A17F]" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                placeholder="Type pass code (BZ-XXXXXX)"
                className="w-full rounded-lg border border-white/15 bg-black/30 pl-8 pr-2.5 py-2 font-mono text-xs text-[#F5F0E5] placeholder:font-sans placeholder:text-[#A6A17F]/70 focus:border-[var(--cf-accent)] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submittingManual || !manualCode.trim()}
              className="rounded-lg bg-[var(--cf-accent)] px-3 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
            >
              Verify
            </button>
          </form>

          <button
            type="button"
            disabled={decodingImage}
            onClick={() => galleryInputRef.current?.click()}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-[#F5F0E5] hover:bg-white/10 disabled:opacity-50"
          >
            <ImageIcon className="h-3.5 w-3.5 text-[var(--cf-accent)]" />
            <span>{decodingImage ? 'Reading QR...' : 'Upload QR Screenshot'}</span>
          </button>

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
