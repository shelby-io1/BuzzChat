import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, User, Moon, Sun, ArrowRight } from 'lucide-react';
import { authService } from '../services/authService';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { BuzzChatLogo } from '../components/ui/BuzzChatLogo';

export const LoginPage: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resending, setResending] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [sendingReset, setSendingReset] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  if (!authLoading && user) {
    return <Navigate to="/app" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNeedsVerification(false);
    setOtpCode('');

    if (!identifier.trim() || !password) {
      setError('Please enter both your email or username and password.');
      return;
    }

    setSubmitting(true);
    try {
      await authService.signIn(identifier, password);
      showToast('Signed in to BuzzChat.', 'success');
      navigate('/app', { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in.';
      if (msg.toLowerCase().includes('email not confirmed')) {
        setNeedsVerification(true);
        setError('Your email address has not been verified yet.');
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!identifier.trim()) return;
    setResending(true);
    try {
      await authService.resendVerificationEmail(identifier);
      showToast('Verification code sent. Check your inbox.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not resend verification code.',
        'error'
      );
    } finally {
      setResending(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) return;
    const cleaned = otpCode.replace(/\D/g, '');
    if (cleaned.length < 6) {
      setError('Please enter the verification code from your email.');
      return;
    }

    setVerifyingOtp(true);
    setError(null);
    try {
      await authService.verifyEmailOtp(identifier, cleaned);
      showToast('Email verified! Signed in to BuzzChat.', 'success');
      navigate('/app', { replace: true });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Invalid or expired verification code.'
      );
      setNeedsVerification(true);
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = resetIdentifier.trim() || identifier.trim();
    if (!target) {
      setError('Enter your email address or username to reset your password.');
      return;
    }
    setSendingReset(true);
    setError(null);
    try {
      await authService.requestPasswordReset(target);
      setResetSent(true);
      showToast(
        'If an account matches that email or username, a password reset link has been sent.',
        'success'
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to send password reset email.'
      );
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--cf-canvas)] text-[var(--cf-ink)] flex flex-col lg:grid lg:grid-cols-12">
      {/* Editorial Left Column (Matches Active Theme Rail) */}
      <aside className="hidden lg:flex lg:col-span-5 flex-col justify-between border-r border-[var(--cf-border)] bg-[var(--cf-rail)] p-12 text-[var(--cf-rail-ink)] transition-colors">
        <div>
          <BuzzChatLogo variant="inverted" size="lg" />
        </div>

        <div className="max-w-md space-y-5">
          <h1 className="font-serif-editorial text-3xl font-semibold leading-snug text-balance">
            Feel the buzz, join the chat.
          </h1>
          <p className="text-sm leading-relaxed text-[var(--cf-rail-ink)]/80">
            Direct threads, organized group spaces, shared documents, and instant read
            receipts—crafted with deliberate typography and calm matte surfaces.
          </p>
        </div>

        <div className="border-t border-[var(--cf-rail-ink)]/15 pt-5 text-xs text-[var(--cf-rail-ink)]/65">
          Protected by Supabase Authentication &amp; Row Level Security
        </div>
      </aside>

      {/* Form Column */}
      <main className="flex flex-1 flex-col justify-between p-6 sm:p-10 lg:col-span-7">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <BuzzChatLogo size="sm" />
          </div>
          <div className="ml-auto flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] p-2 text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-accent)]"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-8">
          <h2 className="font-serif-editorial text-2xl font-semibold text-[var(--cf-ink)]">
            Sign in to your workspace
          </h2>
          <p className="mt-1.5 text-sm text-[var(--cf-muted)]">
            Enter your email address or username and password to continue.
          </p>

          {(error || needsVerification) && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-[var(--cf-danger)]/40 bg-[var(--cf-danger-bg)] px-4 py-3 text-sm text-[var(--cf-danger)]"
            >
              {error && <p>{error}</p>}
              {needsVerification && (
                <form onSubmit={handleVerifyOtp} className={error ? 'mt-3 space-y-2.5' : 'space-y-2.5'} noValidate>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={10}
                      value={otpCode}
                      onChange={(e) =>
                        setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      placeholder="Enter verification code"
                      className="min-w-0 flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 font-mono text-sm tracking-[0.2em] text-[var(--cf-ink)] placeholder:font-sans placeholder:tracking-normal placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
                    />
                    <button
                      type="submit"
                      disabled={verifyingOtp || otpCode.length < 6}
                      className="shrink-0 rounded-lg bg-[var(--cf-accent)] px-3.5 py-2 text-xs font-medium text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
                    >
                      {verifyingOtp ? 'Verifying...' : 'Verify'}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={resending}
                    onClick={handleResendVerification}
                    className="text-xs font-semibold underline hover:opacity-80 disabled:opacity-50"
                  >
                    {resending ? 'Sending...' : 'Resend verification code'}
                  </button>
                </form>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-identifier"
                className="block text-xs font-medium text-[var(--cf-ink)]"
              >
                Email or username
              </label>
              <div className="relative mt-1.5">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="name@example.com or @username"
                  className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-[var(--cf-ink)]"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotOpen((prev) => !prev);
                    setResetIdentifier(identifier);
                    setResetSent(false);
                  }}
                  className="text-xs font-medium text-[var(--cf-accent)] hover:underline"
                >
                  {forgotOpen ? 'Cancel reset' : 'Forgot password?'}
                </button>
              </div>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--cf-muted)]" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2.5 pl-10 pr-10 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--cf-muted)] hover:text-[var(--cf-ink)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--cf-accent)] px-4 py-2.5 text-sm font-medium text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cf-accent)] disabled:opacity-60"
            >
              <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          {forgotOpen && (
            <form
              onSubmit={handleRequestPasswordReset}
              className="mt-4 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-4 space-y-3"
              noValidate
            >
              <div>
                <p className="text-xs font-semibold text-[var(--cf-ink)]">
                  Reset your password
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--cf-muted)]">
                  Enter your email address or username and we&apos;ll email you a recovery link.
                </p>
              </div>
              {resetSent ? (
                <p className="rounded-lg bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-accent)] font-medium">
                  Check your inbox for your BuzzChat password reset link.
                </p>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={resetIdentifier}
                    onChange={(e) => setResetIdentifier(e.target.value)}
                    placeholder="name@example.com or @username"
                    className="min-w-0 flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-2 text-xs text-[var(--cf-ink)] focus:border-[var(--cf-accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingReset}
                    className="shrink-0 rounded-lg bg-[var(--cf-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
                  >
                    {sendingReset ? 'Sending...' : 'Send Link'}
                  </button>
                </div>
              )}
            </form>
          )}

          <p className="mt-6 text-center text-sm text-[var(--cf-muted)]">
            New to BuzzChat?{' '}
            <Link
              to="/register"
              className="font-medium text-[var(--cf-accent)] hover:underline"
            >
              Create an account
            </Link>
          </p>
        </div>

        <div className="text-xs text-[var(--cf-muted)] lg:text-right">
          BuzzChat · Feel the buzz, join the chat.
        </div>
      </main>
    </div>
  );
};
