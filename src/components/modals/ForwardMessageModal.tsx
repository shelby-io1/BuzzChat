import React, { useEffect, useMemo, useState } from 'react';
import { Check, Forward, Search, Send, Users, X } from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { getConversationDisplay } from '../../utils/conversationHelpers';
import { formatCallLogPreview } from '../../utils/callHelpers';
import type { Contact, Conversation, Message } from '../../types/chat';

interface ForwardMessageModalProps {
  open: boolean;
  message: Message | null;
  conversations: Conversation[];
  contactsMap: Map<string, Contact>;
  currentUserId: string;
  blockedUserIds: Set<string>;
  onClose: () => void;
  onConfirmForward: (targetConversationIds: string[]) => Promise<void>;
}

export const ForwardMessageModal: React.FC<ForwardMessageModalProps> = ({
  open,
  message,
  conversations,
  contactsMap,
  currentUserId,
  blockedUserIds,
  onClose,
  onConfirmForward,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [forwarding, setForwarding] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIds(new Set());
    setForwarding(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !forwarding) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, forwarding]);

  const isPollMessage = Boolean(message?.poll);

  const eligibleConversations = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations
      .filter((conv) => {
        if (isPollMessage && conv.type !== 'group') {
          return false;
        }
        if (conv.type === 'direct' && conv.request_status === 'pending') {
          return false;
        }
        const myMem = conv.members.find((m) => m.user_id === currentUserId);
        if (myMem?.deleted_at) return false;

        if (conv.type === 'direct') {
          const other = conv.members.find((m) => m.user_id !== currentUserId);
          if (other && blockedUserIds.has(other.user_id)) return false;
        }
        return true;
      })
      .map((conv) => ({
        conv,
        display: getConversationDisplay(conv, currentUserId, contactsMap),
      }))
      .filter(({ display }) => {
        if (!q) return true;
        return (
          display.title.toLowerCase().includes(q) ||
          (display.otherProfile?.username ?? '').toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          new Date(b.conv.last_message_at).getTime() -
          new Date(a.conv.last_message_at).getTime()
      );
  }, [conversations, contactsMap, currentUserId, blockedUserIds, query, isPollMessage]);

  if (!open || !message) return null;

  const toggleSelect = (convId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(convId)) next.delete(convId);
      else next.add(convId);
      return next;
    });
  };

  const handleConfirm = async () => {
    if (selectedIds.size === 0 || forwarding) return;
    setForwarding(true);
    try {
      await onConfirmForward(Array.from(selectedIds));
      onClose();
    } finally {
      setForwarding(false);
    }
  };

  const previewText =
    formatCallLogPreview(message.content) ||
    message.content ||
    (message.attachments && message.attachments.length > 0
      ? message.attachments[0].kind === 'image'
        ? 'Photo attachment'
        : message.attachments[0].file_name
      : 'Message');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="forward-message-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!forwarding) onClose();
      }}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--cf-accent)]/15 text-[var(--cf-accent)]">
              <Forward className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="forward-message-title"
                className="font-serif-editorial text-base font-semibold leading-tight"
              >
                Forward Message
              </h2>
              <p className="text-[11px] text-[var(--cf-muted)]">
                {isPollMessage
                  ? 'Polls can only be forwarded to group chats'
                  : 'Select one or more chats or groups'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={forwarding}
            onClick={onClose}
            aria-label="Close forward modal"
            className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Message Preview */}
        <div className="border-b border-[var(--cf-border)] bg-[var(--cf-surface)]/50 px-5 py-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--cf-muted)]">
            Forwarding
          </p>
          <p className="mt-0.5 truncate text-xs text-[var(--cf-ink)]">
            {previewText}
          </p>
        </div>

        {/* Search */}
        <div className="px-4 pt-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--cf-muted)]" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isPollMessage ? 'Search groups...' : 'Search chats and groups...'}
              className="w-full rounded-lg border border-[var(--cf-border)] bg-[var(--cf-surface)] py-2 pl-8.5 pr-3 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--cf-accent)]"
            />
          </div>
        </div>

        {/* Conversation List */}
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 space-y-1">
          {eligibleConversations.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--cf-muted)]">
              {isPollMessage ? 'No group chats found.' : 'No matching chats found.'}
            </div>
          ) : (
            eligibleConversations.map(({ conv, display }) => {
              const checked = selectedIds.has(conv.id);
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => toggleSelect(conv.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                    checked
                      ? 'bg-[var(--cf-accent)]/12 border border-[var(--cf-accent)]/40'
                      : 'border border-transparent hover:bg-[var(--cf-surface)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar
                      name={display.title}
                      src={display.avatarUrl}
                      size="sm"
                      isGroup={display.isGroup}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                        {display.title}
                      </p>
                      <p className="flex items-center gap-1 truncate text-[11px] text-[var(--cf-muted)]">
                        {display.isGroup ? (
                          <>
                            <Users className="h-3 w-3 shrink-0" />
                            <span>{conv.members.length} members</span>
                          </>
                        ) : (
                          <span>@{display.otherProfile?.username || 'chat'}</span>
                        )}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      checked
                        ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink,#F5F0E5)]'
                        : 'border-[var(--cf-border)] bg-[var(--cf-canvas)]'
                    }`}
                  >
                    {checked && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--cf-border)] bg-[var(--cf-surface)] px-5 py-3">
          <span className="text-xs text-[var(--cf-muted)] tabular-nums">
            {selectedIds.size === 0
              ? 'None selected'
              : `${selectedIds.size} ${selectedIds.size === 1 ? 'chat' : 'chats'} selected`}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={forwarding}
              onClick={onClose}
              className="rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3.5 py-2 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0 || forwarding}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cf-accent)] px-4 py-2 text-xs font-semibold text-[var(--cf-accent-ink,#F5F0E5)] hover:bg-[var(--cf-accent-hover)] transition-colors disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {forwarding
                  ? 'Forwarding...'
                  : selectedIds.size > 1
                    ? `Forward (${selectedIds.size})`
                    : 'Forward'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
