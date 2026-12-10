import {
  FiAtSign,
  FiBell,
  FiCalendar,
  FiCheck,
  FiCornerDownRight,
  FiHeart,
  FiInbox,
  FiPhone,
  FiUserPlus,
} from 'react-icons/fi';
import type { ActivityFilter } from './inboxTypes';
import { ACTIVITY_NAV_FILTERS } from './inboxTypes';

function filterIcon(filterId: ActivityFilter) {
  switch (filterId) {
    case 'Unread':
      return <FiCheck className="h-4 w-4 shrink-0 opacity-80" />;
    case 'Mentions':
      return <FiAtSign className="h-4 w-4 shrink-0 opacity-80" />;
    case 'Replies':
      return <FiCornerDownRight className="h-4 w-4 shrink-0 opacity-80" />;
    case 'Reactions':
      return <FiHeart className="h-4 w-4 shrink-0 opacity-80" />;
    case 'FriendRequests':
      return <FiUserPlus className="h-4 w-4 shrink-0 opacity-80" />;
    case 'Calls':
      return <FiPhone className="h-4 w-4 shrink-0 opacity-80" />;
    case 'Calendar':
      return <FiCalendar className="h-4 w-4 shrink-0 opacity-80" />;
    case 'All':
      return <FiInbox className="h-4 w-4 shrink-0 opacity-80" />;
    default:
      return null;
  }
}

type Props = {
  activeFilter: ActivityFilter;
  onSelect: (filter: ActivityFilter) => void;
  unreadCount: number;
  badgeForFilter: (filter: ActivityFilter) => number;
  className?: string;
  onCloseMobile?: () => void;
};

export function ActivityInboxNav({
  activeFilter,
  onSelect,
  unreadCount,
  badgeForFilter,
  className = '',
  onCloseMobile,
}: Props) {
  return (
    <nav
      className={`flex h-full flex-col border-r border-app-border/50 bg-app-inset/30 ${className}`}
      aria-label="Activity filters"
    >
      <div className="shrink-0 border-b border-app-border/40 px-4 py-5">
        <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-app-muted">Inbox</h2>
        {unreadCount > 0 ? (
          <p className="mt-1 text-[12px] text-app-muted">
            <span className="font-semibold text-accent">{unreadCount}</span> unread
          </p>
        ) : (
          <p className="mt-1 flex items-center gap-1.5 text-[12px] text-app-muted">
            <FiBell className="h-3.5 w-3.5" aria-hidden />
            All caught up
          </p>
        )}
      </div>

      <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2">
        {ACTIVITY_NAV_FILTERS.map((filter) => {
          const isActive = activeFilter === filter.id;
          const count = badgeForFilter(filter.id);
          const showBadge = count > 0 && filter.id !== 'Unread' && filter.id !== 'All';

          return (
            <li key={filter.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(filter.id);
                  onCloseMobile?.();
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] transition-colors ${
                  isActive
                    ? 'border border-accent/20 bg-accent/10 font-semibold text-app-text shadow-sm'
                    : 'font-medium text-app-muted hover:bg-app-card/80 hover:text-app-text'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className={isActive ? 'text-accent' : ''}>{filterIcon(filter.id)}</span>
                <span className="min-w-0 flex-1 truncate">{filter.label}</span>
                {showBadge ? (
                  <span
                    className={`shrink-0 min-w-[1.25rem] rounded-md px-1.5 text-center text-[11px] font-bold tabular-nums ${
                      isActive ? 'bg-accent/20 text-accent' : 'bg-app-inset text-app-muted'
                    }`}
                  >
                    {count > 99 ? '99+' : count}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}