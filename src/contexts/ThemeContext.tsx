import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
  setThemePreference: (pref: ThemePreference) => void;
  setCustomTheme: (next: CustomThemeConfig) => void;
  updateCustomTheme: (partial: Partial<CustomThemeConfig>) => CustomThemeConfig;
  resetCustomTheme: () => CustomThemeConfig;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

const STORAGE_KEY = 'chatflow_theme_preference';
const CUSTOM_STORAGE_KEY = 'buzzchat_custom_theme_v1';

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

function loadStoredCustomTheme(): CustomThemeConfig {
  if (typeof window === 'undefined') return DEFAULT_CUSTOM_THEME;
  try {
    const raw = window.localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!raw) return DEFAULT_CUSTOM_THEME;
    return sanitizeCustomTheme(JSON.parse(raw));
  } catch {
    return DEFAULT_CUSTOM_THEME;
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (
      saved === 'light' ||
      saved === 'dark' ||
      saved === 'system' ||
      saved === 'custom'
    ) {
      return saved;
    }
    return 'light';
  });

  const [customTheme, setCustomThemeState] = useState<CustomThemeConfig>(
    loadStoredCustomTheme
  );

  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(resolveSystemTheme);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => setSystemTheme(media.matches ? 'dark' : 'light');
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    preference === 'custom'
      ? isDarkColor(customTheme.canvas)
        ? 'dark'
        : 'light'
      : preference === 'system'
        ? systemTheme
        : preference;

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    if (preference === 'custom') {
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
  }, [preference, resolvedTheme, customTheme]);

  const setThemePreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    localStorage.setItem(STORAGE_KEY, pref);
  }, []);

  const setCustomTheme = useCallback((next: CustomThemeConfig) => {
    const clean = sanitizeCustomTheme(next);
    setCustomThemeState(clean);
    try {
      localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const updateCustomTheme = useCallback((partial: Partial<CustomThemeConfig>) => {
    let computed = DEFAULT_CUSTOM_THEME;
    setCustomThemeState((prev) => {
      computed = sanitizeCustomTheme({ ...prev, ...partial });
      try {
        localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(computed));
      } catch {
        // Ignore storage quota errors
      }
      return computed;
    });
    return computed;
  }, []);

  const resetCustomTheme = useCallback(() => {
    setCustomThemeState(DEFAULT_CUSTOM_THEME);
    try {
      localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(DEFAULT_CUSTOM_THEME));
    } catch {
      // Ignore storage quota errors
    }
    return DEFAULT_CUSTOM_THEME;
  }, []);

  const toggleTheme = useCallback(() => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    setThemePreference(next);
  }, [resolvedTheme, setThemePreference]);

  return (
    <ThemeContext.Provider
      value={{
        preference,
        resolvedTheme,
        customTheme,
        setThemePreference,
        setCustomTheme,
        updateCustomTheme,
        resetCustomTheme,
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
