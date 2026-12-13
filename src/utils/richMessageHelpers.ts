export interface LocationPayload {
  lat: number;
  lng: number;
  label: string;
  address?: string;
}

export interface EventPayload {
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM (24h)
  location?: string;
  description?: string;
}

const LOCATION_PREFIX = '[location:';
const EVENT_PREFIX = '[event:';

export function encodeLocationMessage(payload: LocationPayload): string {
  const clean: LocationPayload = {
    lat: Number(payload.lat.toFixed(6)),
    lng: Number(payload.lng.toFixed(6)),
    label: payload.label.trim() || 'Shared Location',
    ...(payload.address?.trim() ? { address: payload.address.trim() } : {}),
  };
  return `${LOCATION_PREFIX}${JSON.stringify(clean)}]`;
}

export function parseLocationMessage(
  content: string | null | undefined
): LocationPayload | null {
  if (!content) return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith(LOCATION_PREFIX) || !trimmed.endsWith(']')) {
    return null;
  }
  try {
    const raw = trimmed.slice(LOCATION_PREFIX.length, -1);
    const parsed = JSON.parse(raw) as Partial<LocationPayload>;
    if (
      typeof parsed.lat !== 'number' ||
      typeof parsed.lng !== 'number' ||
      !Number.isFinite(parsed.lat) ||
      !Number.isFinite(parsed.lng)
    ) {
      return null;
    }
    return {
      lat: parsed.lat,
      lng: parsed.lng,
      label: typeof parsed.label === 'string' && parsed.label.trim()
        ? parsed.label.trim()
        : 'Shared Location',
      address: typeof parsed.address === 'string' ? parsed.address.trim() : undefined,
    };
  } catch {
    return null;
  }
}

export function encodeEventMessage(payload: EventPayload): string {
  const clean: EventPayload = {
    title: payload.title.trim(),
    date: payload.date.trim(),
    time: payload.time.trim(),
    ...(payload.location?.trim() ? { location: payload.location.trim() } : {}),
    ...(payload.description?.trim()
      ? { description: payload.description.trim() }
      : {}),
  };
  return `${EVENT_PREFIX}${JSON.stringify(clean)}]`;
}

export function parseEventMessage(
  content: string | null | undefined
): EventPayload | null {
  if (!content) return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith(EVENT_PREFIX) || !trimmed.endsWith(']')) {
    return null;
  }
  try {
    const raw = trimmed.slice(EVENT_PREFIX.length, -1);
    const parsed = JSON.parse(raw) as Partial<EventPayload>;
    if (
      typeof parsed.title !== 'string' ||
      !parsed.title.trim() ||
      typeof parsed.date !== 'string' ||
      !parsed.date.trim()
    ) {
      return null;
    }
    return {
      title: parsed.title.trim(),
      date: parsed.date.trim(),
      time: typeof parsed.time === 'string' ? parsed.time.trim() : '12:00',
      location: typeof parsed.location === 'string' ? parsed.location.trim() : undefined,
      description:
        typeof parsed.description === 'string' ? parsed.description.trim() : undefined,
    };
  } catch {
    return null;
  }
}

export function formatEventDateShort(dateStr: string, timeStr?: string): string {
  const iso = `${dateStr}T${timeStr || '12:00'}:00`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return dateStr;
  const datePart = d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  if (!timeStr) return datePart;
  const timePart = d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${datePart} · ${timePart}`;
}

export function buildOpenStreetMapEmbedUrl(lat: number, lng: number): string {
  const delta = 0.008;
  const left = (lng - delta).toFixed(6);
  const bottom = (lat - delta * 0.7).toFixed(6);
  const right = (lng + delta).toFixed(6);
  const top = (lat + delta * 0.7).toFixed(6);
  return `https://www.openstreetmap.org/export/embed.html?bbox=${left}%2C${bottom}%2C${right}%2C${top}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lng.toFixed(6)}`;
}

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export function downloadEventIcs(event: EventPayload): void {
  const start = new Date(`${event.date}T${event.time || '12:00'}:00`);
  if (Number.isNaN(start.getTime())) return;
  const end = new Date(start.getTime() + 60 * 60 * 1000);

  const toIcsUtc = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const escapeIcs = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BuzzChat//Events//EN',
    'BEGIN:VEVENT',
    `UID:buzzchat-${Date.now()}@buzzchat.app`,
    `DTSTAMP:${toIcsUtc(new Date())}`,
    `DTSTART:${toIcsUtc(start)}`,
    `DTEND:${toIcsUtc(end)}`,
    `SUMMARY:${escapeIcs(event.title)}`,
    ...(event.location ? [`LOCATION:${escapeIcs(event.location)}`] : []),
    ...(event.description ? [`DESCRIPTION:${escapeIcs(event.description)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = event.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'event';
  a.href = url;
  a.download = `${safeName}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
