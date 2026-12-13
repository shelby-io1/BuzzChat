import React, { useEffect, useState } from 'react';
import { BarChart3, Plus, Trash2, X } from 'lucide-react';

interface CreatePollModalProps {
  open: boolean;
  onClose: () => void;
  onCreatePoll: (params: {
    question: string;
    options: string[];
    allowMultiple: boolean;
  }) => Promise<void>;
}

const MAX_OPTIONS = 8;

export const CreatePollModal: React.FC<CreatePollModalProps> = ({
  open,
  onClose,
  onCreatePoll,
}) => {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuestion('');
    setOptions(['', '']);
    setAllowMultiple(false);
    setError(null);
    setSubmitting(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, submitting]);

  if (!open) return null;

  const handleOptionChange = (index: number, value: string) => {
    setOptions((prev) => prev.map((opt, idx) => (idx === index ? value : opt)));
    if (error) setError(null);
  };

  const handleAddOption = () => {
    if (options.length >= MAX_OPTIONS) return;
    setOptions((prev) => [...prev, '']);
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanQuestion = question.trim();
    const cleanOptions = options.map((o) => o.trim()).filter(Boolean);

    if (!cleanQuestion) {
      setError('Please enter a poll question.');
      return;
    }
    if (cleanOptions.length < 2) {
      setError('Please enter at least 2 options.');
      return;
    }

    const uniqueLower = new Set(cleanOptions.map((o) => o.toLowerCase()));
    if (uniqueLower.size !== cleanOptions.length) {
      setError('Poll options must be distinct.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onCreatePoll({
        question: cleanQuestion,
        options: cleanOptions,
        allowMultiple,
      });
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to create poll right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-poll-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="create-poll-title"
                className="font-serif-editorial text-base font-semibold leading-tight"
              >
                Create Poll
              </h2>
              <p className="text-[11px] text-[var(--cf-muted)]">
                Ask a question and vote live in this group
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close create poll modal"
            className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="max-h-[78vh] overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-lg border border-[var(--cf-danger)]/35 bg-[var(--cf-danger-bg)] px-3 py-2 text-xs text-[var(--cf-danger)]">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="poll-question-input"
              className="block text-xs font-semibold text-[var(--cf-ink)] mb-1.5"
            >
              Question
            </label>
            <input
              id="poll-question-input"
              type="text"
              autoFocus
              maxLength={240}
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ask a question..."
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2.5 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--cf-ink)]">
                Options
              </span>
              <span className="text-[11px] text-[var(--cf-muted)] tabular-nums">
                {options.length}/{MAX_OPTIONS}
              </span>
            </div>

            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={opt}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  placeholder={`Option ${idx + 1}`}
                  aria-label={`Option ${idx + 1}`}
                  className="min-w-0 flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3 py-2 text-sm text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(idx)}
                    aria-label={`Remove option ${idx + 1}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)] transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}

            {options.length < MAX_OPTIONS && (
              <button
                type="button"
                onClick={handleAddOption}
                className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--cf-border)] px-3 py-1.5 text-xs font-medium text-[var(--cf-accent)] hover:bg-[var(--cf-surface)] transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add option</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--cf-border)] bg-[var(--cf-surface)] px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-[var(--cf-ink)]">
                Allow multiple answers
              </p>
              <p className="text-[11px] text-[var(--cf-muted)]">
                Let participants vote for more than one option
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={allowMultiple}
              onClick={() => setAllowMultiple((prev) => !prev)}
              className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
                allowMultiple ? 'bg-[var(--cf-accent)]' : 'bg-[var(--cf-border)]'
              }`}
            >
              <span
                className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                  allowMultiple ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] px-4 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Send Poll'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
