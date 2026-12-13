import { formatVoiceDuration, parseVoiceMessageMarker } from './voiceHelpers';
import { parsePollMessageMarker } from './pollHelpers';
import {
  formatEventDateShort,
  parseEventMessage,
  parseLocationMessage,
} from './richMessageHelpers';

export type CallLogType = 'audio' | 'video';
export type CallLogOutcome = 'completed' | 'missed' | 'declined';

export interface ParsedCallLog {
  callType: CallLogType;
  outcome: CallLogOutcome;
  durationSeconds: number;
}

const CALL_LOG_REGEX = /^\[call:(audio|video):(completed|missed|declined)(?::(\d+))?\]$/;

export function encodeCallLogMessage(params: {
  callType: CallLogType;
  outcome: CallLogOutcome;
  durationSeconds?: number;
}): string {
  const secs = Math.max(0, Math.floor(params.durationSeconds ?? 0));
  if (params.outcome === 'completed' && secs > 0) {
    return `[call:${params.callType}:completed:${secs}]`;
  }
  return `[call:${params.callType}:${params.outcome}]`;
}

export function parseCallLogMessage(content: string | null | undefined): ParsedCallLog | null {
  if (!content) return null;
  const match = CALL_LOG_REGEX.exec(content.trim());
  if (!match) return null;
  return {
    callType: match[1] as CallLogType,
    outcome: match[2] as CallLogOutcome,
    durationSeconds: match[3] ? Number.parseInt(match[3], 10) : 0,
  };
}

export function formatCallDurationShort(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function formatCallLogPreview(content: string | null | undefined): string | null {
  const poll = parsePollMessageMarker(content);
  if (poll) {
    return `Poll: ${poll.question}`;
  }

  const location = parseLocationMessage(content);
  if (location) {
    return `Location: ${location.label}`;
  }

  const event = parseEventMessage(content);
  if (event) {
    return `Event: ${event.title} (${formatEventDateShort(event.date, event.time)})`;
  }

  const voice = parseVoiceMessageMarker(content);
  if (voice) {
    return voice.durationSeconds > 0
      ? `Voice message · ${formatVoiceDuration(voice.durationSeconds)}`
      : 'Voice message';
  }

  const parsed = parseCallLogMessage(content);
  if (!parsed) return null;

  const label = parsed.callType === 'video' ? 'video call' : 'voice call';
  if (parsed.outcome === 'missed') {
    return `Missed ${label}`;
  }
  if (parsed.outcome === 'declined') {
    return `Declined ${label}`;
  }
  if (parsed.durationSeconds > 0) {
    return `${parsed.callType === 'video' ? 'Video' : 'Voice'} call · ${formatCallDurationShort(
      parsed.durationSeconds
    )}`;
  }
  return parsed.callType === 'video' ? 'Video call' : 'Voice call';
}
