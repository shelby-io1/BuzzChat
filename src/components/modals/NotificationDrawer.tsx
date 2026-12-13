import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCheck,
  MessageSquare,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatConversationDate } from '../../utils/formatters';
import type { AppNotification } from '../../types/chat';

interface NotificationDrawerProps {
  open: boolean;
  notifications: AppNotification[];
  loading: boolean;
  missingTable: boolean;
  onClose: () => void;
  onSelectNotification: (notification: AppNotification) => void;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const NotificationDrawer: React.FC<NotificationDrawerProps> = ({
  open,
  notifications,
  loading,
  missingTable,
  onClose,
  onSelectNotification,
  onMarkRead,
  onMarkAllRead,
  onDelete,
}) => {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [markingAll, setMarkingAll] = useState(false);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const visible =
    filter === 'unread' ? notifications.filter((n) => !n.is_read) : notifications;

  const handleMarkAll = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setMarkingAll(false);
    }
  };

  const renderIcon = (type: AppNotification['type']) => {
    if (type === 'moderation_warning' || type === 'security_alert') {
      return <ShieldAlert className="h-4 w-4 text-[var(--cf-danger)]" />;
    }
    if (type === 'reaction' || type === 'status_interaction') {
      return <Sparkles className="h-4 w-4 text-[var(--cf-accent)]" />;
    }
    return <MessageSquare className="h-4 w-4 text-[var(--cf-accent)]" />;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-[var(--cf-border)] bg-[var(--cf-surface)] text-[var(--cf-ink)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--cf-border)] px-4 py-3.5">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--cf-accent)]" />
            <h2 className="font-serif-editorial text-lg font-semibold">
              Notifications
            </h2>
            {unreadCount > 0 && (
              <span className="rounded-full bg-[var(--cf-accent)] px-2 py-0.5 text-[11px] font-semibold text-[var(--cf-accent-ink)] tabular-nums">
                {unreadCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={() => void handleMarkAll()}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--cf-border)] bg-[var(--cf-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--cf-ink)] hover:bg-[var(--cf-surface-hover)] disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="rounded-lg p-1.5 text-[var(--cf-muted)] hover:bg-[var(--cf-surface-hover)] hover:text-[var(--cf-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 border-b border-[var(--cf-border)] px-4 py-2">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
              filter === 'all'
                ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface-hover)]'
            }`}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
              filter === 'unread'
                ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                : 'text-[var(--cf-muted)] hover:bg-[var(--cf-surface-hover)]'
            }`}
          >
            Unread ({unreadCount})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {missingTable ? (
            <div className="p-5">
              <div className="rounded-xl border border-[var(--cf-border)] bg-[var(--cf-canvas)] p-4 text-xs text-[var(--cf-muted)] leading-relaxed">
                Run migration <code className="font-mono">002_phase1_delivery_and_notifications.sql</code> in Supabase to enable the persistent Notification Center.
              </div>
            </div>
          ) : loading ? (
            <div className="p-4 space-y-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-16 animate-pulse rounded-xl bg-[var(--cf-canvas)]"
                />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <BellOff className="h-8 w-8 text-[var(--cf-muted)]/60" />
              <p className="mt-3 text-sm font-medium text-[var(--cf-ink)]">
                {filter === 'unread' ? 'All caught up' : 'No notifications yet'}
              </p>
              <p className="mt-1 text-xs text-[var(--cf-muted)]">
                Mentions, replies, reactions, and security alerts appear here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--cf-border)]">
              {visible.map((notif) => (
                <div
                  key={notif.id}
                  className={`flex items-start gap-3 px-4 py-3 transition-colors hover:bg-[var(--cf-surface-hover)] ${
                    !notif.is_read ? 'bg-[var(--cf-accent)]/8' : ''
                  }`}
                >
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--cf-canvas)] border border-[var(--cf-border)]">
                    {renderIcon(notif.type)}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!notif.is_read) void onMarkRead(notif.id);
                      onSelectNotification(notif);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-[var(--cf-ink)]">
                        {notif.title}
                      </p>
                      <span className="shrink-0 text-[10px] text-[var(--cf-muted)]">
                        {formatConversationDate(notif.created_at)}
                      </span>
                    </div>
                    {notif.body && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-[var(--cf-muted)]">
                        {notif.body}
                      </p>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDelete(notif.id)}
                    aria-label="Delete notification"
                    title="Delete"
                    className="shrink-0 rounded-md p-1 text-[var(--cf-muted)] hover:bg-[var(--cf-canvas)] hover:text-[var(--cf-danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
