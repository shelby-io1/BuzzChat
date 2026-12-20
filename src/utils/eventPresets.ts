import type { EventTeamCategory } from '../types/chat';

export interface EventTeamPreset {
  category: EventTeamCategory;
  name: string;
  description: string;
  color: string;
  canViewRegistrations: boolean;
  canManageRegistrations: boolean;
  canCheckin: boolean;
}

export const EVENT_TEAM_PRESETS: EventTeamPreset[] = [
  {
    category: 'registration',
    name: 'Registration',
    description: 'Manage attendee list, approve sign-ups, and run front-desk check-in.',
    color: '#2F6F4E',
    canViewRegistrations: true,
    canManageRegistrations: true,
    canCheckin: true,
  },
  {
    category: 'security',
    name: 'Security',
    description: 'Gate verification, QR pass scanning, crowd flow, and safety.',
    color: '#7A3E3E',
    canViewRegistrations: true,
    canManageRegistrations: false,
    canCheckin: true,
  },
  {
    category: 'decor',
    name: 'Decor',
    description: 'Stage backdrop, signage, lighting, and venue styling.',
    color: '#8B5E3C',
    canViewRegistrations: false,
    canManageRegistrations: false,
    canCheckin: false,
  },
  {
    category: 'logistics',
    name: 'Logistics',
    description: 'Seating, equipment transport, supplies, and vendor coordination.',
    color: '#3D4B59',
    canViewRegistrations: false,
    canManageRegistrations: false,
    canCheckin: false,
  },
  {
    category: 'media',
    name: 'Media & AV',
    description: 'Photography, sound system, slides, and live coverage.',
    color: '#4A3F57',
    canViewRegistrations: false,
    canManageRegistrations: false,
    canCheckin: false,
  },
  {
    category: 'hospitality',
    name: 'Hospitality',
    description: 'VIP guests, speakers, refreshments, and attendee guidance.',
    color: '#596B4F',
    canViewRegistrations: true,
    canManageRegistrations: false,
    canCheckin: false,
  },
];

/**
 * Encodes an attendee's event check-in pass into a compact QR payload.
 * Format: buzzchat:pass:<eventId>:<passCode>
 */
export function encodeEventPassQr(eventId: string, passCode: string): string {
  return `buzzchat:pass:${eventId}:${passCode.trim().toUpperCase()}`;
}

/**
 * Extracts a pass code from either a scanned BuzzChat pass QR payload or a manually typed code.
 * If the QR encodes a different eventId, returns `{ wrongEvent: true }`.
 */
export function extractEventPassCode(
  raw: string,
  expectedEventId: string
): { passCode: string; wrongEvent?: false } | { passCode: null; wrongEvent: true } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const prefixMatch = trimmed.match(/^buzzchat:pass:([^:]+):([A-Za-z0-9-]+)$/i);
  if (prefixMatch) {
    const [, qrEventId, code] = prefixMatch;
    if (qrEventId.toLowerCase() !== expectedEventId.toLowerCase()) {
      return { passCode: null, wrongEvent: true };
    }
    return { passCode: code.toUpperCase() };
  }

  // Raw pass code like BZ-8F3K9A
  const rawMatch = trimmed.match(/^(BZ-[A-Z0-9]{4,10})$/i);
  if (rawMatch) {
    return { passCode: rawMatch[1].toUpperCase() };
  }

  return null;
}
