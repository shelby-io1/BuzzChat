import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_CUSTOM_THEME,
  deriveHoverColor,
  isDarkColor,
  pickReadableText,
  sanitizeCustomTheme,
} from '../utils/themePresets';
import type { CustomThemeConfig, ThemePreference } from '../types/chat';

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  customTheme: CustomThemeConfig;
  isAuthenticatedTheme: boolean;
  setThemePreference: (pref: ThemePreference) => void;
  setCustomTheme: (next: CustomThemeConfig) => void;
  updateCustomTheme: (partial: Partial<CustomThemeConfig>) => CustomThemeConfig;
  resetCustomTheme: () => CustomThemeConfig;
  bindUserSession: (userId: string) => void;
  applyUserThemeFromDb: (
    userId: string,
    dbTheme: ThemePreference | null | undefined,
    dbCustomTheme: unknown
  ) => void;
  clearUserSession: (previousUserId?: string) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const GUEST_THEME_KEY = 'buzzchat_guest_theme';
const USER_THEME_PREFIX = 'buzzchat_user_theme_';
const LEGACY_KEYS = ['chatflow_theme_preference', 'buzzchat_custom_theme_v1'];

const CUSTOM_CSS_KEYS = [
  '--cf-canvas',
  '--cf-surface',
  '--cf-surface-hover',
  '--cf-rail',
  '--cf-rail-hover',
  '--cf-rail-ink',
  '--cf-accent',
  '--cf-accent-hover',
  '--cf-accent-ink',
  '--cf-ink',
  '--cf-muted',
  '--cf-olive-muted',
  '--cf-border',
  '--cf-bubble-out',
  '--cf-bubble-out-ink',
  '--cf-bubble-out-border',
  '--cf-bubble-in',
  '--cf-bubble-in-ink',
] as const;

function resolveSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function loadGuestTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  // Clean up old global keys so signed-out pages never inherit stale custom colors
  LEGACY_KEYS.forEach((k) => {
    try {
      window.localStorage.removeItem(k);
    } catch {
      // Ignore storage errors
    }
  });
  const saved = window.localStorage.getItem(GUEST_THEME_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return resolveSystemTheme();
}

function loadCachedUserTheme(
  userId: string
): { preference: ThemePreference; customTheme: CustomThemeConfig } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${USER_THEME_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      preference?: ThemePreference;
      customTheme?: unknown;
    };
    const pref =
      parsed.preference === 'light' ||
      parsed.preference === 'dark' ||
      parsed.preference === 'system' ||
      parsed.preference === 'custom'
        ? parsed.preference
        : 'light';
    return {
      preference: pref,
      customTheme: sanitizeCustomTheme(parsed.customTheme),
    };
  } catch {
    return null;
  }
}

function saveCachedUserTheme(
  userId: string,
  preference: ThemePreference,
  customTheme: CustomThemeConfig
) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `${USER_THEME_PREFIX}${userId}`,
      JSON.stringify({ preference, customTheme })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [guestTheme, setGuestTheme] = useState<'light' | 'dark'>(loadGuestTheme);
  const [userPreference, setUserPreference] = useState<ThemePreference>('light');
  const [customTheme, setCustomThemeState] = useState<CustomThemeConfig>(
    DEFAULT_CUSTOM_THEME
  );
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(resolveSystemTheme);

  const activeUserIdRef = useRef<string | null>(activeUserId);
  activeUserIdRef.current = activeUserId;
  const userPreferenceRef = useRef<ThemePreference>(userPreference);
  userPreferenceRef.current = userPreference;
  const customThemeRef = useRef<CustomThemeConfig>(customTheme);
  customThemeRef.current = customTheme;

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => setSystemTheme(media.matches ? 'dark' : 'light');
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  // When signed out (Login / Register / Setup), strictly enforce original Light/Dark theme
  const isAuthenticatedTheme = Boolean(activeUserId);
  const preference: ThemePreference = isAuthenticatedTheme ? userPreference : guestTheme;

  const resolvedTheme: 'light' | 'dark' = !isAuthenticatedTheme
    ? guestTheme
    : userPreference === 'custom'
      ? isDarkColor(customTheme.canvas)
        ? 'dark'
        : 'light'
      : userPreference === 'system'
        ? systemTheme
        : userPreference;

  const resolvedThemeRef = useRef<'light' | 'dark'>(resolvedTheme);
  resolvedThemeRef.current = resolvedTheme;

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    if (isAuthenticatedTheme && userPreference === 'custom') {
      const surfaceHover = deriveHoverColor(customTheme.surface);
      const railHover = deriveHoverColor(customTheme.rail);
      const railInk = pickReadableText(customTheme.rail);
      const accentHover = deriveHoverColor(customTheme.accent);
      const accentInk = pickReadableText(customTheme.accent);
      const bubbleOutBorder = deriveHoverColor(customTheme.bubbleOut);

      root.style.setProperty('--cf-canvas', customTheme.canvas);
      root.style.setProperty('--cf-surface', customTheme.surface);
      root.style.setProperty('--cf-surface-hover', surfaceHover);
      root.style.setProperty('--cf-rail', customTheme.rail);
      root.style.setProperty('--cf-rail-hover', railHover);
      root.style.setProperty('--cf-rail-ink', railInk);
      root.style.setProperty('--cf-accent', customTheme.accent);
      root.style.setProperty('--cf-accent-hover', accentHover);
      root.style.setProperty('--cf-accent-ink', accentInk);
      root.style.setProperty('--cf-ink', customTheme.ink);
      root.style.setProperty('--cf-muted', customTheme.muted);
      root.style.setProperty('--cf-olive-muted', customTheme.muted);
      root.style.setProperty('--cf-border', customTheme.border);
      root.style.setProperty('--cf-bubble-out', customTheme.bubbleOut);
      root.style.setProperty('--cf-bubble-out-ink', customTheme.bubbleOutInk);
      root.style.setProperty('--cf-bubble-out-border', bubbleOutBorder);
      root.style.setProperty('--cf-bubble-in', customTheme.bubbleIn);
      root.style.setProperty('--cf-bubble-in-ink', customTheme.bubbleInInk);
    } else {
      CUSTOM_CSS_KEYS.forEach((key) => root.style.removeProperty(key));
    }
  }, [isAuthenticatedTheme, userPreference, resolvedTheme, customTheme]);

  const bindUserSession = useCallback((userId: string) => {
    setActiveUserId(userId);
    const cached = loadCachedUserTheme(userId);
    if (cached) {
      setUserPreference(cached.preference);
      setCustomThemeState(cached.customTheme);
    }
  }, []);

  const applyUserThemeFromDb = useCallback(
    (
      userId: string,
      dbTheme: ThemePreference | null | undefined,
      dbCustomTheme: unknown
    ) => {
      const nextPref: ThemePreference =
        dbTheme === 'light' ||
        dbTheme === 'dark' ||
        dbTheme === 'system' ||
        dbTheme === 'custom'
          ? dbTheme
          : 'light';
      const nextCustom = dbCustomTheme
        ? sanitizeCustomTheme(dbCustomTheme)
        : DEFAULT_CUSTOM_THEME;

      setActiveUserId(userId);
      setUserPreference(nextPref);
      setCustomThemeState(nextCustom);
      saveCachedUserTheme(userId, nextPref, nextCustom);
    },
    []
  );

  const clearUserSession = useCallback((previousUserId?: string) => {
    const uid = previousUserId ?? activeUserIdRef.current;
    if (uid) {
      try {
        window.localStorage.removeItem(`${USER_THEME_PREFIX}${uid}`);
      } catch {
        // Ignore storage errors
      }
    }
    // Fall back to original BuzzChat Light or Dark theme matching the last brightness
    const fallbackBase = resolvedThemeRef.current;
    setGuestTheme(fallbackBase);
    try {
      window.localStorage.setItem(GUEST_THEME_KEY, fallbackBase);
    } catch {
      // Ignore storage errors
    }
    setActiveUserId(null);
    setUserPreference(fallbackBase);
    setCustomThemeState(DEFAULT_CUSTOM_THEME);
  }, []);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    const uid = activeUserIdRef.current;
    if (!uid) {
      const safeGuest: 'light' | 'dark' =
        pref === 'dark' ? 'dark' : pref === 'light' ? 'light' : resolveSystemTheme();
      setGuestTheme(safeGuest);
      try {
        window.localStorage.setItem(GUEST_THEME_KEY, safeGuest);
      } catch {
        // Ignore storage errors
      }
      return;
    }

    setUserPreference(pref);
    saveCachedUserTheme(uid, pref, customThemeRef.current);
  }, []);

  const setCustomTheme = useCallback((next: CustomThemeConfig) => {
    const clean = sanitizeCustomTheme(next);
    setCustomThemeState(clean);
    const uid = activeUserIdRef.current;
    if (uid) {
      saveCachedUserTheme(uid, userPreferenceRef.current, clean);
    }
  }, []);

  const updateCustomTheme = useCallback((partial: Partial<CustomThemeConfig>) => {
    let computed = DEFAULT_CUSTOM_THEME;
    setCustomThemeState((prev) => {
      computed = sanitizeCustomTheme({ ...prev, ...partial });
      const uid = activeUserIdRef.current;
      if (uid) {
        saveCachedUserTheme(uid, userPreferenceRef.current, computed);
      }
      return computed;
    });
    return computed;
  }, []);

  const resetCustomTheme = useCallback(() => {
    setCustomThemeState(DEFAULT_CUSTOM_THEME);
    const uid = activeUserIdRef.current;
    if (uid) {
      saveCachedUserTheme(uid, userPreferenceRef.current, DEFAULT_CUSTOM_THEME);
    }
    return DEFAULT_CUSTOM_THEME;
  }, []);

  const toggleTheme = useCallback(() => {
    const next = resolvedThemeRef.current === 'dark' ? 'light' : 'dark';
    setThemePreference(next);
  }, [setThemePreference]);

  return (
    <ThemeContext.Provider
      value={{
        preference,
        resolvedTheme,
        customTheme,
        isAuthenticatedTheme,
        setThemePreference,
        setCustomTheme,
        updateCustomTheme,
        resetCustomTheme,
        bindUserSession,
        applyUserThemeFromDb,
        clearUserSession,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
