import React, { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AtSign, CheckCircle2, Eye, EyeOff, Lock, Mail, Moon, Sun, User } from 'lucide-react';
import { authService } from '../services/authService';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { BuzzChatLogo } from '../components/ui/BuzzChatLogo';

export const RegisterPage: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationSentTo, setVerificationSentTo] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  if (!authLoading && user) {
    return <Navigate to="/app" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = fullName.trim();
    const cleanUser = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName) {
      setError('Please enter your full name.');
      return;
    }
    if (cleanUser.length < 2) {
      setError('Username must be at least 2 characters (letters, numbers, underscores).');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await authService.signUp({
        email: cleanEmail,
        password,
        fullName: cleanName,
        username: cleanUser,
      });

      if (result.session) {
        showToast('Account created and signed in.', 'success');
      } else {
        setVerificationSentTo(cleanEmail);
        showToast('Confirmation link sent to your email.', 'success');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!verificationSentTo) return;
    setResending(true);
    try {
      await authService.resendVerificationEmail(verificationSentTo);
      showToast('Confirmation email resent. Check your inbox.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to resend confirmation email.',
        'error'
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--cf-canvas)] text-[var(--cf-ink)] flex flex-col lg:grid lg:grid-cols-12">
      <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between border-r border-[var(--cf-border)] bg-[var(--cf-rail)] p-12 text-[var(--cf-rail-ink)] transition-colors">
        <div>
          <BuzzChatLogo variant="inverted" size="lg" />
        </div>

        <div className="max-w-md space-y-5">
          <h1 className="font-serif-editorial text-3xl font-semibold leading-snug text-balance">
            Feel the buzz, join the chat.
          </h1>
          <p className="text-sm leading-relaxed text-[var(--cf-rail-ink)]/80">
            Register once with email verification to connect with contacts, organize
            group conversations, and sync across devices in real time.
          </p>
        </div>

        <div className="border-t border-[var(--cf-rail-ink)]/15 pt-5 text-xs text-[var(--cf-rail-ink)]/65">
          Verified email required for workspace access
        </div>
      </aside>

      <main className="flex flex-1 flex-col justify-between p-6 sm:p-10 lg:col-span-7">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <BuzzChatLogo size="sm" />
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="ml-auto rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] p-2 text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-6">
          {verificationSentTo ? (
            <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-8">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--cf-accent)] text-[#F5F0E5]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <h2 className="mt-4 font-serif-editorial text-2xl font-semibold">
                Check your inbox
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--cf-muted)]">
                We sent a confirmation link to{' '}
                <span className="font-medium text-[var(--cf-ink)]">
                  {verificationSentTo}
                </span>
                . Click <strong className="font-medium text-[var(--cf-ink)]">Confirm email address</strong> in that email to activate your BuzzChat account.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  to="/login"
                  className="whitespace-nowrap shrink-0 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-sm font-medium text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors"
                >
                  Go to Sign In
                </Link>
                <button
                  type="button"
                  disabled={resending}
                  onClick={handleResend}
                  className="whitespace-nowrap shrink-0 rounded-lg border border-[var(--cf-border)] px-4 py-2 text-sm font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-canvas)] transition-colors disabled:opacity-50"
                >
                  {resending ? 'Sending...' : 'Resend Email'}
                </button>
              </div>

              <div className="mt-5 border-t border-[var(--cf-border)] pt-4">
                <button
                  type="button"
                  onClick={() => setVerificationSentTo(null)}
                  className="text-xs text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
                >
                  Use a different email address
                </button>
              </div>
            </div>
          ) : (
            <>
              <h2 className="font-serif-editorial text-2xl font-semibold text-[var(--cf-ink)]">
                Create an account
              </h2>
              <p className="mt-1.5 text-sm text-[var(--cf-muted)]">
                Set up your profile and verify your email address.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-5 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-4 py-3 text-sm text-[var(--cf-danger)]"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="reg-fullname"
                    className="block text-xs font-medium text-[var(--cf-ink)]"
                  >
                    Full name
                  </label>
                  <div className="relative mt-1.5">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                    <input
                      id="reg-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Clara Vance"
                      className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-username"
                    className="block text-xs font-medium text-[var(--cf-ink)]"
                  >
                    Username
                  </label>
                  <div className="relative mt-1.5">
                    <AtSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                    <input
                      id="reg-username"
                      type="text"
                      required
                      value={username}
                      onChange={(e) =>
                        setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                      }
                      placeholder="claravance"
                      className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-xs font-medium text-[var(--cf-ink)]"
                  >
                    Email address
                  </label>
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="reg-password"
                      className="block text-xs font-medium text-[var(--cf-ink)]"
                    >
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                      <input
                        id="reg-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 8 chars"
                        className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2.5 pl-10 pr-9 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reg-confirm-password"
                      className="block text-xs font-medium text-[var(--cf-ink)]"
                    >
                      Confirm password
                    </label>
                    <div className="relative mt-1.5">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                      <input
                        id="reg-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat password"
                        className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 w-full rounded-lg bg-[var(--cf-accent)] px-4 py-2.5 text-sm font-medium text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cf-accent)] disabled:opacity-60"
                >
                  {submitting ? 'Creating account...' : 'Create Account'}
                </button>
              </form>

              <p className="mt-6 text-center text-sm text-[var(--cf-muted)]">
                Already have an account?{' '}
                <Link
                  to="/login"
                  className="font-medium text-[var(--cf-accent)] hover:underline"
                >
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>

        <div className="text-xs text-[var(--cf-muted)] lg:text-right">
          BuzzChat · Feel the buzz, join the chat.
        </div>
      </main>
    </div>
  );
};
