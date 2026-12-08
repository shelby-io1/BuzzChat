import React from 'react';
import { Database, KeyRound, ShieldCheck, Sun, Moon } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { BuzzChatLogo } from '../ui/BuzzChatLogo';

export const SupabaseSetupView: React.FC = () => {
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-[var(--cf-canvas)] text-[var(--cf-ink)] flex flex-col justify-between p-6 md:p-12">
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between border-b border-[var(--cf-border)] pb-4">
        <BuzzChatLogo size="sm" />
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-1.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
        >
          {resolvedTheme === 'dark' ? (
            <>
              <Sun className="h-3.5 w-3.5" />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5" />
              <span>Dark Mode</span>
            </>
          )}
        </button>
      </header>

      <main className="mx-auto my-10 w-full max-w-2xl rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-8">
        <p className="text-xs font-medium text-[var(--cf-accent)]">
          Environment Configuration Required
        </p>
        <h1 className="mt-2 font-serif-editorial text-2xl font-semibold text-balance">
          Connect your Supabase project to launch BuzzChat
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--cf-muted)]">
          BuzzChat uses Supabase Authentication, PostgreSQL with Row Level Security,
          Realtime channels, and Storage. Add your project&apos;s public environment
          variables and apply the included SQL migration before signing in.
        </p>

        <div className="mt-6 space-y-4 border-t border-[var(--cf-border)] pt-6">
          <div className="flex items-start gap-3">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">
                1. Configure Frontend Environment Variables
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--cf-muted)]">
                Set these keys in your local environment or Vercel Project Settings
                (never expose your service-role key to the browser):
              </p>
              <pre className="mt-2 overflow-x-auto rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-3 text-xs text-[var(--cf-ink)]">
{`VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-anon-key`}
              </pre>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">
                2. Apply Database Schema &amp; Storage Buckets
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--cf-muted)]">
                Open your Supabase SQL Editor and execute the complete migration script at{' '}
                <code className="rounded bg-[var(--cf-canvas)] px-1.5 py-0.5 text-[11px]">
                  supabase/schema.sql
                </code>
                . It provisions all tables, indexes, triggers, RLS policies, Realtime
                publications, and Storage buckets.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">
                3. Enable Email Verification Redirects
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--cf-muted)]">
                In Supabase Authentication URL Configuration, add your app URL (and{' '}
                <code className="rounded bg-[var(--cf-canvas)] px-1.5 py-0.5 text-[11px]">
                  /login
                </code>
                ) to Redirect URLs so email verification returns cleanly to BuzzChat.
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="mx-auto w-full max-w-4xl border-t border-[var(--cf-border)] pt-4 text-xs text-[var(--cf-muted)]">
        BuzzChat · Feel the buzz, join the chat.
      </footer>
    </div>
  );
};
