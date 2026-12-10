import type { HubInviteItem } from '../../../shared/features';
import type { ConversationItem } from '../../../shared/chat';
import { hubConversationMatchesTarget, isJoinedHubConversation } from '../../../shared/chat';
import {
  findFriendRequestNotificationForPending,
  findHubInviteForNotification,
  isCalendarInviteNotification,
  isFriendRequestNotification,
  isGroupMembershipAddedNotification,
  isPendingHubInviteNotification,
  type NotificationItem,
  type PendingFriendItem,
} from '../../../shared/messages';
import { formatNotificationDisplayBody } from '../../../shared/calls';
import { parseReplyNotificationBody } from '../../ui/notifications/notificationPresentation';
import type {
  ActivityFeedEntry,
  ActivityFilter,
  ActivityKind,
  ActivityListItem,
} from './inboxTypes';
import { ACTIVITY_FILTER_STORAGE_KEY, ACTIVITY_NAV_FILTERS, DATE_GROUP_ORDER } from './inboxTypes';

export function readStoredFilter(): ActivityFilter {
  try {
    const stored = sessionStorage.getItem(ACTIVITY_FILTER_STORAGE_KEY);
    if (stored && ACTIVITY_NAV_FILTERS.some((entry) => entry.id === stored)) {
      return stored as ActivityFilter;
    }
  } catch {
    // ignore
  }
  return 'All';
}

export function classifyNotification(item: NotificationItem): ActivityKind {
  if (isGroupMembershipAddedNotification(item) || isPendingHubInviteNotification(item)) {
    return 'hub-invite';
  }

  if (isFriendRequestNotification(item)) {
    return 'request';
  }

  const type = item.type.toUpperCase();
  if (type === 'GROUP_INVITE') {
    return 'hub-invite';
  }

  const haystack = `${item.type} ${item.title} ${item.body}`.toLowerCase();

  if (haystack.includes('missed') && haystack.includes('call')) {
    return 'call';
  }
  if (haystack.includes('reaction') || haystack.includes('reacted')) return 'reaction';
  if (haystack.includes('mention')) return 'mention';
  if (haystack.includes('reply') || haystack.includes('replied')) return 'reply';
  if (haystack.includes('calendar') || haystack.includes('event') || isCalendarInviteNotification(item)) {
    return 'calendar';
  }
  if (haystack.includes('friend request') || haystack.includes('sent you a friend request')) {
    return 'request';
  }
  if (haystack.includes('shared a file') || haystack.includes('.pdf')) return 'file';
  if (haystack.includes('voice message') || haystack.includes('audio call')) return 'voice';
  if (haystack.includes('shared a photo') || haystack.includes('photo')) return 'photo';

  return 'message';
}

function hubInviteStillPending(
  inviteId: string | null,
  hubInvites: HubInviteItem[],
  conversations: ConversationItem[],
): boolean {
  if (!inviteId) return false;
  const invite = hubInvites.find((entry) => entry.id === inviteId);
  if (!invite) return false;
  const conversation = conversations.find((item) => hubConversationMatchesTarget(item, invite));
  if (conversation && isJoinedHubConversation(conversation)) return false;
  return true;
}

export function buildCombinedActivityItems(
  notifications: NotificationItem[],
  pendingFriends: PendingFriendItem[],
  hubInvites: HubInviteItem[],
  conversations: ConversationItem[],
): ActivityListItem[] {
  const pendingUserIds = new Set(pendingFriends.map((item) => item.userId).filter(Boolean));
  const usedHubInviteIds = new Set<string>();
  const items: ActivityListItem[] = [];

  const pendingFriendItems: ActivityListItem[] = pendingFriends.map((item) => {
    const linked = findFriendRequestNotificationForPending(item, notifications);
    return {
      id: `pending-${item.requestId}`,
      title: item.title,
      body: item.body,
      createdAt: item.createdAt,
      kind: 'request',
      notification: linked,
      isUnread: true,
      respondFriendRequestId: item.requestId,
      respondFriendUserId: item.userId,
      linkedNotificationId: linked?.id ?? null,
      respondHubInviteId: null,
      respondCalendarEventId: null,
    };
  });

  for (const notification of notifications) {
    if (isFriendRequestNotification(notification)) {
      if (notification.actorUserId && pendingUserIds.has(notification.actorUserId)) continue;
      continue;
    }

    if (isGroupMembershipAddedNotification(notification)) {
      const hubName =
        notification.body.match(/added you to\s+(.+)$/i)?.[1]?.trim() ??
        notification.title.trim() ??
        'Hub';
      const inviter =
        notification.body.match(/^(.+?)\s+added you to/i)?.[1]?.trim() ?? 'Someone';

      items.push({
        id: notification.id,
        title: hubName,
        body: `${inviter} added you to this hub`,
        createdAt: notification.createdAt,
        kind: 'hub-invite',
        notification,
        isUnread: !notification.isRead,
        respondFriendRequestId: null,
        respondFriendUserId: null,
        linkedNotificationId: notification.id,
        respondHubInviteId: null,
        respondCalendarEventId: null,
      });
      continue;
    }

    if (isPendingHubInviteNotification(notification)) {
      const matched = findHubInviteForNotification(notification, hubInvites);
      const inviteId = matched?.id ?? notification.inviteId ?? null;
      if (!hubInviteStillPending(inviteId, hubInvites, conversations)) continue;
      if (inviteId) usedHubInviteIds.add(inviteId);

      const inviteRecord = inviteId
        ? hubInvites.find((entry) => entry.id === inviteId)
        : hubInvites.find((entry) => entry.id === matched?.id);
      const hubName = inviteRecord?.channelName ?? 'Hub';
      const inviter = inviteRecord?.inviterName ?? inviteRecord?.invitedBy ?? 'Someone';

      items.push({
        id: inviteId ? `hub-invite-${inviteId}` : notification.id,
        title: hubName,
        body: `${inviter} invited you to join`,
        createdAt: notification.createdAt,
        kind: 'hub-invite',
        notification,
        isUnread: !notification.isRead,
        respondFriendRequestId: null,
        respondFriendUserId: null,
        linkedNotificationId: notification.id,
        respondHubInviteId: inviteId,
        respondCalendarEventId: null,
      });
      continue;
    }

    const kind = classifyNotification(notification);
    const respondCalendarEventId =
      isCalendarInviteNotification(notification) && notification.eventId
        ? notification.eventId
        : null;

    const formattedBody = formatNotificationDisplayBody(notification.body);
    let activityBody = formattedBody;
    if (kind === 'reply') {
      const parsedReply = parseReplyNotificationBody(formattedBody);
      if (parsedReply?.preview) {
        activityBody = parsedReply.preview;
      }
    }

    items.push({
      id: notification.id,
      title: notification.title,
      body: activityBody,
      createdAt: notification.createdAt,
      kind,
      notification,
      isUnread: !notification.isRead,
      respondFriendRequestId: null,
      respondFriendUserId: null,
      linkedNotificationId: notification.id,
      respondHubInviteId: null,
      respondCalendarEventId,
    });
  }

  for (const invite of hubInvites) {
    if (usedHubInviteIds.has(invite.id)) continue;
    if (!hubInviteStillPending(invite.id, hubInvites, conversations)) continue;

    items.push({
      id: `hub-invite-${invite.id}`,
      title: invite.channelName,
      body: `${invite.inviterName} invited you to join`,
      createdAt: invite.createdAt,
      kind: 'hub-invite',
      notification: null,
      isUnread: true,
      respondFriendRequestId: null,
      respondFriendUserId: null,
      linkedNotificationId: null,
      respondHubInviteId: invite.id,
      respondCalendarEventId: null,
    });
  }

  return [...pendingFriendItems, ...items].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function filterItemsByCategory(
  items: ActivityListItem[],
  filter: ActivityFilter,
  searchQuery: string,
): ActivityListItem[] {
  let next = items;
  if (filter === 'FriendRequests') next = next.filter((item) => item.kind === 'request');
  else if (filter === 'Calls') next = next.filter((item) => item.kind === 'call');
  else if (filter === 'Reactions') next = next.filter((item) => item.kind === 'reaction');
  else if (filter === 'Mentions') next = next.filter((item) => item.kind === 'mention');
  else if (filter === 'Replies') next = next.filter((item) => item.kind === 'reply');
  else if (filter === 'Calendar') next = next.filter((item) => item.kind === 'calendar');
  else if (filter === 'Unread') next = next.filter((item) => item.isUnread);

  const q = searchQuery.trim().toLowerCase();
  if (q) {
    next = next.filter(
      (item) => item.title.toLowerCase().includes(q) || item.body.toLowerCase().includes(q),
    );
  }
  return next;
}

export function filterUnreadCount(
  filter: ActivityFilter,
  combinedItems: ActivityListItem[],
  unreadCount: number,
): number {
  if (filter === 'All' || filter === 'Unread') return unreadCount;
  if (filter === 'FriendRequests') {
    return combinedItems.filter((item) => item.kind === 'request' && item.isUnread).length;
  }
  if (filter === 'Calls') {
    return combinedItems.filter((item) => item.kind === 'call' && item.isUnread).length;
  }
  if (filter === 'Calendar') {
    return combinedItems.filter((item) => item.kind === 'calendar' && item.isUnread).length;
  }
  if (filter === 'Reactions') {
    return combinedItems.filter((item) => item.kind === 'reaction' && item.isUnread).length;
  }
  if (filter === 'Mentions') {
    return combinedItems.filter((item) => item.kind === 'mention' && item.isUnread).length;
  }
  if (filter === 'Replies') {
    return combinedItems.filter((item) => item.kind === 'reply' && item.isUnread).length;
  }
  return 0;
}

export function groupItemsByDate(items: ActivityListItem[]) {
  const groups: Record<string, { dateStr: string; items: ActivityListItem[] }> = {};
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);

  items.forEach((item) => {
    const d = new Date(item.createdAt);
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    const isYesterday =
      d.getDate() === yesterday.getDate() &&
      d.getMonth() === yesterday.getMonth() &&
      d.getFullYear() === yesterday.getFullYear();

    let groupKey: (typeof DATE_GROUP_ORDER)[number] = 'Earlier';
    if (isToday) groupKey = 'Today';
    else if (isYesterday) groupKey = 'Yesterday';

    if (!groups[groupKey]) {
      groups[groupKey] = {
        dateStr: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
        items: [],
      };
    }
    groups[groupKey].items.push(item);
  });

  return groups;
}

/** Per-calendar-day sections (Today, Yesterday, then e.g. "8 Dec, Mon"). */
export function groupItemsByDateSections(items: ActivityListItem[]) {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);

  const buckets = new Map<
    string,
    { label: string; sortKey: number; items: ActivityListItem[] }
  >();

  for (const item of items) {
    const d = new Date(item.createdAt);
    const dayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    const isYesterday =
      d.getDate() === yesterday.getDate() &&
      d.getMonth() === yesterday.getMonth() &&
      d.getFullYear() === yesterday.getFullYear();

    let label: string;
    if (isToday) label = 'Today';
    else if (isYesterday) label = 'Yesterday';
    else {
      label = d.toLocaleDateString('en-US', {
        day: 'numeric',
        month: 'short',
        weekday: 'short',
      });
    }

    const existing = buckets.get(dayKey);
    if (existing) {
      existing.items.push(item);
    } else {
      buckets.set(dayKey, { label, sortKey: d.getTime(), items: [item] });
    }
  }

  return [...buckets.values()].sort((a, b) => b.sortKey - a.sortKey);
}

/** Group adjacent reactions in the same conversation within a date bucket. */
export function bucketItemsWithReactionGroups(items: ActivityListItem[]): ActivityFeedEntry[] {
  const entries: ActivityFeedEntry[] = [];
  let i = 0;

  while (i < items.length) {
    const item = items[i];
    if (item.kind !== 'reaction') {
      entries.push({ type: 'single', item });
      i += 1;
      continue;
    }

    const conversationId = item.notification?.conversationId ?? null;
    const messageId = item.notification?.messageId ?? null;
    const group: ActivityListItem[] = [item];
    let j = i + 1;
    while (j < items.length) {
      const next = items[j];
      if (next.kind !== 'reaction') break;
      const sameThread =
        (conversationId &&
          next.notification?.conversationId === conversationId &&
          (messageId == null || next.notification?.messageId === messageId)) ||
        (!conversationId &&
          !next.notification?.conversationId &&
          next.title === item.title);
      if (!sameThread) break;
      group.push(next);
      j += 1;
    }

    if (group.length > 1) {
      entries.push({
        type: 'reaction-group',
        id: `rg-${group.map((g) => g.id).join('-')}`,
        conversationId,
        items: group,
        createdAt: group[0].createdAt,
      });
    } else {
      entries.push({ type: 'single', item });
    }
    i = j;
  }

  return entries;
}

export function entryIsUnread(entry: ActivityFeedEntry): boolean {
  if (entry.type === 'single') return entry.item.isUnread;
  return entry.items.some((item) => item.isUnread);
}

export function entryCreatedAt(entry: ActivityFeedEntry): string {
  return entry.type === 'single' ? entry.item.createdAt : entry.createdAt;
}

export function emptyMessageForFilter(filter: ActivityFilter): { title: string; body: string } {
  switch (filter) {
    case 'Unread':
      return { title: "You're all caught up", body: 'New notifications will appear here.' };
    case 'Mentions':
      return { title: 'No mentions', body: 'When someone mentions you, it shows up here.' };
    case 'Replies':
      return { title: 'No replies', body: 'Thread replies will appear here.' };
    case 'Reactions':
      return { title: 'No reactions', body: 'Message reactions show up here.' };
    case 'FriendRequests':
      return { title: 'No friend requests', body: 'Pending requests will appear here.' };
    case 'Calls':
      return { title: 'No call activity', body: 'Missed calls and call updates show up here.' };
    case 'Calendar':
      return { title: 'No calendar updates', body: 'Invites and event updates appear here.' };
    default:
      return { title: 'No activity', body: 'Try another filter or search.' };
  }
}