import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { authService } from '../services/authService';
import { settingsService } from '../services/settingsService';
import { useTheme } from './ThemeContext';
import { sanitizeCustomTheme } from '../utils/themePresets';
import type { Profile, UserSettings } from '../types/chat';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  settings: UserSettings | null;
  loading: boolean;
  hydratingProfile: boolean;
  profileError: string | null;
  refreshProfile: () => Promise<void>;
  updateLocalProfile: (next: Profile) => void;
  updateUserSettings: (
    updates: Partial<Omit<UserSettings, 'user_id' | 'updated_at'>>
  ) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [hydratingProfile, setHydratingProfile] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const {
    setThemePreference,
    setCustomTheme,
    bindUserSession,
    applyUserThemeFromDb,
    clearUserSession,
  } = useTheme();
  const inFlightHydrationRef = useRef<{ userId: string; promise: Promise<void> } | null>(null);
  const lastUserIdRef = useRef<string | null>(null);

  const hydrateUserData = useCallback(
    async (nextSession: Session | null, force = false) => {
      if (!nextSession?.user) {
        const prevUid = lastUserIdRef.current ?? undefined;
        lastUserIdRef.current = null;
        clearUserSession(prevUid);
        setProfile(null);
        setSettings(null);
        setProfileError(null);
        setHydratingProfile(false);
        inFlightHydrationRef.current = null;
        return;
      }

      const uid = nextSession.user.id;
      lastUserIdRef.current = uid;
      bindUserSession(uid);
      if (!force && inFlightHydrationRef.current?.userId === uid) {
        return inFlightHydrationRef.current.promise;
      }

      setHydratingProfile(true);
      setProfileError(null);

      const run = (async () => {
        try {
          const [userProfile, userSettings] = await Promise.all([
            authService.ensureProfile(
              uid,
              nextSession.user.email,
              nextSession.user.user_metadata
            ),
            settingsService.getOrCreateSettings(uid),
          ]);
          setProfile(userProfile);
          setSettings(userSettings);
          applyUserThemeFromDb(uid, userSettings.theme, userSettings.custom_theme);
        } catch (err: unknown) {
          const message =
            err instanceof Error
              ? err.message
              : typeof err === 'object' && err && 'message' in err
                ? String((err as { message: unknown }).message)
                : 'Unable to load your profile.';
          console.error('Failed to hydrate profile/settings:', err);
          setProfileError(message);
        } finally {
          setHydratingProfile(false);
          if (inFlightHydrationRef.current?.userId === uid) {
            inFlightHydrationRef.current = null;
          }
        }
      })();

      inFlightHydrationRef.current = { userId: uid, promise: run };
      return run;
    },
    [bindUserSession, applyUserThemeFromDb, clearUserSession]
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      await hydrateUserData(data.session);
      if (mounted) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (event === 'INITIAL_SESSION') return;
      void hydrateUserData(nextSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [hydrateUserData]);

  const refreshProfile = useCallback(async () => {
    if (!session?.user) return;
    await hydrateUserData(session, true);
  }, [session, hydrateUserData]);

  const updateLocalProfile = useCallback((next: Profile) => {
    setProfile(next);
    setProfileError(null);
  }, []);

  const updateUserSettings = useCallback(
    async (updates: Partial<Omit<UserSettings, 'user_id' | 'updated_at'>>) => {
      if (!session?.user) return;
      const updated = await settingsService.updateSettings(session.user.id, updates);
      setSettings(updated);
      if (updates.custom_theme) {
        setCustomTheme(sanitizeCustomTheme(updates.custom_theme));
      }
      if (updates.theme) {
        setThemePreference(updates.theme);
      }
    },
    [session, setThemePreference, setCustomTheme]
  );

  const signOut = useCallback(async () => {
    const uid = session?.user?.id;
    if (uid) {
      await authService
        .updateProfile(uid, { last_seen_at: new Date().toISOString() })
        .catch(() => undefined);
    }
    await authService.signOut();
    lastUserIdRef.current = null;
    clearUserSession(uid);
    setSession(null);
    setProfile(null);
    setSettings(null);
    setProfileError(null);
  }, [session, clearUserSession]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        settings,
        loading,
        hydratingProfile,
        profileError,
        refreshProfile,
        updateLocalProfile,
        updateUserSettings,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
