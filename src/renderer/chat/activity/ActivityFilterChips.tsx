import {
  FiAtSign,
  FiCalendar,
  FiCornerDownRight,
  FiHeart,
  FiPhone,
  FiUserPlus,
} from 'react-icons/fi';
import type { ActivityFilter } from './inboxTypes';
import { ACTIVITY_NAV_FILTERS } from './inboxTypes';

const TAB_LABELS: Record<ActivityFilter, string> = {
  All: 'All',
  Unread: 'Unread',
  Mentions: 'Mentions',
  Replies: 'Replies',
  Reactions: 'Reactions',
  FriendRequests: 'Requests',
  Calls: 'Calls',
  Calendar: 'Calendar',
};

function tabIcon(filter: ActivityFilter) {
  switch (filter) {
    case 'Mentions':
      return <FiAtSign className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    case 'Replies':
      return <FiCornerDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    case 'Reactions':
      return <FiHeart className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    case 'FriendRequests':
      return <FiUserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    case 'Calls':
      return <FiPhone className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    case 'Calendar':
      return <FiCalendar className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    default:
      return null;
  }
}

function tabCount(
  filter: ActivityFilter,
  totalCount: number,
  unreadCount: number,
  badgeForFilter: (filter: ActivityFilter) => number,
): number | null {
  if (filter === 'All' && totalCount > 0) return totalCount;
  if (filter === 'Unread' && unreadCount > 0) return unreadCount;
  const n = badgeForFilter(filter);
  if (n > 0 && filter !== 'Unread' && filter !== 'All') return n;
  return null;
}

type Props = {
  activeFilter: ActivityFilter;
  onSelect: (filter: ActivityFilter) => void;
  totalCount: number;
  unreadCount: number;
  badgeForFilter: (filter: ActivityFilter) => number;
};

/** Horizontal top tab bar for activity filters (replaces former left nav). */
export function ActivityFilterChips({
  activeFilter,
  onSelect,
  totalCount,
  unreadCount,
  badgeForFilter,
}: Props) {
  return (
    <div
      className="min-w-0 border-b border-app-border/60"
      role="tablist"
      aria-label="Filter activity"
    >
      <div className="-mb-px flex min-w-0 gap-0 overflow-x-auto no-scrollbar">
        {ACTIVITY_NAV_FILTERS.map((filter) => {
          const isActive = activeFilter === filter.id;
          const icon = tabIcon(filter.id);
          const count = tabCount(filter.id, totalCount, unreadCount, badgeForFilter);
          const label = TAB_LABELS[filter.id];

          return (
            <button
              key={filter.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelect(filter.id)}
              className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors sm:px-4 ${
                isActive
                  ? 'border-accent text-app-text'
                  : 'border-transparent text-app-muted hover:border-app-border hover:text-app-text'
              }`}
            >
              {icon ? (
                <span className={isActive ? 'text-accent' : 'text-app-muted'}>{icon}</span>
              ) : null}
              <span className="whitespace-nowrap">{label}</span>
              {count != null ? (
                <span
                  className={`min-w-[1.125rem] rounded-md px-1.5 text-center text-[10px] font-bold tabular-nums ${
                    isActive ? 'bg-accent/15 text-accent' : 'bg-app-inset text-app-muted'
                  }`}
                >
                  {count > 99 ? '99+' : count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}