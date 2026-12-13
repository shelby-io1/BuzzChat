import React, { useEffect, useState } from 'react';
import { Check, ListPlus, Plus, Trash2, X } from 'lucide-react';
import type { ChatList } from '../../types/chat';

interface ChatListsModalProps {
  open: boolean;
  conversationTitle: string;
  conversationId: string | null;
  chatLists: ChatList[];
  onToggleInList: (listId: string, conversationId: string, currentlyInList: boolean) => Promise<void>;
  onCreateList: (name: string) => Promise<ChatList | null>;
  onDeleteList: (listId: string) => Promise<void>;
  onClose: () => void;
}

export const ChatListsModal: React.FC<ChatListsModalProps> = ({
  open,
  conversationTitle,
  conversationId,
  chatLists,
  onToggleInList,
  onCreateList,
  onDeleteList,
  onClose,
}) => {
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyListId, setBusyListId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setNewName('');
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !conversationId) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean || creating) return;
    setCreating(true);
    try {
      const created = await onCreateList(clean);
      setNewName('');
      if (created) {
        await onToggleInList(created.id, conversationId, false);
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="chat-lists-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] text-[var(--cf-ink)] shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ListPlus className="h-4 w-4 shrink-0 text-[var(--cf-accent)]" />
              <h2
                id="chat-lists-modal-title"
                className="font-serif-editorial text-base font-semibold"
              >
                Add to List
              </h2>
            </div>
            <p className="mt-0.5 truncate text-xs text-[var(--cf-muted)]">
              {conversationTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-surface)] hover:text-[var(--cf-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--cf-border)]/70">
          {chatLists.length === 0 ? (
            <p className="p-6 text-center text-xs leading-relaxed text-[var(--cf-muted)]">
              No custom lists yet. Create one below (e.g. Work, Family, Friends) to organize your chats.
            </p>
          ) : (
            chatLists.map((list) => {
              const inList = list.conversation_ids.includes(conversationId);
              const busy = busyListId === list.id;
              return (
                <div
                  key={list.id}
                  className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-[var(--cf-surface)] transition-colors"
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusyListId(list.id);
                      try {
                        await onToggleInList(list.id, conversationId, inList);
                      } finally {
                        setBusyListId(null);
                      }
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:opacity-50"
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                        inList
                          ? 'border-[var(--cf-accent)] bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                          : 'border-[var(--cf-border)] bg-[var(--cf-surface)]'
                      }`}
                    >
                      {inList && <Check className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--cf-ink)]">
                        {list.name}
                      </p>
                      <p className="text-[11px] text-[var(--cf-muted)] tabular-nums">
                        {list.conversation_ids.length}{' '}
                        {list.conversation_ids.length === 1 ? 'chat' : 'chats'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusyListId(list.id);
                      try {
                        await onDeleteList(list.id);
                      } finally {
                        setBusyListId(null);
                      }
                    }}
                    title={`Delete "${list.name}" list`}
                    aria-label={`Delete ${list.name} list`}
                    className="rounded-md p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-danger-bg)] hover:text-[var(--cf-danger)] transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <form
          onSubmit={handleCreate}
          className="flex items-center gap-2 border-t border-[var(--cf-border)] bg-[var(--cf-surface)] p-3"
        >
          <input
            type="text"
            maxLength={32}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New list name (e.g. Work)..."
            className="min-w-0 flex-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-3 py-1.5 text-xs text-[var(--cf-ink)] placeholder:text-[var(--cf-muted)] focus:border-[var(--cf-accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--cf-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--cf-accent-ink)] hover:bg-[var(--cf-accent-hover)] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{creating ? 'Adding...' : 'Create'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
