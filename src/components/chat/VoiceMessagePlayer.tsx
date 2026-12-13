import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Pause, Play } from 'lucide-react';
import { formatVoiceDuration } from '../../utils/voiceHelpers';

const BAR_COUNT = 28;
const VOICE_PLAY_EVENT = 'buzzchat-voice-play';
const SPEED_STEPS: Array<1 | 1.5 | 2> = [1, 1.5, 2];

function generateWaveformBars(seed: string, count = BAR_COUNT): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i += 1) {
    hash = Math.imul(hash ^ (i * 2654435761), 1597334677);
    const normalized = ((hash >>> 0) % 100) / 100;
    // Gently shape amplitude like natural speech (softer at ends, fuller in middle)
    const envelope = 0.65 + 0.35 * Math.sin((i / (count - 1)) * Math.PI);
    const height = Math.round((22 + normalized * 78) * envelope);
    bars.push(Math.max(20, Math.min(100, height)));
  }
  return bars;
}

interface VoiceMessagePlayerProps {
  src?: string;
  seedId: string;
  isOwn: boolean;
  fallbackDurationSeconds?: number;
  pending?: boolean;
}

export const VoiceMessagePlayer: React.FC<VoiceMessagePlayerProps> = ({
  src,
  seedId,
  isOwn,
  fallbackDurationSeconds = 0,
  pending = false,
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const waveformRef = useRef<HTMLDivElement>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [measuredDuration, setMeasuredDuration] = useState(0);
  const [speedIndex, setSpeedIndex] = useState(0);
  const [loadError, setLoadError] = useState(false);

  const bars = useMemo(() => generateWaveformBars(seedId), [seedId]);
  const effectiveDuration =
    measuredDuration > 0 && Number.isFinite(measuredDuration)
      ? measuredDuration
      : fallbackDurationSeconds;
  const progress =
    effectiveDuration > 0
      ? Math.min(1, Math.max(0, currentTime / effectiveDuration))
      : 0;
  const playbackRate = SPEED_STEPS[speedIndex];

  // Auto-pause if another voice note starts playing
  useEffect(() => {
    const onOtherPlay = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail !== seedId && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
    };
    window.addEventListener(VOICE_PLAY_EVENT, onOtherPlay);
    return () => window.removeEventListener(VOICE_PLAY_EVENT, onOtherPlay);
  }, [seedId]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    setLoadError(false);
    setPlaying(false);
    setCurrentTime(0);
  }, [src]);

  const togglePlay = async () => {
    if (pending || !src || loadError) return;
    const audio = audioRef.current;
    if (!audio) return;

    if (!audio.paused) {
      audio.pause();
      return;
    }

    window.dispatchEvent(new CustomEvent(VOICE_PLAY_EVENT, { detail: seedId }));
    try {
      audio.playbackRate = playbackRate;
      await audio.play();
    } catch {
      setPlaying(false);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (pending || !src || loadError) return;
    const el = waveformRef.current;
    const audio = audioRef.current;
    if (!el || !audio) return;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));

    const targetDuration =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : effectiveDuration;
    if (targetDuration > 0) {
      const nextTime = ratio * targetDuration;
      try {
        audio.currentTime = nextTime;
      } catch {
        // Ignore seek error before metadata loads
      }
      setCurrentTime(nextTime);
    }
  };

  const handleCycleSpeed = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setSpeedIndex((prev) => (prev + 1) % SPEED_STEPS.length);
  };

  const displayTime =
    playing || currentTime > 0
      ? formatVoiceDuration(currentTime)
      : formatVoiceDuration(effectiveDuration);

  return (
    <div
      className="flex min-w-[215px] max-w-[270px] items-center gap-2.5 py-0.5 select-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {src && (
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setMeasuredDuration(d);
          }}
          onDurationChange={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setMeasuredDuration(d);
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
          onError={() => {
            setPlaying(false);
            setLoadError(true);
          }}
        />
      )}

      {/* Play / Pause Button */}
      <button
        type="button"
        onClick={() => void togglePlay()}
        disabled={pending || !src || loadError}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-50 ${
          isOwn
            ? 'bg-[var(--cf-bubble-out-ink)]/18 text-[var(--cf-bubble-out-ink)] hover:bg-[var(--cf-bubble-out-ink)]/28'
            : 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink,#F5F0E5)] hover:opacity-90'
        }`}
      >
        {playing ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="h-4 w-4 translate-x-[1px] fill-current" />
        )}
      </button>

      {/* Waveform + Timer / Speed */}
      <div className="min-w-0 flex-1">
        <div
          ref={waveformRef}
          role="slider"
          aria-label="Voice message progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={pending || !src ? -1 : 0}
          onClick={handleSeek}
          className={`flex h-7 items-center gap-[2px] ${
            pending || !src ? 'cursor-default opacity-60' : 'cursor-pointer'
          }`}
        >
          {bars.map((height, idx) => {
            const barRatio = (idx + 0.5) / bars.length;
            const active = progress > 0 && barRatio <= progress;
            return (
              <span
                key={idx}
                style={{ height: `${height}%` }}
                className={`flex-1 rounded-full transition-colors duration-100 ${
                  active
                    ? isOwn
                      ? 'bg-[var(--cf-bubble-out-ink)]'
                      : 'bg-[var(--cf-accent)]'
                    : isOwn
                      ? 'bg-[var(--cf-bubble-out-ink)]/30'
                      : 'bg-[var(--cf-muted)]/35'
                }`}
              />
            );
          })}
        </div>

        <div className="mt-0.5 flex items-center justify-between gap-2 text-[10.5px] tabular-nums">
          <span
            className={`inline-flex items-center gap-1 ${
              isOwn ? 'text-[var(--cf-bubble-out-ink)]/80' : 'text-[var(--cf-muted)]'
            }`}
          >
            <Mic className="h-3 w-3 shrink-0" />
            <span>
              {loadError
                ? 'Audio unavailable'
                : pending || !src
                  ? `Voice · ${formatVoiceDuration(effectiveDuration)}`
                  : displayTime}
            </span>
          </span>

          {!pending && src && !loadError && (
            <button
              type="button"
              onClick={handleCycleSpeed}
              title="Change playback speed"
              aria-label={`Playback speed ${playbackRate}x`}
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none transition-colors ${
                isOwn
                  ? 'bg-[var(--cf-bubble-out-ink)]/15 text-[var(--cf-bubble-out-ink)] hover:bg-[var(--cf-bubble-out-ink)]/25'
                  : 'bg-[var(--cf-surface)] text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] border border-[var(--cf-border)]'
              }`}
            >
              {playbackRate}x
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
