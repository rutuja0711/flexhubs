import type { ConversationItem } from '../../../shared/chat';
import {
  mapActivityListItemToFlexHubsData,
  type FlexHubsNotificationData,
} from '../../ui/notifications/FlexHubsDesktopNotification';
import { replyActionPhrase } from '../../ui/notifications/notificationPresentation';
import type { ActivityFeedEntry, ActivityKind, ActivityListItem } from './inboxTypes';

export function activityHeadline(item: ActivityListItem, presentation: FlexHubsNotificationData): string {
  switch (item.kind) {
    case 'mention':
      return 'Mentioned you';
    case 'reply': {
      const raw = item.notification?.body ?? item.body ?? '';
      const phrase = replyActionPhrase(raw);
      return phrase.charAt(0).toUpperCase() + phrase.slice(1);
    }
    case 'reaction':
      return presentation.body?.trim() || 'Reacted to your message';
    case 'request':
      return 'Friend request';
    case 'hub-invite':
      return presentation.body?.trim() || 'Hub invitation';
    case 'calendar':
      return 'Calendar update';
    case 'call':
      return presentation.body?.trim() || 'Missed call';
    case 'voice':
      return 'Voice message';
    case 'file':
      return 'Shared a file';
    case 'photo':
      return 'Shared a photo';
    default:
      return 'New message';
  }
}

export function kindLabel(kind: ActivityKind): string {
  switch (kind) {
    case 'mention':
      return 'Mention';
    case 'reply':
      return 'Reply';
    case 'reaction':
      return 'Reaction';
    case 'request':
      return 'Friend request';
    case 'hub-invite':
      return 'Hub';
    case 'calendar':
      return 'Calendar';
    case 'call':
      return 'Call';
    case 'message':
      return 'Message';
    default:
      return 'Activity';
  }
}

export function presentationForItem(
  item: ActivityListItem,
  conversations: ConversationItem[],
  onClick?: () => void,
) {
  return mapActivityListItemToFlexHubsData(
    item as Parameters<typeof mapActivityListItemToFlexHubsData>[0],
    conversations,
    { onClick },
  );
}

export function primaryItemFromEntry(entry: ActivityFeedEntry): ActivityListItem {
  return entry.type === 'single' ? entry.item : entry.items[0];
}