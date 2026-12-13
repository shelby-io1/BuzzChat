import React, { useMemo, useState } from 'react';
import { BarChart3, Check, ChevronDown, ChevronUp, Lock } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import type { Poll } from '../../types/chat';

export interface AnonymousMaskEntry {
  alias: string;
  emoji: string;
  color: string;
}

interface PollCardProps {
  poll: Poll;
  currentUserId: string;
  isOwn: boolean;
  canClose: boolean;
  anonymousMembersMap?: Map<string, AnonymousMaskEntry>;
  onVote: (params: {
    pollId: string;
    optionId: string;
    allowMultiple: boolean;
    alreadyVoted: boolean;
  }) => Promise<void>;
  onClosePoll: (pollId: string) => Promise<void>;
}

export const PollCard: React.FC<PollCardProps> = ({
  poll,
  currentUserId,
  isOwn,
  canClose,
  anonymousMembersMap,
  onVote,
  onClosePoll,
}) => {
  const [votingOptionId, setVotingOptionId] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [showVoters, setShowVoters] = useState(false);

  const votesByOption = useMemo(() => {
    const map = new Map<string, typeof poll.votes>();
    for (const opt of poll.options) {
      map.set(opt.id, []);
    }
    for (const v of poll.votes) {
      const list = map.get(v.option_id);
      if (list) list.push(v);
    }
    return map;
  }, [poll.options, poll.votes]);

  const totalVotes = poll.votes.length;
  const uniqueVoterCount = useMemo(
    () => new Set(poll.votes.map((v) => v.user_id)).size,
    [poll.votes]
  );

  const handleOptionClick = async (optionId: string, alreadyVoted: boolean) => {
    if (poll.is_closed || votingOptionId) return;
    setVotingOptionId(optionId);
    try {
      await onVote({
        pollId: poll.id,
        optionId,
        allowMultiple: poll.allow_multiple,
        alreadyVoted,
      });
    } finally {
      setVotingOptionId(null);
    }
  };

  const handleClose = async () => {
    if (poll.is_closed || closing) return;
    setClosing(true);
    try {
      await onClosePoll(poll.id);
    } finally {
      setClosing(false);
    }
  };

  return (
    <div
      className="min-w-[235px] max-w-[305px] space-y-2.5"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Poll Header */}
      <div className="space-y-0.5">
        <div
          className={`flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide ${
            isOwn ? 'text-[var(--cf-bubble-out-ink)]/75' : 'text-[var(--cf-accent)]'
          }`}
        >
          <BarChart3 className="h-3.5 w-3.5 shrink-0" />
          <span>
            {poll.is_closed
              ? 'Poll Closed'
              : poll.allow_multiple
                ? 'Select one or more'
                : 'Select one'}
          </span>
        </div>
        <p className="text-[14.5px] font-semibold leading-snug break-words">
          {poll.question}
        </p>
      </div>

      {/* Options */}
      <div className="space-y-1.5">
        {poll.options.map((option) => {
          const optVotes = votesByOption.get(option.id) ?? [];
          const count = optVotes.length;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const myVoted = optVotes.some((v) => v.user_id === currentUserId);
          const isBusy = votingOptionId === option.id;

          return (
            <button
              key={option.id}
              type="button"
              disabled={poll.is_closed || Boolean(votingOptionId)}
              onClick={() => void handleOptionClick(option.id, myVoted)}
              className={`group/opt relative w-full overflow-hidden rounded-lg border px-2.5 py-2 text-left transition-all ${
                poll.is_closed ? 'cursor-default' : 'cursor-pointer'
              } ${
                isOwn
                  ? myVoted
                    ? 'border-[var(--cf-bubble-out-ink)]/65 bg-[var(--cf-bubble-out-ink)]/14'
                    : 'border-[var(--cf-bubble-out-ink)]/22 bg-[var(--cf-bubble-out-ink)]/6 hover:bg-[var(--cf-bubble-out-ink)]/12'
                  : myVoted
                    ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)]/10'
                    : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]/70 hover:bg-[var(--cf-surface)]'
              } ${isBusy ? 'opacity-70' : ''}`}
            >
              {/* Animated percentage bar */}
              <div
                aria-hidden="true"
                style={{ width: `${pct}%` }}
                className={`pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-300 ${
                  isOwn
                    ? myVoted
                      ? 'bg-[var(--cf-bubble-out-ink)]/20'
                      : 'bg-[var(--cf-bubble-out-ink)]/12'
                    : myVoted
                      ? 'bg-[var(--cf-accent)]/18'
                      : 'bg-[var(--cf-accent)]/10'
                }`}
              />

              <div className="relative flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-4.5 w-4.5 shrink-0 items-center justify-center border transition-colors ${
                      poll.allow_multiple ? 'rounded-[4px]' : 'rounded-full'
                    } ${
                      myVoted
                        ? isOwn
                          ? 'border-[var(--cf-bubble-out-ink)] bg-[var(--cf-bubble-out-ink)] text-[var(--cf-bubble-out)]'
                          : 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink,#F5F0E5)]'
                        : isOwn
                          ? 'border-[var(--cf-bubble-out-ink)]/50'
                          : 'border-[var(--cf-muted)]/60'
                    }`}
                  >
                    {myVoted && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                  <span className="truncate text-[13px] font-medium">
                    {option.label}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums opacity-85">
                  <span>{count}</span>
                  {totalVotes > 0 && (
                    <span className="opacity-70">{pct}%</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Footer: Vote count + View votes + Close poll */}
      <div
        className={`flex items-center justify-between gap-2 pt-0.5 text-[11px] ${
          isOwn ? 'text-[var(--cf-bubble-out-ink)]/80' : 'text-[var(--cf-muted)]'
        }`}
      >
        <span className="tabular-nums">
          {uniqueVoterCount === 0
            ? 'No votes yet'
            : `${uniqueVoterCount} ${uniqueVoterCount === 1 ? 'voter' : 'voters'}${
                poll.allow_multiple && totalVotes !== uniqueVoterCount
                  ? ` · ${totalVotes} votes`
                  : ''
              }`}
        </span>

        <div className="flex items-center gap-2">
          {totalVotes > 0 && (
            <button
              type="button"
              onClick={() => setShowVoters((prev) => !prev)}
              className="inline-flex items-center gap-0.5 font-semibold underline-offset-2 hover:underline"
            >
              <span>{showVoters ? 'Hide' : 'View votes'}</span>
              {showVoters ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
          )}
          {canClose && !poll.is_closed && (
            <button
              type="button"
              disabled={closing}
              onClick={() => void handleClose()}
              className="inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline disabled:opacity-50"
            >
              <Lock className="h-3 w-3" />
              <span>{closing ? 'Closing...' : 'Close'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Voter Breakdown */}
      {showVoters && totalVotes > 0 && (
        <div
          className={`space-y-2 rounded-lg border p-2.5 text-xs ${
            isOwn
              ? 'border-[var(--cf-bubble-out-ink)]/20 bg-[var(--cf-bubble-out-ink)]/8'
              : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]'
          }`}
        >
          {poll.options.map((opt) => {
            const voters = votesByOption.get(opt.id) ?? [];
            if (voters.length === 0) return null;
            return (
              <div key={opt.id} className="space-y-1">
                <p className="font-semibold text-[11px] opacity-85 truncate">
                  {opt.label} ({voters.length})
                </p>
                <div className="space-y-1">
                  {voters.map((v) => {
                    const anon = anonymousMembersMap?.get(v.user_id);
                    return (
                      <div key={v.id} className="flex items-center gap-1.5">
                        {anonymousMembersMap ? (
                          <span
                            style={{ backgroundColor: anon?.color ?? '#6366F1' }}
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] select-none"
                          >
                            {anon?.emoji ?? '🎭'}
                          </span>
                        ) : (
                          <Avatar
                            name={v.voter?.full_name || 'Member'}
                            src={v.voter?.avatar_url}
                            size="xs"
                          />
                        )}
                        <span className="truncate text-[11.5px]">
                          {anonymousMembersMap
                            ? anon?.alias || 'Mystery Member'
                            : v.voter?.full_name || 'Member'}
                          {v.user_id === currentUserId ? ' (You)' : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
