import type { ConversationItem } from '../../../shared/chat';
import { AppLogoMark } from '../../brand/AppLogo';
import {
  NotificationAvatar,
  NotificationMedia,
  NotificationMediaThumbnail,
} from '../../ui/notifications/DesktopNotificationSystem';
import { formatNotificationRelativeTime } from '../../ui/notifications/notificationTime';
import { CalendarEventInviteActions } from '../CalendarEventInviteActions';
import { activityHeadline, kindLabel, presentationForItem } from './activityPresentation';
import { ActivityReplyContextBlock } from './ActivityReplyContextBlock';
import { ActivityTypeIndicator } from './ActivityTypeIndicator';
import type { ActivityFeedEntry, ActivityListItem } from './inboxTypes';
import { useActivityReplyContext } from './useActivityReplyContext';
import { FiArrowRight, FiInbox, FiX } from 'react-icons/fi';

type Props = {
  entry: ActivityFeedEntry | null;
  conversations: ConversationItem[];
  onClose: () => void;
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
  isProcessing?: boolean;
  variant?: 'panel' | 'overlay';
};

function EmptyDetailState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 py-12 text-center">
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-dashed border-app-border bg-app-card/60">
        <FiInbox className="h-7 w-7 text-app-muted/80" strokeWidth={1.5} />
      </div>
      <p className="text-[15px] font-semibold text-app-text">Select an activity</p>
      <p className="mt-2 max-w-[240px] text-[13px] leading-relaxed text-app-muted">
        Preview full context here. Double-click a row or use Open in workspace to jump to chat.
      </p>
    </div>
  );
}

export function ActivityDetailPanel({
  entry,
  conversations,
  onClose,
  onOpenDestination,
  onMarkRead,
  onRespondFriend,
  onRespondHubInvite,
  calendarInviteStatusByEventId,
  onCalendarInviteResponded,
  onUnauthorized,
  isProcessing,
  variant = 'panel',
}: Props) {
  const shellClass =
    variant === 'overlay'
      ? 'fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-app-border bg-app-surface shadow-2xl'
      : 'flex h-full w-full flex-col';

  const primaryForContext =
    entry?.type === 'single'
      ? entry.item
      : entry?.type === 'reaction-group'
        ? entry.items[0]
        : null;
  const replyContext = useActivityReplyContext(primaryForContext);

  if (!entry) {
    return (
      <aside className={shellClass} aria-label="Activity details">
        <header className="flex shrink-0 items-center justify-between border-b border-app-border/40 px-4 py-3">
          <span className="text-[12px] font-bold uppercase tracking-wider text-app-muted">
            Details
          </span>
        </header>
        <EmptyDetailState />
      </aside>
    );
  }

  const primary = entry.type === 'single' ? entry.item : entry.items[0];
  const presentation = presentationForItem(primary, conversations);
  const senderName = presentation.title?.trim() || 'Someone';
  const canOpen =
    primary.kind !== 'request' &&
    !(primary.kind === 'hub-invite' && primary.respondHubInviteId) &&
    Boolean(primary.notification || primary.kind === 'hub-invite');

  const bodyText = (primary.body || presentation.body)?.trim();
  const replyDetailText = replyContext.replyPreviewText ?? bodyText;
  const showReplyThread = Boolean(replyContext.parent);
  const showQuote =
    !showReplyThread &&
    bodyText &&
    (primary.kind === 'message' ||
      primary.kind === 'mention' ||
      primary.kind === 'reply' ||
      primary.kind === 'reaction');

  return (
    <aside className={shellClass} aria-label="Activity details">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-app-border/40 px-4 py-3">
        <span className="text-[12px] font-bold uppercase tracking-wider text-app-muted">
          Details
        </span>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-app-muted hover:bg-app-inset hover:text-app-text"
          aria-label="Close details"
        >
          <FiX className="h-4 w-4" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="overflow-hidden rounded-2xl border border-app-border/70 bg-app-card shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-accent/80 via-accent/45 to-transparent" aria-hidden />
          <div className="p-4">
            <div className="flex items-start gap-3">
              <div className="relative shrink-0">
                {presentation.isSystem ? (
                  <AppLogoMark className="h-12 w-12 shrink-0 rounded-full" />
                ) : (
                  <NotificationAvatar
                    initials={presentation.avatarInitials}
                    avatarUrl={presentation.avatarUrl}
                    compact
                  />
                )}
                <span className="absolute -bottom-1 -right-1 rounded-md border border-app-border/70 bg-app-elevated shadow-sm">
                  <ActivityTypeIndicator kind={primary.kind} size="badge" />
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-semibold leading-tight text-app-text">{senderName}</p>
                <p className="mt-1 text-[12px] text-app-muted">
                  {formatNotificationRelativeTime(primary.createdAt)}
                </p>
                <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-app-border/60 bg-app-surface px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-app-muted">
                  <ActivityTypeIndicator kind={primary.kind} />
                  {kindLabel(primary.kind)}
                </span>
              </div>
            </div>

            <p className="mt-4 text-[15px] font-medium leading-snug text-app-text">
              {activityHeadline(primary, presentation)}
            </p>

            {entry.type === 'reaction-group' ? (
              <ul className="mt-4 space-y-2 rounded-xl border border-app-border/50 bg-app-surface/80 p-3">
                {entry.items.map((item) => {
                  const p = presentationForItem(item, conversations);
                  return (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 text-[12px] text-app-muted"
                    >
                      <span className="font-medium text-app-text">{p.title}</span>
                      <span className="truncate">{item.body.trim() || 'Reacted'}</span>
                    </li>
                  );
                })}
              </ul>
            ) : null}

            {replyContext.loading ? (
              <p className="mt-4 text-[12px] text-app-muted">Loading reply context…</p>
            ) : null}

            {replyContext.parent ? (
              <ActivityReplyContextBlock parent={replyContext.parent} />
            ) : null}

            {showReplyThread && replyDetailText ? (
              <div className="mt-3">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-app-muted">
                  Reply
                </p>
                <blockquote className="rounded-xl border border-app-border/50 bg-app-surface/90 px-3 py-2.5 text-[13px] leading-relaxed text-app-text">
                  {replyDetailText}
                </blockquote>
              </div>
            ) : null}

            {showQuote ? (
              <blockquote className="mt-4 rounded-xl border border-app-border/50 bg-app-inset/50 px-3 py-2.5 text-[13px] leading-relaxed text-app-muted">
                {bodyText}
              </blockquote>
            ) : !showReplyThread && bodyText ? (
              <p className="mt-4 text-[13px] leading-relaxed text-app-muted">{bodyText}</p>
            ) : null}            {presentation.mediaPreviewUrl ? (
              <div className="mt-4 overflow-hidden rounded-xl border border-app-border/50">
                <NotificationMedia>
                  <NotificationMediaThumbnail
                    src={presentation.mediaPreviewUrl}
                    count={
                      presentation.mediaPreviewCount && presentation.mediaPreviewCount > 1
                        ? presentation.mediaPreviewCount - 1
                        : undefined
                    }
                    isVideo={presentation.mediaIsVideo}
                  />
                </NotificationMedia>
              </div>
            ) : null}

            {presentation.subtitle?.trim() ? (
              <p className="mt-4 text-[12px] font-medium text-app-muted">
                <span className="text-app-muted/70">Context · </span>
                {presentation.subtitle.trim()}
              </p>
            ) : null}

            {primary.respondFriendRequestId && onRespondFriend ? (
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  disabled={isProcessing}
                  className="flex-1 rounded-lg border border-app-border py-2 text-[13px] font-medium text-app-muted hover:bg-app-inset"
                  onClick={() => {
                    if (!primary.respondFriendUserId) return;
                    onRespondFriend(primary.respondFriendRequestId!, 'DECLINED', {
                      userId: primary.respondFriendUserId,
                      notificationId: primary.linkedNotificationId,
                    });
                  }}
                >
                  Decline
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  className="flex-1 rounded-lg bg-accent py-2 text-[13px] font-semibold text-white"
                  onClick={() => {
                    if (!primary.respondFriendUserId) return;
                    onRespondFriend(primary.respondFriendRequestId!, 'ACCEPTED', {
                      userId: primary.respondFriendUserId,
                      notificationId: primary.linkedNotificationId,
                    });
                  }}
                >
                  Accept
                </button>
              </div>
            ) : null}

            {primary.respondHubInviteId && onRespondHubInvite ? (
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  disabled={isProcessing}
                  className="flex-1 rounded-lg border border-app-border py-2 text-[13px] font-medium"
                  onClick={() =>
                    onRespondHubInvite(primary.respondHubInviteId!, false, primary.linkedNotificationId)
                  }
                >
                  Decline
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  className="flex-1 rounded-lg bg-accent py-2 text-[13px] font-semibold text-white"
                  onClick={() =>
                    onRespondHubInvite(primary.respondHubInviteId!, true, primary.linkedNotificationId)
                  }
                >
                  Accept
                </button>
              </div>
            ) : null}

            {primary.respondCalendarEventId ? (
              <div className="mt-4">
                <CalendarEventInviteActions
                  eventId={primary.respondCalendarEventId}
                  responseStatus={calendarInviteStatusByEventId?.[primary.respondCalendarEventId]}
                  onComplete={onCalendarInviteResponded}
                  onUnauthorized={onUnauthorized}
                />
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="shrink-0 flex flex-col gap-2 border-t border-app-border/40 bg-app-surface p-4">
        {canOpen ? (
          <button
            type="button"
            onClick={() => onOpenDestination(primary)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-[13px] font-semibold text-white hover:brightness-105"
          >
            Open in workspace
            <FiArrowRight className="h-4 w-4" />
          </button>
        ) : null}
        {primary.notification && primary.isUnread && onMarkRead ? (
          <button
            type="button"
            onClick={() => onMarkRead(primary.notification!.id)}
            className="w-full rounded-xl border border-app-border py-2 text-[13px] font-medium text-app-text hover:bg-app-inset"
          >
            Mark as read
          </button>
        ) : null}
      </div>
    </aside>
  );
}