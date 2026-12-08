import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--cf-canvas)] p-6 text-[var(--cf-ink)]">
          <div className="max-w-md rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] p-8 text-center">
            <h1 className="font-serif-editorial text-2xl font-semibold">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-[var(--cf-muted)]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 whitespace-nowrap shrink-0 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-sm font-medium text-[#F5F0E5] hover:bg-[var(--cf-accent-hover)] transition-colors"
            >
              Reload BuzzChat
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
