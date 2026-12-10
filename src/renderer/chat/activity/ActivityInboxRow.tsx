import type { ConversationItem } from '../../../shared/chat';
import { AppLogoMark } from '../../brand/AppLogo';
import { NotificationAvatar } from '../../ui/notifications/DesktopNotificationSystem';
import { formatNotificationRelativeTime } from '../../ui/notifications/notificationTime';
import { CalendarEventInviteActions } from '../CalendarEventInviteActions';
import {
  activityHeadline,
  presentationForItem,
  primaryItemFromEntry,
} from './activityPresentation';
import { ActivityRowMenu } from './ActivityRowMenu';
import { ActivityTypeIndicator } from './ActivityTypeIndicator';
import type { ActivityFeedEntry, ActivityListItem } from './inboxTypes';
import { entryIsUnread } from './inboxUtils';
import { replyActionPhrase } from '../../ui/notifications/notificationPresentation';
import { FiArrowUpRight } from 'react-icons/fi';

function InlineActions({
  item,
  isProcessing,
  onRespondFriend,
  onRespondHubInvite,
  calendarInviteStatusByEventId,
  onCalendarInviteResponded,
  onUnauthorized,
}: {
  item: ActivityListItem;
  isProcessing?: boolean;
  onRespondFriend?: ActivityInboxRowProps['onRespondFriend'];
  onRespondHubInvite?: ActivityInboxRowProps['onRespondHubInvite'];
  calendarInviteStatusByEventId?: Record<string, string | null | undefined>;
  onCalendarInviteResponded?: () => void;
  onUnauthorized?: (status?: number) => boolean;
}) {
  const showFriend = Boolean(item.respondFriendRequestId && onRespondFriend);
  const showHub = Boolean(item.respondHubInviteId && onRespondHubInvite);

  if (!showFriend && !showHub && !item.respondCalendarEventId) return null;

  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-2 border-t border-app-border/40 pt-3"
      onClick={(e) => e.stopPropagation()}
    >
      {showFriend ? (
        <>
          <button
            type="button"
            disabled={isProcessing}
            className="rounded-lg border border-app-border bg-app-surface px-3.5 py-1.5 text-[12px] font-semibold text-app-muted transition-colors hover:bg-app-inset disabled:opacity-50"
            onClick={() => {
              if (!item.respondFriendRequestId || !item.respondFriendUserId) return;
              onRespondFriend?.(item.respondFriendRequestId, 'DECLINED', {
                userId: item.respondFriendUserId,
                notificationId: item.linkedNotificationId,
              });
            }}
          >
            Decline
          </button>
          <button
            type="button"
            disabled={isProcessing}
            className="rounded-lg bg-accent px-3.5 py-1.5 text-[12px] font-semibold text-white hover:brightness-105 disabled:opacity-50"
            onClick={() => {
              if (!item.respondFriendRequestId || !item.respondFriendUserId) return;
              onRespondFriend?.(item.respondFriendRequestId, 'ACCEPTED', {
                userId: item.respondFriendUserId,
                notificationId: item.linkedNotificationId,
              });
            }}
          >
            Accept
          </button>
        </>
      ) : null}
      {showHub ? (
        <>
          <button
            type="button"
            disabled={isProcessing}
            className="rounded-lg border border-app-border bg-app-surface px-3.5 py-1.5 text-[12px] font-semibold text-app-muted transition-colors hover:bg-app-inset disabled:opacity-50"
            onClick={() =>
              onRespondHubInvite?.(item.respondHubInviteId!, false, item.linkedNotificationId)
            }
          >
            Decline
          </button>
          <button
            type="button"
            disabled={isProcessing}
            className="rounded-lg bg-accent px-3.5 py-1.5 text-[12px] font-semibold text-white hover:brightness-105 disabled:opacity-50"
            onClick={() =>
              onRespondHubInvite?.(item.respondHubInviteId!, true, item.linkedNotificationId)
            }
          >
            Accept
          </button>
        </>
      ) : null}
      {item.respondCalendarEventId ? (
        <CalendarEventInviteActions
          compact
          eventId={item.respondCalendarEventId}
          responseStatus={calendarInviteStatusByEventId?.[item.respondCalendarEventId]}
          onComplete={onCalendarInviteResponded}
          onUnauthorized={onUnauthorized}
        />
      ) : null}
    </div>
  );
}

function headlineParts(
  primary: ActivityListItem,
  presentation: ReturnType<typeof presentationForItem>,
  isReactionGroup: boolean,
  groupSize: number,
): { actor: string; action: string } {
  const sender = presentation.title?.trim() || 'Someone';
  const hub = presentation.subtitle?.trim();

  if (isReactionGroup) {
    return {
      actor: `${groupSize} people`,
      action: `reacted in ${hub || 'a conversation'}`,
    };
  }
  if (primary.kind === 'message' && hub) {
    return { actor: hub, action: 'New message' };
  }
  if (primary.kind === 'hub-invite') {
    return { actor: primary.title, action: 'Hub invitation' };
  }
  if (primary.kind === 'request') {
    return { actor: sender, action: 'sent you a friend request' };
  }

  const actionLabel = activityHeadline(primary, presentation);
  if (actionLabel === 'Mentioned you') return { actor: sender, action: 'mentioned you' };
  if (primary.kind === 'reply') {
    const raw = primary.notification?.body ?? primary.body ?? '';
    return { actor: sender, action: replyActionPhrase(raw) };
  }
  if (primary.kind === 'reaction') {
    return { actor: sender, action: actionLabel.toLowerCase().includes('react') ? actionLabel : 'reacted to your message' };
  }
  if (primary.kind === 'call') {
    return { actor: sender, action: actionLabel };
  }
  if (primary.kind === 'calendar') {
    return { actor: sender, action: 'shared a calendar update' };
  }
  return { actor: sender, action: actionLabel };
}

export type ActivityInboxRowProps = {
  entry: ActivityFeedEntry;
  conversations: ConversationItem[];
  selected: boolean;
  isLast: boolean;
  isProcessing?: boolean;
  onSelect: (item: ActivityListItem) => void;
  onOpenDestination: (item: ActivityListItem) => void;
  onMarkRead?: (notificationId: string) => void;
  onRespondFriend?: (
    requestId: string,
    status: 'ACCEPTED' | 'DECLINED',
    context: { userId: string; notificationId: string | null },
  ) => void;
  onRespondHubInvite?: (inviteId: string, accept: boolean, linkedNotificationId?: string | null) => void;
  calendarInviteStatusByEventId?: Record<string, string | null | undefined>;
  onCalendarInviteResponded?: () => void;
  onUnauthorized?: (status?: number) => boolean;
};

export function ActivityInboxRow({
  entry,
  conversations,
  selected,
  isLast,
  isProcessing,
  onSelect,
  onOpenDestination,
  onMarkRead,
  onRespondFriend,
  onRespondHubInvite,
  calendarInviteStatusByEventId,
  onCalendarInviteResponded,
  onUnauthorized,
}: ActivityInboxRowProps) {
  const primary = primaryItemFromEntry(entry);
  const presentation = presentationForItem(primary, conversations);
  const unread = entryIsUnread(entry);
  const isReactionGroup = entry.type === 'reaction-group';
  const contextLabel = presentation.subtitle?.trim();
  const createdAt = entry.type === 'single' ? primary.createdAt : entry.createdAt;
  const { actor, action } = headlineParts(
    primary,
    presentation,
    isReactionGroup,
    isReactionGroup ? entry.items.length : 1,
  );
  const previewBody =
    primary.kind === 'reply' || primary.kind === 'mention'
      ? presentation.body?.trim() || primary.body?.trim()
      : primary.body?.trim() || presentation.body?.trim();
  const preview =
    previewBody && previewBody !== `${actor} ${action}`
      ? previewBody
      : primary.kind === 'message'
        ? undefined
        : primary.kind === 'reply'
          ? undefined
          : activityHeadline(primary, presentation);

  const isPendingHub = primary.kind === 'hub-invite' && primary.respondHubInviteId;
  const interactive = primary.kind !== 'request' && !isPendingHub;

  return (
    <li
      className={`group relative flex gap-0 transition-colors ${
        selected ? 'bg-accent/[0.07]' : unread ? 'bg-app-inset/25' : 'hover:bg-app-inset/40'
      }`}
    >
      {unread ? (
        <span
          className="absolute inset-y-3 left-0 w-0.5 rounded-r-full bg-accent"
          aria-hidden
        />
      ) : selected ? (
        <span className="absolute inset-y-3 left-0 w-0.5 rounded-r-full bg-accent/50" aria-hidden />
      ) : null}

      <div className="relative flex w-[4.25rem] shrink-0 flex-col items-center pb-4 pt-5 pl-3 pr-1">
        {!isLast ? (
          <span
            className="absolute bottom-2 left-1/2 top-11 w-px -translate-x-1/2 bg-app-border"
            aria-hidden
          />
        ) : null}
        {/* Avatar stack with type badge */}
        <div className="relative z-[1] flex shrink-0">
          <span
            className={`flex rounded-full p-0.5 ${
              unread ? 'ring-2 ring-accent/35' : selected ? 'ring-2 ring-accent/20' : ''
            }`}
          >
            {presentation.isSystem ? (
              <AppLogoMark className="h-9 w-9 shrink-0 rounded-full" />
            ) : (
              <NotificationAvatar
                initials={presentation.avatarInitials}
                avatarUrl={presentation.avatarUrl}
                compact
              />
            )}
          </span>
          <span className="absolute -bottom-0.5 -right-0.5 rounded-md border border-app-border/70 bg-app-elevated shadow-sm">
            <ActivityTypeIndicator kind={primary.kind} size="badge" />
          </span>
        </div>
      </div>

      <article
        role="button"
        tabIndex={0}
        aria-current={selected ? 'true' : undefined}
        onClick={() => onSelect(primary)}
        onDoubleClick={() => {
          if (interactive) onOpenDestination(primary);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            onSelect(primary);
          }
        }}
        className={`min-w-0 flex-1 py-4 pr-4 text-left ${interactive ? 'cursor-pointer' : ''}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-[14px] leading-snug">
              <span className={`${unread ? 'font-semibold' : 'font-medium'} text-app-text`}>
                {actor}
              </span>
              <span className="font-normal text-app-muted"> {action}</span>
            </p>
            {contextLabel && primary.kind !== 'message' ? (
              <p className="text-[12px] font-medium text-app-muted/90">
                <span className="text-app-muted/70">in </span>
                {contextLabel}
              </p>
            ) : null}
            {isReactionGroup && entry.type === 'reaction-group' ? (
              <p className="text-[12px] text-app-muted">
                {entry.items.length} reactions · tap to review
              </p>
            ) : null}
            {preview && preview !== `${actor} ${action}` ? (
              <div className="rounded-xl border border-app-border/50 bg-app-surface/80 px-3 py-2.5 text-[13px] leading-relaxed text-app-muted">
                <p className="line-clamp-3">{preview}</p>
              </div>
            ) : null}
            <InlineActions
              item={primary}
              isProcessing={isProcessing}
              onRespondFriend={onRespondFriend}
              onRespondHubInvite={onRespondHubInvite}
              calendarInviteStatusByEventId={calendarInviteStatusByEventId}
              onCalendarInviteResponded={onCalendarInviteResponded}
              onUnauthorized={onUnauthorized}
            />
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1.5 pt-0.5">
            <span className="whitespace-nowrap text-[11px] font-medium tabular-nums text-app-muted">
              {formatNotificationRelativeTime(createdAt)}
            </span>
            <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
              {interactive ? (
                <button
                  type="button"
                  title="Open in workspace"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-app-border/60 bg-app-surface text-app-muted hover:text-accent"
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenDestination(primary);
                  }}
                >
                  <FiArrowUpRight className="h-3.5 w-3.5" />
                </button>
              ) : null}
              <ActivityRowMenu
                item={primary}
                onOpen={() => onOpenDestination(primary)}
                onMarkRead={
                  primary.notification && onMarkRead
                    ? () => onMarkRead(primary.notification!.id)
                    : undefined
                }
              />
            </div>
            {unread ? (
              <span className="h-2 w-2 rounded-full bg-accent" aria-label="Unread" />
            ) : (
              <span className="h-2 w-2" aria-hidden />
            )}
          </div>
        </div>
      </article>
    </li>
  );
}