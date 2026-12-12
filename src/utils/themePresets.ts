import type React from 'react';
import type { CustomThemeConfig, WallpaperPattern } from '../types/chat';

export interface ThemePreset {
  id: string;
  name: string;
  subtitle: string;
  config: CustomThemeConfig;
}

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  presetId: 'buzz-olive-dark',
  canvas: '#1B211C',
  surface: '#232A24',
  rail: '#141915',
  border: '#333D34',
  accent: '#6E8462',
  ink: '#F2ECE0',
  muted: '#A6A17F',
  bubbleOut: '#303D32',
  bubbleOutInk: '#F5F0E5',
  bubbleIn: '#273028',
  bubbleInInk: '#F2ECE0',
  wallpaperPattern: 'doodle',
  wallpaperImageUrl: null,
  wallpaperDim: 0.45,
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'whatsapp-dark',
    name: 'WhatsApp Dark',
    subtitle: 'Deep slate & emerald',
    config: {
      presetId: 'whatsapp-dark',
      canvas: '#0B141A',
      surface: '#111B21',
      rail: '#202C33',
      border: '#222E35',
      accent: '#00A884',
      ink: '#E9EDEF',
      muted: '#8696A0',
      bubbleOut: '#005C4B',
      bubbleOutInk: '#E9EDEF',
      bubbleIn: '#202C33',
      bubbleInInk: '#E9EDEF',
      wallpaperPattern: 'doodle',
      wallpaperImageUrl: null,
      wallpaperDim: 0.45,
    },
  },
  {
    id: 'whatsapp-light',
    name: 'WhatsApp Light',
    subtitle: 'Classic mint & sand',
    config: {
      presetId: 'whatsapp-light',
      canvas: '#EFEAE2',
      surface: '#FFFFFF',
      rail: '#F0F2F5',
      border: '#D9DDE0',
      accent: '#008069',
      ink: '#111B21',
      muted: '#54656F',
      bubbleOut: '#D9FDD3',
      bubbleOutInk: '#111B21',
      bubbleIn: '#FFFFFF',
      bubbleInInk: '#111B21',
      wallpaperPattern: 'doodle',
      wallpaperImageUrl: null,
      wallpaperDim: 0.25,
    },
  },
  {
    id: 'instagram-midnight',
    name: 'Insta Midnight',
    subtitle: 'Pitch dark & violet',
    config: {
      presetId: 'instagram-midnight',
      canvas: '#0A0A0D',
      surface: '#121218',
      rail: '#07070A',
      border: '#262632',
      accent: '#8B5CF6',
      ink: '#F5F5F7',
      muted: '#9CA3AF',
      bubbleOut: '#6D28D9',
      bubbleOutInk: '#FFFFFF',
      bubbleIn: '#22222C',
      bubbleInInk: '#F5F5F7',
      wallpaperPattern: 'dots',
      wallpaperImageUrl: null,
      wallpaperDim: 0.5,
    },
  },
  {
    id: 'sunset-rose',
    name: 'Insta Berry',
    subtitle: 'Plum & rose glow',
    config: {
      presetId: 'sunset-rose',
      canvas: '#1A1118',
      surface: '#241722',
      rail: '#120B11',
      border: '#3A2536',
      accent: '#EC4899',
      ink: '#FDF2F8',
      muted: '#C09BB6',
      bubbleOut: '#BE185D',
      bubbleOutInk: '#FFFFFF',
      bubbleIn: '#2F1D2C',
      bubbleInInk: '#FDF2F8',
      wallpaperPattern: 'dots',
      wallpaperImageUrl: null,
      wallpaperDim: 0.45,
    },
  },
  {
    id: 'ocean-dusk',
    name: 'Ocean Dusk',
    subtitle: 'Midnight navy & sky',
    config: {
      presetId: 'ocean-dusk',
      canvas: '#0B1320',
      surface: '#111C2E',
      rail: '#080E18',
      border: '#1F304A',
      accent: '#0EA5E9',
      ink: '#F0F6FC',
      muted: '#8DA4BE',
      bubbleOut: '#0369A1',
      bubbleOutInk: '#FFFFFF',
      bubbleIn: '#18263C',
      bubbleInInk: '#F0F6FC',
      wallpaperPattern: 'grid',
      wallpaperImageUrl: null,
      wallpaperDim: 0.45,
    },
  },
  {
    id: 'amoled-black',
    name: 'AMOLED Pitch',
    subtitle: 'Pure black & emerald',
    config: {
      presetId: 'amoled-black',
      canvas: '#000000',
      surface: '#0C0C0E',
      rail: '#050506',
      border: '#1E1E24',
      accent: '#10B981',
      ink: '#F4F4F5',
      muted: '#8A8A98',
      bubbleOut: '#065F46',
      bubbleOutInk: '#ECFDF5',
      bubbleIn: '#18181B',
      bubbleInInk: '#F4F4F5',
      wallpaperPattern: 'none',
      wallpaperImageUrl: null,
      wallpaperDim: 0.5,
    },
  },
  {
    id: 'soft-lavender',
    name: 'Soft Lavender',
    subtitle: 'Airy lilac & indigo',
    config: {
      presetId: 'soft-lavender',
      canvas: '#F5F3FF',
      surface: '#FFFFFF',
      rail: '#EDE9FE',
      border: '#DDD6FE',
      accent: '#7C3AED',
      ink: '#1E1B4B',
      muted: '#6D6892',
      bubbleOut: '#7C3AED',
      bubbleOutInk: '#FFFFFF',
      bubbleIn: '#EDE9FE',
      bubbleInInk: '#1E1B4B',
      wallpaperPattern: 'dots',
      wallpaperImageUrl: null,
      wallpaperDim: 0.25,
    },
  },
  {
    id: 'buzz-olive-dark',
    name: 'Buzz Editorial',
    subtitle: 'Matte olive & cream',
    config: DEFAULT_CUSTOM_THEME,
  },
];

export const WALLPAPER_PATTERNS: Array<{ id: WallpaperPattern; label: string }> = [
  { id: 'none', label: 'Solid' },
  { id: 'doodle', label: 'Chat Doodle' },
  { id: 'dots', label: 'Soft Dots' },
  { id: 'grid', label: 'Editorial Grid' },
  { id: 'diagonal', label: 'Fine Lines' },
];

export function normalizeHex(hex: string, fallback: string): string {
  const clean = (hex || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean;
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const safe = normalizeHex(hex, '#202020');
  return [
    parseInt(safe.slice(1, 3), 16),
    parseInt(safe.slice(3, 5), 16),
    parseInt(safe.slice(5, 7), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isDarkColor(hex: string): boolean {
  return relativeLuminance(hex) < 0.32;
}

export function pickReadableText(bgHex: string): string {
  return isDarkColor(bgHex) ? '#F5F0E5' : '#181B18';
}

export function shiftLightness(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (amount >= 0) {
    return rgbToHex(
      r + (255 - r) * amount,
      g + (255 - g) * amount,
      b + (255 - b) * amount
    );
  }
  const factor = 1 + amount;
  return rgbToHex(r * factor, g * factor, b * factor);
}

export function deriveHoverColor(hex: string): string {
  return isDarkColor(hex) ? shiftLightness(hex, 0.09) : shiftLightness(hex, -0.07);
}

export function sanitizeCustomTheme(raw: unknown): CustomThemeConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_CUSTOM_THEME;
  const obj = raw as Partial<CustomThemeConfig>;
  const validPatterns: WallpaperPattern[] = ['none', 'doodle', 'dots', 'grid', 'diagonal'];
  const pattern = validPatterns.includes(obj.wallpaperPattern as WallpaperPattern)
    ? (obj.wallpaperPattern as WallpaperPattern)
    : DEFAULT_CUSTOM_THEME.wallpaperPattern;

  const dim =
    typeof obj.wallpaperDim === 'number' && Number.isFinite(obj.wallpaperDim)
      ? Math.max(0, Math.min(0.85, obj.wallpaperDim))
      : DEFAULT_CUSTOM_THEME.wallpaperDim;

  return {
    presetId: typeof obj.presetId === 'string' ? obj.presetId : undefined,
    canvas: normalizeHex(obj.canvas ?? '', DEFAULT_CUSTOM_THEME.canvas),
    surface: normalizeHex(obj.surface ?? '', DEFAULT_CUSTOM_THEME.surface),
    rail: normalizeHex(obj.rail ?? '', DEFAULT_CUSTOM_THEME.rail),
    border: normalizeHex(obj.border ?? '', DEFAULT_CUSTOM_THEME.border),
    accent: normalizeHex(obj.accent ?? '', DEFAULT_CUSTOM_THEME.accent),
    ink: normalizeHex(obj.ink ?? '', DEFAULT_CUSTOM_THEME.ink),
    muted: normalizeHex(obj.muted ?? '', DEFAULT_CUSTOM_THEME.muted),
    bubbleOut: normalizeHex(obj.bubbleOut ?? '', DEFAULT_CUSTOM_THEME.bubbleOut),
    bubbleOutInk: normalizeHex(obj.bubbleOutInk ?? '', DEFAULT_CUSTOM_THEME.bubbleOutInk),
    bubbleIn: normalizeHex(obj.bubbleIn ?? '', DEFAULT_CUSTOM_THEME.bubbleIn),
    bubbleInInk: normalizeHex(obj.bubbleInInk ?? '', DEFAULT_CUSTOM_THEME.bubbleInInk),
    wallpaperPattern: pattern,
    wallpaperImageUrl:
      typeof obj.wallpaperImageUrl === 'string' && obj.wallpaperImageUrl.trim()
        ? obj.wallpaperImageUrl.trim()
        : null,
    wallpaperDim: dim,
  };
}

export function getWallpaperPatternStyle(
  pattern: WallpaperPattern,
  strokeHex: string
): React.CSSProperties {
  if (pattern === 'none') return {};
  const stroke = encodeURIComponent(strokeHex);

  if (pattern === 'dots') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='22' height='22'><circle cx='3' cy='3' r='1.2' fill='${stroke}' fill-opacity='0.28'/></svg>`;
    return {
      backgroundImage: `url("data:image/svg+xml,${svg}")`,
      backgroundSize: '22px 22px',
    };
  }

  if (pattern === 'grid') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28'><path d='M28 0H0v28' fill='none' stroke='${stroke}' stroke-opacity='0.2' stroke-width='1'/></svg>`;
    return {
      backgroundImage: `url("data:image/svg+xml,${svg}")`,
      backgroundSize: '28px 28px',
    };
  }

  if (pattern === 'diagonal') {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='18' height='18'><path d='M-4 4l8-8M0 18L18 0M14 22l8-8' stroke='${stroke}' stroke-opacity='0.2' stroke-width='1'/></svg>`;
    return {
      backgroundImage: `url("data:image/svg+xml,${svg}")`,
      backgroundSize: '18px 18px',
    };
  }

  // WhatsApp-inspired subtle chat doodle pattern (tiny chat bubbles, stars, waveforms, hearts)
  const doodle = `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'><g fill='none' stroke='${stroke}' stroke-opacity='0.18' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'><rect x='14' y='14' width='20' height='14' rx='4'/><path d='M18 28l-3 4v-4'/><path d='M78 20c3-4 8-4 10 0 2-4 7-4 10 0 3 5-3 11-10 15-7-4-13-10-10-15z'/><circle cx='30' cy='76' r='6'/><path d='M24 76h12'/><path d='M74 78c4-5 8-5 12 0s8 5 12 0'/><path d='M55 46l2 5 5 2-5 2-2 5-2-5-5-2 5-2z'/><rect x='76' y='96' width='18' height='12' rx='3'/><circle cx='18' cy='104' r='2.5'/></g></svg>`;
  return {
    backgroundImage: `url("data:image/svg+xml,${doodle}")`,
    backgroundSize: '120px 120px',
  };
}
