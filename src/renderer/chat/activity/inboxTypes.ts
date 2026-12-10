import type { HubInviteItem } from '../../../shared/features';
import type { ConversationItem } from '../../../shared/chat';
import type { NotificationItem, PendingFriendItem } from '../../../shared/messages';

export const ACTIVITY_FILTER_STORAGE_KEY = 'flexhubs:activity-filter';

export const ACTIVITY_NAV_FILTERS = [
  { id: 'All', label: 'All activity' },
  { id: 'Unread', label: 'Unread' },
  { id: 'Mentions', label: 'Mentions' },
  { id: 'Replies', label: 'Replies' },
  { id: 'Reactions', label: 'Reactions' },
  { id: 'FriendRequests', label: 'Friend requests' },
  { id: 'Calls', label: 'Calls' },
  { id: 'Calendar', label: 'Calendar updates' },
] as const;

export type ActivityFilter = (typeof ACTIVITY_NAV_FILTERS)[number]['id'];

export type ActivityKind =
  | 'message'
  | 'reaction'
  | 'mention'
  | 'reply'
  | 'request'
  | 'calendar'
  | 'file'
  | 'voice'
  | 'call'
  | 'photo'
  | 'hub-invite';

export type ActivityListItem = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  kind: ActivityKind;
  notification: NotificationItem | null;
  isUnread: boolean;
  respondFriendRequestId: string | null;
  respondFriendUserId: string | null;
  linkedNotificationId: string | null;
  respondHubInviteId: string | null;
  respondCalendarEventId: string | null;
};

export type ActivityFeedEntry =
  | { type: 'single'; item: ActivityListItem }
  | {
      type: 'reaction-group';
      id: string;
      conversationId: string | null;
      items: ActivityListItem[];
      createdAt: string;
    };

export type ActivityViewProps = {
  notifications: NotificationItem[];
  pendingFriends: PendingFriendItem[];
  hubInvites: HubInviteItem[];
  conversations: ConversationItem[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  onNotificationClick: (notification: NotificationItem) => void;
  onRespondFriend?: (
    requestId: string,
    status: 'ACCEPTED' | 'DECLINED',
    context: { userId: string; notificationId: string | null },
  ) => void;
  onRespondHubInvite?: (inviteId: string, accept: boolean, linkedNotificationId?: string | null) => void;
  onMarkAllRead?: () => void;
  onMarkNotificationRead?: (notificationId: string) => void;
  onOpenNotificationSettings?: () => void;
  calendarInviteStatusByEventId?: Record<string, string | null | undefined>;
  onCalendarInviteResponded?: () => void;
  onUnauthorized?: (status?: number) => boolean;
};

export const DATE_GROUP_ORDER = ['Today', 'Yesterday', 'Earlier'] as const;