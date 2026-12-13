import React from 'react';
import {
  Bell,
  LogOut,
  MessageSquare,
  Phone,
  Search,
  Shield,
  UserCircle2,
  Users,
  Zap,
} from 'lucide-react';
import { Avatar } from '../ui/Avatar';
import { BuzzChatMark } from '../ui/BuzzChatLogo';
import type { Profile, RailTab } from '../../types/chat';

interface NavigationRailProps {
  activeTab: RailTab;
  onSelectTab: (tab: RailTab) => void;
  totalUnread: number;
  groupsUnread?: number;
  notificationsUnread?: number;
  onOpenNotifications?: () => void;
  showModerationTab?: boolean;
  profile: Profile | null;
  onSignOutRequest: () => void;
  variant?: 'rail' | 'bottom' | 'both';
}

export const NavigationRail: React.FC<NavigationRailProps> = ({
  activeTab,
  onSelectTab,
  totalUnread,
  groupsUnread = 0,
  notificationsUnread = 0,
  onOpenNotifications,
  showModerationTab = false,
  profile,
  onSignOutRequest,
  variant = 'both',
}) => {
  const navItems: Array<{
    id: RailTab;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'chats', label: 'Chats', mobileLabel: 'Chats', icon: MessageSquare, badge: totalUnread },
    { id: 'groups', label: 'Groups, Channels & Communities', mobileLabel: 'Groups', icon: Users, badge: groupsUnread },
    { id: 'buzz', label: 'Buzz & Status', mobileLabel: 'Buzz', icon: Zap },
    { id: 'calls', label: 'Calls', mobileLabel: 'Calls', icon: Phone },
    { id: 'search', label: 'Search', mobileLabel: 'Search', icon: Search },
    ...(showModerationTab
      ? [{ id: 'moderation' as RailTab, label: 'Moderation Dashboard', mobileLabel: 'Mod', icon: Shield }]
      : []),
    { id: 'profile', label: 'Profile & Settings', mobileLabel: 'Profile', icon: UserCircle2 },
  ];

  return (
    <>
      {/* Desktop Narrow Icon Rail */}
      {(variant === 'rail' || variant === 'both') && (
      <aside
        aria-label="Primary navigation"
        className="hidden md:flex w-16 shrink-0 flex-col items-center justify-between border-r border-[var(--cf-border)] bg-[var(--cf-rail)] py-4 text-[var(--cf-rail-ink)]"
      >
        <div className="flex flex-col items-center gap-3 w-full">
          <button
            type="button"
            onClick={() => onSelectTab('chats')}
            title="BuzzChat"
            aria-label="BuzzChat Home"
            className="mb-2 flex items-center justify-center rounded-xl transition-transform hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-[#F5F0E5]"
          >
            <BuzzChatMark size={40} variant="inverted" />
          </button>

          {navItems
            .filter((item) => item.id !== 'profile')
            .map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                title={item.label}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-11 w-11 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-rail-ink)] ${
                  active
                    ? 'bg-[var(--cf-accent)] text-[var(--cf-accent-ink)]'
                    : 'text-[var(--cf-rail-ink)]/75 hover:bg-[var(--cf-rail-hover)] hover:text-[var(--cf-rail-ink)]'
                }`}
              >
                <Icon className="h-5 w-5" />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="tabular-nums absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E9E2D0] px-1 text-[10px] font-semibold text-[#282B25]">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-3">
          {onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              title="Notifications"
              aria-label="Open notifications"
              className="relative flex h-10 w-10 items-center justify-center rounded-lg text-[var(--cf-rail-ink)]/75 hover:bg-[var(--cf-rail-hover)] hover:text-[var(--cf-rail-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-rail-ink)]"
            >
              <Bell className="h-4 w-4" />
              {notificationsUnread > 0 && (
                <span className="tabular-nums absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E9E2D0] px-1 text-[10px] font-semibold text-[#282B25]">
                  {notificationsUnread > 99 ? '99+' : notificationsUnread}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelectTab('profile')}
            title={profile?.full_name ? `${profile.full_name} · Profile & Settings` : 'Profile & Settings'}
            aria-label="Open Profile and Settings"
            aria-current={activeTab === 'profile' ? 'page' : undefined}
            className={`flex h-9 w-9 items-center justify-center rounded-full leading-none transition-all focus-visible:outline-2 focus-visible:outline-[#F5F0E5] ${
              activeTab === 'profile'
                ? 'ring-2 ring-[var(--cf-accent)] ring-offset-2 ring-offset-[var(--cf-rail)]'
                : 'hover:opacity-90'
            }`}
          >
            <Avatar
              name={profile?.full_name || 'Me'}
              src={profile?.avatar_url}
              size="sm"
            />
          </button>

          <button
            type="button"
            onClick={onSignOutRequest}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--cf-rail-ink)]/70 hover:bg-[var(--cf-rail-hover)] hover:text-[var(--cf-rail-ink)] transition-colors focus-visible:outline-2 focus-visible:outline-[var(--cf-rail-ink)]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>
      )}

      {/* Mobile Bottom Navigation Bar (shown only when no chat is open on mobile) */}
      {(variant === 'bottom' || variant === 'both') && (
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden min-h-14 shrink-0 items-center justify-around border-t border-[var(--cf-border)] bg-[var(--cf-rail)] px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] text-[var(--cf-rail-ink)]"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 py-1.5 text-[10px] transition-colors ${
                active
                  ? 'bg-[var(--cf-rail-hover)] text-[var(--cf-rail-ink)] font-medium'
                  : 'text-[var(--cf-rail-ink)]/75 hover:text-[var(--cf-rail-ink)]'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <Icon className="h-4 w-4" />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="tabular-nums absolute -right-3 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E9E2D0] px-1 text-[10px] font-semibold text-[#282B25]">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="max-w-full truncate">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
      )}
    </>
  );
};
