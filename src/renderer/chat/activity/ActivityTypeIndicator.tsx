import {
  FiAtSign,
  FiCalendar,
  FiCornerDownRight,
  FiHeart,
  FiMessageSquare,
  FiPhone,
  FiUserPlus,
  FiUsers,
} from 'react-icons/fi';
import type { ActivityKind } from './inboxTypes';

export function ActivityTypeIndicator({
  kind,
  size = 'default',
}: {
  kind: ActivityKind;
  size?: 'default' | 'badge';
}) {
  const base =
    size === 'badge'
      ? 'flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px]'
      : 'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[11px]';
  const iconClass = size === 'badge' ? 'h-3 w-3' : 'h-3.5 w-3.5';
  switch (kind) {
    case 'mention':
      return (
        <span className={`${base} bg-accent/10 text-accent`} aria-hidden>
          <FiAtSign className={iconClass} />
        </span>
      );
    case 'reply':
      return (
        <span className={`${base} bg-sky-500/10 text-sky-600 dark:text-sky-400`} aria-hidden>
          <FiCornerDownRight className={iconClass} />
        </span>
      );
    case 'reaction':
      return (
        <span className={`${base} bg-rose-500/10 text-rose-600 dark:text-rose-400`} aria-hidden>
          <FiHeart className={iconClass} />
        </span>
      );
    case 'request':
      return (
        <span className={`${base} bg-violet-500/10 text-violet-600 dark:text-violet-400`} aria-hidden>
          <FiUserPlus className={iconClass} />
        </span>
      );
    case 'call':
      return (
        <span className={`${base} bg-amber-500/10 text-amber-700 dark:text-amber-400`} aria-hidden>
          <FiPhone className={iconClass} />
        </span>
      );
    case 'calendar':
      return (
        <span className={`${base} bg-emerald-500/10 text-emerald-700 dark:text-emerald-400`} aria-hidden>
          <FiCalendar className={iconClass} />
        </span>
      );
    case 'hub-invite':
      return (
        <span className={`${base} bg-app-inset text-app-muted`} aria-hidden>
          <FiUsers className={iconClass} />
        </span>
      );
    default:
      return (
        <span className={`${base} bg-app-inset text-app-muted`} aria-hidden>
          <FiMessageSquare className={iconClass} />
        </span>
      );
  }
}