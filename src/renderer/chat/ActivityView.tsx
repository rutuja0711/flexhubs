import { useEffect, useMemo, useState } from 'react';
import { SearchIcon } from './ChatIcons';
import { ActivityDetailPanel } from './activity/ActivityDetailPanel';
import { ActivityFeedSection } from './activity/ActivityFeedSection';
import { ActivityFilterChips } from './activity/ActivityFilterChips';
import { ActivityInboxRow } from './activity/ActivityInboxRow';
import {
  ACTIVITY_FILTER_STORAGE_KEY,
  type ActivityFeedEntry,
  type ActivityListItem,
  type ActivityViewProps,
} from './activity/inboxTypes';
import {
  bucketItemsWithReactionGroups,
  buildCombinedActivityItems,
  emptyMessageForFilter,
  filterItemsByCategory,
  filterUnreadCount,
  groupItemsByDateSections,
  readStoredFilter,
} from './activity/inboxUtils';
import { FiBell, FiSettings } from 'react-icons/fi';

export type { ActivityViewProps } from './activity/inboxTypes';

export function ActivityView({
  notifications,
  pendingFriends,
  hubInvites,
  conversations,
  loading,
  error,
  onRetry,
  onNotificationClick,
  onRespondFriend,
  onRespondHubInvite,
  onMarkAllRead,
  onMarkNotificationRead,
  onOpenNotificationSettings,
  calendarInviteStatusByEventId,
  onCalendarInviteResponded,
  onUnauthorized,
}: ActivityViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState(readStoredFilter);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [detailOverlayOpen, setDetailOverlayOpen] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  useEffect(() => {
    try {
      sessionStorage.setItem(ACTIVITY_FILTER_STORAGE_KEY, activeFilter);
    } catch {
      // ignore
    }
  }, [activeFilter]);

  const combinedItems = useMemo(
    () => buildCombinedActivityItems(notifications, pendingFriends, hubInvites, conversations),
    [conversations, hubInvites, notifications, pendingFriends],
  );

  const unreadCount = combinedItems.filter((item) => item.isUnread).length;

  const filteredItems = useMemo(
    () => filterItemsByCategory(combinedItems, activeFilter, searchQuery),
    [activeFilter, combinedItems, searchQuery],
  );

  const openActivityItem = (item: ActivityListItem) => {
    if (item.kind === 'request') return;
    if (item.kind === 'hub-invite') {
      if (item.respondHubInviteId) return;
      if (item.notification) onNotificationClick(item.notification);
      return;
    }
    if (item.notification) onNotificationClick(item.notification);
  };

  const handleSelectItem = (item: ActivityListItem) => {
    setSelectedItemId(item.id);
    setDetailOverlayOpen(true);
    if (item.notification && item.isUnread && onMarkNotificationRead) {
      onMarkNotificationRead(item.notification.id);
    }
  };

  const handleOpenDestination = (item: ActivityListItem) => {
    openActivityItem(item);
  };

  const handleRespondFriend = async (
    requestId: string,
    status: 'ACCEPTED' | 'DECLINED',
    context: { userId: string; notificationId: string | null },
  ) => {
    if (!onRespondFriend) return;
    setProcessingId(requestId);
    try {
      await Promise.resolve(onRespondFriend(requestId, status, context));
    } finally {
      setProcessingId(null);
    }
  };

  const handleRespondHubInvite = async (
    inviteId: string,
    accept: boolean,
    linkedNotificationId?: string | null,
  ) => {
    if (!onRespondHubInvite) return;
    setProcessingId(inviteId);
    try {
      await Promise.resolve(onRespondHubInvite(inviteId, accept, linkedNotificationId));
    } finally {
      setProcessingId(null);
    }
  };

  const badgeForFilter = (filter: typeof activeFilter) =>
    filterUnreadCount(filter, combinedItems, unreadCount);

  const feedGroups = useMemo(() => {
    return groupItemsByDateSections(filteredItems).map((section, index) => ({
      key: `${section.label}-${index}`,
      label: section.label,
      sectionUnread: section.items.filter((i) => i.isUnread).length,
      entries: bucketItemsWithReactionGroups(section.items),
    }));
  }, [filteredItems]);

  const selectedEntry = useMemo((): ActivityFeedEntry | null => {
    if (!selectedItemId) return null;
    for (const group of feedGroups) {
      for (const entry of group.entries) {
        if (entry.type === 'single' && entry.item.id === selectedItemId) return entry;
        if (entry.type === 'reaction-group' && entry.items.some((i) => i.id === selectedItemId)) {
          return entry;
        }
      }
    }
    return null;
  }, [feedGroups, selectedItemId]);

  const renderFeed = () => {
    if (loading) {
      return (
        <div className="flex flex-col gap-6 py-12">
          {[1, 2].map((section) => (
            <div key={section} className="animate-pulse space-y-3">
              <div className="h-3 w-24 rounded bg-app-inset" />
              <div className="h-48 rounded-2xl border border-app-border/40 bg-app-card/30" />
            </div>
          ))}
        </div>
      );
    }
    if (error) {
      return (
        <div className="py-20 text-center">
          <p className="mb-3 text-[13px] text-accent-soft">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-xl border border-app-border bg-app-card px-4 py-2 text-[13px] font-semibold hover:bg-app-inset"
          >
            Try again
          </button>
        </div>
      );
    }
    if (filteredItems.length === 0) {
      const empty = emptyMessageForFilter(activeFilter);
      return (
        <div className="flex flex-col items-center py-24 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-dashed border-app-border bg-app-card/50">
            <FiBell className="h-6 w-6 text-app-muted/70" />
          </div>
          <p className="text-[15px] font-semibold text-app-text">{empty.title}</p>
          <p className="mt-1 max-w-sm text-[13px] text-app-muted">{empty.body}</p>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-8 pb-10">
        {feedGroups.map((group) => (
          <ActivityFeedSection
            key={group.key}
            label={group.label}
            sectionUnread={group.sectionUnread}
          >
            {group.entries.map((entry, entryIndex) => {
              const rowId = entry.type === 'single' ? entry.item.id : entry.id;
              const primary = entry.type === 'single' ? entry.item : entry.items[0];
              const isLast = entryIndex === group.entries.length - 1;
              return (
                <ActivityInboxRow
                  key={rowId}
                  entry={entry}
                  conversations={conversations}
                  selected={
                    selectedItemId === primary.id ||
                    selectedItemId === rowId ||
                    (entry.type === 'reaction-group' &&
                      entry.items.some((i) => i.id === selectedItemId))
                  }
                  isLast={isLast}
                  onSelect={handleSelectItem}
                  onOpenDestination={handleOpenDestination}
                  onMarkRead={onMarkNotificationRead}
                  onRespondFriend={handleRespondFriend}
                  onRespondHubInvite={handleRespondHubInvite}
                  isProcessing={
                    (Boolean(primary.respondFriendRequestId) &&
                      processingId === primary.respondFriendRequestId) ||
                    (Boolean(primary.respondHubInviteId) &&
                      processingId === primary.respondHubInviteId)
                  }
                  calendarInviteStatusByEventId={calendarInviteStatusByEventId}
                  onCalendarInviteResponded={onCalendarInviteResponded}
                  onUnauthorized={onUnauthorized}
                />
              );
            })}
          </ActivityFeedSection>
        ))}
      </div>
    );
  };
  return (
    <div className="flex h-full min-w-0 flex-col bg-app-surface text-app-text">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="shrink-0 bg-app-surface">
          <div className="flex flex-col gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold tracking-tight text-app-text sm:text-2xl">Activity</h1>
                  {unreadCount > 0 ? (
                    <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-[12px] font-bold text-accent">
                      {unreadCount} unread
                    </span>
                  ) : (
                    <span className="text-[12px] font-medium text-app-muted">All caught up</span>
                  )}
                </div>
                <p className="mt-1 hidden text-[13px] text-app-muted sm:block">
                  Updates from your hubs, messages, and team.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {onMarkAllRead ? (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="rounded-xl border border-app-border bg-app-card px-3.5 py-2 text-[13px] font-semibold text-app-text transition-colors hover:bg-app-inset"
                  >
                    Mark all read
                  </button>
                ) : null}
                {onOpenNotificationSettings ? (
                  <button
                    type="button"
                    onClick={onOpenNotificationSettings}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-app-border bg-app-card text-app-muted transition-colors hover:bg-app-inset hover:text-app-text"
                    aria-label="Notification settings"
                  >
                    <FiSettings className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="relative w-full min-w-0 max-w-xl">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-app-muted">
                <SearchIcon />
              </span>
              <input
                type="search"
                placeholder="Search activity…"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className="w-full rounded-xl border border-app-border/80 bg-app-card py-2.5 pl-10 pr-4 text-[13px] shadow-sm transition-all placeholder:text-app-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>

          <div className="mt-1 px-4 sm:px-6">
            <ActivityFilterChips
              activeFilter={activeFilter}
              onSelect={setActiveFilter}
              totalCount={combinedItems.length}
              unreadCount={unreadCount}
              badgeForFilter={badgeForFilter}
            />
          </div>
        </header>

        <div className="flex min-h-0 flex-1 overflow-hidden border-t border-app-border/40">
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            <div className="mx-auto w-full max-w-3xl min-w-0">{renderFeed()}</div>
          </div>

          <aside className="hidden min-h-0 w-[min(400px,36vw)] shrink-0 border-l border-app-border/50 bg-app-inset/20 xl:flex xl:flex-col">
            <ActivityDetailPanel
              entry={selectedEntry}
              conversations={conversations}
              onClose={() => setSelectedItemId(null)}
              onOpenDestination={handleOpenDestination}
              onMarkRead={onMarkNotificationRead}
              onRespondFriend={handleRespondFriend}
              onRespondHubInvite={handleRespondHubInvite}
              calendarInviteStatusByEventId={calendarInviteStatusByEventId}
              onCalendarInviteResponded={onCalendarInviteResponded}
              onUnauthorized={onUnauthorized}
              isProcessing={Boolean(processingId)}
              variant="panel"
            />
          </aside>
        </div>
      </div>

      {detailOverlayOpen && selectedEntry ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] xl:hidden"
            aria-label="Close details"
            onClick={() => setDetailOverlayOpen(false)}
          />
          <div className="xl:hidden">
            <ActivityDetailPanel
              entry={selectedEntry}
              conversations={conversations}
              onClose={() => {
                setDetailOverlayOpen(false);
                setSelectedItemId(null);
              }}
              onOpenDestination={handleOpenDestination}
              onMarkRead={onMarkNotificationRead}
              onRespondFriend={handleRespondFriend}
              onRespondHubInvite={handleRespondHubInvite}
              calendarInviteStatusByEventId={calendarInviteStatusByEventId}
              onCalendarInviteResponded={onCalendarInviteResponded}
              onUnauthorized={onUnauthorized}
              isProcessing={Boolean(processingId)}
              variant="overlay"
            />
          </div>
        </>
      ) : null}
    </div>
  );
}