import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, Moon, Sun } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { authService } from '../services/authService';
import { sessionService } from '../services/sessionService';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { BuzzChatLogo } from '../components/ui/BuzzChatLogo';

export const ResetPasswordPage: React.FC = () => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [ready, setReady] = useState(false);
  const [hasRecoverySession, setHasRecoverySession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setReady(true);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      if (data.session) setHasRecoverySession(true);
      setReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY' || Boolean(session)) {
        setHasRecoverySession(true);
        setReady(true);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await authService.updatePassword(password);
      void sessionService.logSecurityEvent(
        'password_changed',
        'Password reset via recovery link'
      );
      setDone(true);
      showToast('Password updated! You can now continue.', 'success');
      setTimeout(() => navigate('/app', { replace: true }), 1400);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--cf-canvas)] text-[var(--cf-ink)] flex flex-col justify-between p-6 sm:p-10">
      <div className="flex items-center justify-between">
        <BuzzChatLogo size="sm" />
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] p-2 text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
        >
          {resolvedTheme === 'dark' ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
      </div>

      <div className="mx-auto my-auto w-full max-w-md py-8">
        <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-8">
          {done ? (
            <div className="text-center space-y-3">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <h1 className="font-serif-editorial text-2xl font-semibold">
                Password updated
              </h1>
              <p className="text-sm text-[var(--cf-muted)]">
                Redirecting you into BuzzChat...
              </p>
            </div>
          ) : !ready ? (
            <p className="text-center text-sm text-[var(--cf-muted)]">
              Verifying your recovery link...
            </p>
          ) : !hasRecoverySession ? (
            <div className="space-y-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--cf-danger-bg)] text-[var(--cf-danger)]">
                <KeyRound className="h-5 w-5" />
              </div>
              <h1 className="font-serif-editorial text-2xl font-semibold">
                Reset link expired or invalid
              </h1>
              <p className="text-sm leading-relaxed text-[var(--cf-muted)]">
                Request a fresh password reset email from the sign-in screen.
              </p>
              <Link
                to="/login"
                className="inline-flex w-full items-center justify-center rounded-lg bg-[var(--cf-accent)] px-4 py-2.5 text-sm font-medium text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)]"
              >
                Back to Sign In
              </Link>
            </div>
          ) : (
            <>
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]">
                <KeyRound className="h-5 w-5" />
              </div>
              <h1 className="mt-4 font-serif-editorial text-2xl font-semibold">
                Choose a new password
              </h1>
              <p className="mt-1.5 text-sm text-[var(--cf-muted)]">
                Enter a strong password of at least 8 characters.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-4 py-3 text-sm text-[var(--cf-danger)]"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="reset-password"
                    className="block text-xs font-medium text-[var(--cf-ink)]"
                  >
                    New password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                    <input
                      id="reset-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] py-2.5 pl-10 pr-10 text-sm text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--cf-muted)]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reset-password-confirm"
                    className="block text-xs font-medium text-[var(--cf-ink)]"
                  >
                    Confirm new password
                  </label>
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                    <input
                      id="reset-password-confirm"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat new password"
                      className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[var(--cf-accent)] px-4 py-2.5 text-sm font-medium text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-60"
                >
                  {submitting ? 'Updating password...' : 'Update Password'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      <div className="text-center text-xs text-[var(--cf-muted)]">
        BuzzChat · Feel the buzz, join the chat.
      </div>
    </div>
  );
};
