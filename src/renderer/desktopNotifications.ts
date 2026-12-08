import { formatCallLogPreview, formatNotificationDisplayBody, parseCallLogContent } from '../shared/calls';
import { buildConversationListPreview, type ConversationItem } from '../shared/chat';
import type { MessageItem, NotificationItem, PendingFriendItem } from '../shared/messages';
import { getUserId } from '../shared/user';
import { getStoredUser } from './authApi';
import { APP_NOTIFICATION_ICON_SRC } from './brand/logoAssets';
import { playMessageNotificationSound } from './messageSound';
import { shouldDeliverDesktopNotifications } from './pushNotifications';
import {
  mapMessageToNotificationData,
  mapNotificationItemToFlexHubsData,
  mapPendingFriendToFlexHubsData,
  resolveNotificationPresentationType,
} from './ui/notifications/FlexHubsDesktopNotification';
import { isCallLogMessage } from '../shared/messages';

let notificationSnapshotReady = false;
const knownNotificationKeys = new Set<string>();
const shownMessageIds = new Set<string>();
const shownContentFingerprints = new Set<string>();
const inFlightAlertKeys = new Set<string>();
const recentConversationAlerts = new Map<string, number>();
const CONVERSATION_ALERT_COOLDOWN_MS = 10_000;
const pendingClicks = new Map<string, () => void>();
let clickListenerBound = false;

export type DesktopNotificationClickDetail = {
  tag?: string;
  conversationId?: string | null;
  messageId?: string | null;
};

let notificationNavigationFallback: ((detail: DesktopNotificationClickDetail) => void) | null =
  null;

export function registerNotificationNavigationFallback(
  handler: (detail: DesktopNotificationClickDetail) => void,
): () => void {
  bindNativeNotificationClicks();
  notificationNavigationFallback = handler;

  return () => {
    if (notificationNavigationFallback === handler) {
      notificationNavigationFallback = null;
    }
  };
}
let shouldPlayMessageSound: (() => boolean) | null = null;
const playedSoundMessageIds = new Set<string>();

function normalizeFingerprintPart(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function contentFingerprint(...parts: Array<string | null | undefined>): string {
  return `fp:${parts.map(normalizeFingerprintPart).join('|')}`;
}

function rememberAlertKey(key: string | null | undefined): void {
  if (!key) {
    return;
  }

  shownContentFingerprints.add(key);
}

function isAlertKeyKnown(key: string | null | undefined): boolean {
  if (!key) {
    return false;
  }

  return (
    knownNotificationKeys.has(key) ||
    shownMessageIds.has(key) ||
    shownContentFingerprints.has(key) ||
    inFlightAlertKeys.has(key)
  );
}

function collectNotificationAlertKeys(
  notification: NotificationItem,
  title?: string,
  body?: string,
): string[] {
  const keys = [getNotificationKey(notification)];

  if (notification.messageId) {
    keys.push(notification.messageId);
  }

  if (notification.conversationId) {
    keys.push(contentFingerprint(notification.conversationId, title ?? notification.title, body ?? notification.body));
  }

  keys.push(contentFingerprint(title ?? notification.title, body ?? notification.body));

  return [...new Set(keys.filter(Boolean))];
}

function claimAlertKeys(keys: string[]): boolean {
  const unique = [...new Set(keys.filter(Boolean))];

  if (unique.some((key) => isAlertKeyKnown(key))) {
    unique.forEach(rememberAlertKey);
    return false;
  }

  unique.forEach((key) => inFlightAlertKeys.add(key));
  return true;
}

function finalizeAlertKeys(keys: string[], delivered: boolean): void {
  const unique = [...new Set(keys.filter(Boolean))];

  unique.forEach((key) => inFlightAlertKeys.delete(key));

  if (delivered) {
    unique.forEach(rememberAlertKey);
  }
}

function rememberConversationAlert(conversationId?: string | null): void {
  if (!conversationId) {
    return;
  }

  recentConversationAlerts.set(conversationId, Date.now());
}

function wasConversationRecentlyAlerted(conversationId?: string | null): boolean {
  if (!conversationId) {
    return false;
  }

  const alertedAt = recentConversationAlerts.get(conversationId);
  return Boolean(alertedAt && Date.now() - alertedAt < CONVERSATION_ALERT_COOLDOWN_MS);
}

export function bindMessageNotificationSound(enabled: () => boolean): void {
  shouldPlayMessageSound = enabled;
}

function maybePlayAlertSound(messageId?: string): void {
  if (messageId) {
    if (playedSoundMessageIds.has(messageId)) {
      return;
    }

    playedSoundMessageIds.add(messageId);

    if (playedSoundMessageIds.size > 200) {
      const oldest = playedSoundMessageIds.values().next().value;

      if (oldest) {
        playedSoundMessageIds.delete(oldest);
      }
    }
  }

  if (shouldPlayMessageSound?.()) {
    void playMessageNotificationSound();
  }
}

export function isIncomingMessageNotification(notification: NotificationItem): boolean {
  const type = notification.type.toLowerCase();
  const title = notification.title.toLowerCase();
  return (
    (type.includes('message') && !type.includes('scheduled')) ||
    title === 'new message'
  );
}

function notificationIconUrl(): string {
  if (typeof APP_NOTIFICATION_ICON_SRC === 'string' && APP_NOTIFICATION_ICON_SRC.length > 0) {
    return APP_NOTIFICATION_ICON_SRC;
  }

  return new URL('./icon-256.png', window.location.href).href;
}

export function dismissDesktopNotificationForMessage(messageId: string): void {
  if (!messageId) {
    return;
  }

  void window.electronAPI?.dismissDesktopNotification?.({ tag: `message-${messageId}` });
}

export function dismissDesktopNotificationsForConversation(conversationId: string): void {
  if (!conversationId) {
    return;
  }

  void window.electronAPI?.dismissDesktopNotification?.({ conversationId });
}

function bindNativeNotificationClicks(): void {
  if (clickListenerBound || !window.electronAPI?.onDesktopNotificationClick) {
    return;
  }

  clickListenerBound = true;
  window.electronAPI.onDesktopNotificationClick((detail: string | DesktopNotificationClickDetail) => {
    const normalized: DesktopNotificationClickDetail =
      typeof detail === 'string' ? { tag: detail } : detail ?? {};
    const tag = normalized.tag ?? '';
    const onClick = tag ? pendingClicks.get(tag) : undefined;

    if (tag) {
      pendingClicks.delete(tag);
    }

    if (onClick) {
      onClick();
      return;
    }

    if (normalized.conversationId) {
      notificationNavigationFallback?.(normalized);
    }
  });
}

export function getNotificationKey(notification: NotificationItem): string {
  const id = notification.id.trim();
  if (id && !id.startsWith('notification-')) {
    return id;
  }

  return [
    notification.createdAt,
    notification.type,
    notification.title,
    notification.body,
  ].join('|');
}

export function seedNotificationSnapshot(notifications: NotificationItem[]): void {
  knownNotificationKeys.clear();

  for (const notification of notifications) {
    rememberShownNotification(notification);
  }

  notificationSnapshotReady = true;
}

export function markNotificationSeen(notification: NotificationItem): void {
  rememberShownNotification(notification);
}

export function markMessageNotificationShown(messageId: string): void {
  if (messageId) {
    shownMessageIds.add(messageId);
  }
}

export function hasShownMessageAlert(messageId: string | null | undefined): boolean {
  if (!messageId) {
    return false;
  }

  return shownMessageIds.has(messageId) || inFlightAlertKeys.has(messageId);
}

export function shouldSkipDuplicateMessageNotification(
  notification: NotificationItem,
): boolean {
  if (notification.messageId && hasShownMessageAlert(notification.messageId)) {
    return true;
  }

  if (
    isIncomingMessageNotification(notification) &&
    wasConversationRecentlyAlerted(notification.conversationId)
  ) {
    return true;
  }

  return false;
}

function wasAlreadyShown(notification: NotificationItem): boolean {
  return collectNotificationAlertKeys(notification).some((key) => isAlertKeyKnown(key));
}

function rememberShownNotification(notification: NotificationItem): void {
  knownNotificationKeys.add(getNotificationKey(notification));

  if (notification.messageId) {
    shownMessageIds.add(notification.messageId);
  }

  collectNotificationAlertKeys(notification).forEach(rememberAlertKey);
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) {
    return false;
  }

  if (Notification.permission === 'default') {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return false;
    }
  }

  if (typeof window.electronAPI?.showDesktopNotification === 'function' && Notification.permission !== 'denied') {
    return true;
  }

  if (Notification.permission === 'granted') {
    return true;
  }

  if (Notification.permission === 'denied') {
    return false;
  }

  const permission = await Notification.requestPermission();
  return permission === 'granted';
}

function logNotificationFailure(reason: string): void {
  console.warn('[FlexHubs] Desktop notification failed:', reason);
  void window.electronAPI?.logRendererDebug?.(`[FlexHubs] Desktop notification failed: ${reason}`);
}

async function openDesktopNotification(
  title: string,
  body: string,
  tag: string,
  onClick: () => void,
  payload?: any,
  navigation?: { conversationId?: string | null; messageId?: string | null },
): Promise<boolean> {
  bindNativeNotificationClicks();

  if (window.electronAPI?.showDesktopNotification) {
    pendingClicks.set(tag, onClick);

    const data = { ...(payload ?? {}), title, body, tag };
    data.id = data.id ?? tag;
    data.timestamp = data.timestamp ?? new Date().toISOString();

    if (navigation?.conversationId) {
      data.conversationId = navigation.conversationId;
    }

    if (navigation?.messageId) {
      data.messageId = navigation.messageId;
    }

    try {
      const ipcPayload = JSON.parse(
        JSON.stringify(data),
      ) as typeof data;
      const result = await window.electronAPI.showDesktopNotification(ipcPayload);

      if (!result.ok) {
        pendingClicks.delete(tag);
        logNotificationFailure(result.error ?? 'Native notification IPC returned ok:false.');
        return false;
      }

      return true;
    } catch (error) {
      pendingClicks.delete(tag);
      logNotificationFailure(error instanceof Error ? error.message : 'Native notification IPC failed.');
      return false;
    }
  }

  const allowed = await ensureNotificationPermission();

  if (!allowed) {
    logNotificationFailure('Notification permission is not granted.');
    return false;
  }

  try {
    const desktopNotification = new Notification(title || 'FlexHubs Desktop', {
      body,
      tag,
      icon: notificationIconUrl(),
    });

    desktopNotification.onclick = () => {
      window.focus();
      onClick();
      desktopNotification.close();
    };

    return true;
  } catch (error) {
    logNotificationFailure(error instanceof Error ? error.message : 'Unable to create notification.');
    return false;
  }
}

function parseSenderFromNotificationBody(body: string): string | null {
  const match = body.trim().match(/^([^:\n]{1,48}):\s([\s\S]+)$/);

  if (!match) {
    return null;
  }

  return match[1].trim() || null;
}

function isHubOrGroupConversation(
  conversation: Pick<ConversationItem, 'kind'> | null | undefined,
): boolean {
  return conversation?.kind === 'hub';
}

function resolveConversationForDesktopAlert(
  conversation: ConversationItem | null | undefined,
  conversationId: string | null | undefined,
  conversations: ConversationItem[],
): ConversationItem | null {
  if (conversation) {
    return conversation;
  }

  const id = conversationId?.trim();
  if (!id || conversations.length === 0) {
    return null;
  }

  return conversations.find((item) => item.id === id) ?? null;
}

export function formatDesktopMessageNotification(
  preview: string,
  senderName: string,
  conversation: Pick<ConversationItem, 'kind' | 'title'> | null,
): { title: string; body: string } {
  const trimmedPreview = preview.trim();
  const trimmedSender = senderName.trim() || 'Someone';

  if (isHubOrGroupConversation(conversation)) {
    return {
      title: conversation.title.trim() || 'Group message',
      body: buildConversationListPreview('hub', trimmedPreview, trimmedSender),
    };
  }

  const strippedPreview = parseSenderFromNotificationBody(trimmedPreview)
    ? trimmedPreview.replace(/^([^:\n]{1,48}):\s/, '').trim()
    : trimmedPreview;

  return {
    title: conversation?.title.trim() || trimmedSender || 'New message',
    body: strippedPreview || trimmedPreview || 'New message',
  };
}

export async function showDesktopNotification(
  notification: NotificationItem,
  onClick: () => void,
  conversation: Pick<ConversationItem, 'kind' | 'title'> | null = null,
  conversations: ConversationItem[] = [],
): Promise<boolean> {
  if (notification.messageId && hasShownMessageAlert(notification.messageId)) {
    rememberShownNotification(notification);
    return false;
  }

  if (
    isIncomingMessageNotification(notification) &&
    wasConversationRecentlyAlerted(notification.conversationId)
  ) {
    rememberShownNotification(notification);
    return false;
  }

  if (wasAlreadyShown(notification)) {
    rememberShownNotification(notification);
    return false;
  }

  const formattedBody = formatNotificationDisplayBody(
    notification.body || '',
    getUserId(getStoredUser()),
  );

  let title = notification.title || 'FlexHubs';
  let body = formattedBody;

  if (isIncomingMessageNotification(notification)) {
    const senderName =
      parseSenderFromNotificationBody(formattedBody) ?? notification.title.trim() ?? '';
    const resolvedConversation = resolveConversationForDesktopAlert(
      conversation,
      notification.conversationId,
      conversations,
    );
    const effectiveConversation =
      resolvedConversation ??
      (senderName && !notification.conversationId
        ? ({ kind: 'direct' as const, title: senderName } satisfies Pick<
            ConversationItem,
            'kind' | 'title'
          >)
        : senderName && parseSenderFromNotificationBody(formattedBody)
          ? ({ kind: 'hub' as const, title: 'Group message' } satisfies Pick<
              ConversationItem,
              'kind' | 'title'
            >)
          : null);
    const formatted = formatDesktopMessageNotification(
      formattedBody,
      senderName,
      effectiveConversation,
    );
    title = formatted.title;
    body = formatted.body;
  }

  const notificationKey = getNotificationKey(notification);
  const alertKeys = collectNotificationAlertKeys(notification, title, body);

  if (!claimAlertKeys(alertKeys)) {
    rememberShownNotification(notification);
    return false;
  }

  rememberShownNotification(notification);
  rememberConversationAlert(notification.conversationId);

  if (isIncomingMessageNotification(notification)) {
    maybePlayAlertSound(notification.messageId ?? undefined);
  }

  const presentation = mapNotificationItemToFlexHubsData(notification, {
    conversations,
    onClick,
  });

  if (isIncomingMessageNotification(notification)) {
    presentation.title = title;
    presentation.body = body;
  } else if (resolveNotificationPresentationType(notification) !== 'friend_request') {
    presentation.title = title;
    presentation.body = body || presentation.body;
  }

  presentation.isUnread = !notification.isRead;

  const tag = notification.messageId ? `message-${notification.messageId}` : notificationKey;

  const delivered = await openDesktopNotification(
    title,
    body,
    tag,
    onClick,
    { ...presentation, tag },
    {
      conversationId: notification.conversationId,
      messageId: notification.messageId,
    },
  );

  finalizeAlertKeys(alertKeys, delivered);

  if (!delivered) {
    knownNotificationKeys.delete(notificationKey);

    if (notification.messageId) {
      shownMessageIds.delete(notification.messageId);
    }
  }

  return delivered;
}

export function peekNewNotifications(notifications: NotificationItem[]): NotificationItem[] {
  if (!notificationSnapshotReady) {
    return [];
  }

  return notifications.filter((notification) => !wasAlreadyShown(notification));
}

export async function alertNewDesktopNotifications(
  notifications: NotificationItem[],
  onClick: (notification: NotificationItem) => void,
  onNewNotification?: (notification: NotificationItem) => void,
  resolveConversation?: (notification: NotificationItem) => ConversationItem | null,
  shouldSkip?: (notification: NotificationItem) => boolean,
  conversations: ConversationItem[] = [],
): Promise<void> {
  if (!notificationSnapshotReady) {
    seedNotificationSnapshot(notifications);
    return;
  }

  const candidates = peekNewNotifications(notifications).filter((notification) => {
    if (wasAlreadyShown(notification)) {
      rememberShownNotification(notification);
      return false;
    }

    if (shouldSkip?.(notification)) {
      rememberShownNotification(notification);
      return false;
    }

    return true;
  });

  for (const notification of candidates) {
    onNewNotification?.(notification);
    void showDesktopNotification(
      notification,
      () => onClick(notification),
      resolveConversation?.(notification) ?? null,
      conversations,
    );
  }
}

function messagePreview(message: MessageItem): string {
  if (isCallLogMessage(message)) {
    const callLog = parseCallLogContent(message.content);
    if (callLog) {
      return formatCallLogPreview(callLog, getUserId(getStoredUser()));
    }
  }

  const formattedBody = formatNotificationDisplayBody(
    message.content,
    getUserId(getStoredUser()),
  );

  if (formattedBody !== message.content.trim()) {
    return formattedBody;
  }

  const trimmed = message.content.trim();

  if (trimmed && trimmed !== 'sticker') {
    return trimmed.length > 140 ? `${trimmed.slice(0, 140)}…` : trimmed;
  }

  if (message.media.length > 0) {
    const kind = message.media[0]?.kind;
    if (kind === 'gif') return 'Sent a GIF';
    if (kind === 'sticker') return 'Sent a sticker';
    if (kind === 'image') return 'Sent an image';
    return 'Sent a file';
  }

  return 'New message';
}

export async function showIncomingMessageDesktopNotification(
  message: MessageItem,
  conversation: Pick<ConversationItem, 'kind' | 'title'> | null,
  onClick: () => void,
  conversationId?: string,
  avatarUrl?: string | null,
): Promise<boolean> {
  if (isCallLogMessage(message)) {
    return false;
  }

  if (hasShownMessageAlert(message.id)) {
    return false;
  }

  if (wasConversationRecentlyAlerted(conversationId)) {
    return false;
  }

  const effectiveConversation =
    conversation ??
    (message.senderName.trim()
      ? ({ kind: 'direct' as const, title: message.senderName.trim() } satisfies Pick<
          ConversationItem,
          'kind' | 'title'
        >)
      : null);

  const preview = messagePreview(message);
  const { title, body } = formatDesktopMessageNotification(
    preview,
    message.senderName,
    effectiveConversation,
  );
  const alertKeys = [
    message.id,
  ];

  if (shownMessageIds.has(message.id) || !claimAlertKeys(alertKeys)) {
    shownMessageIds.add(message.id);
    alertKeys.forEach(rememberAlertKey);
    return false;
  }

  shownMessageIds.add(message.id);
  alertKeys.forEach(rememberAlertKey);
  rememberConversationAlert(conversationId);
  maybePlayAlertSound(message.id);

  const hubContext = isHubOrGroupConversation(conversation);
  const payload = mapMessageToNotificationData(message, conversation?.title, hubContext);
  payload.avatarUrl = avatarUrl || payload.avatarUrl;
  payload.title = title;
  payload.body = body;
  payload.id = message.id;
  payload.timestamp = message.createdAt;
  if (hubContext && conversation) {
    payload.type = 'group_chat';
    payload.subtitle = conversation.title;
  }
  const delivered = await openDesktopNotification(
    title,
    body,
    `message-${message.id}`,
    onClick,
    payload,
    {
      conversationId: conversationId ?? null,
      messageId: message.id,
    },
  );

  finalizeAlertKeys(alertKeys, delivered);

  if (!delivered) {
    shownMessageIds.delete(message.id);
    playedSoundMessageIds.delete(message.id);
    return false;
  }

  return true;
}

export async function showIncomingCallDesktopNotification(
  callerName: string,
  video: boolean,
  callId: string,
  onClick: () => void,
): Promise<void> {
  const title = video ? 'Incoming video call' : 'Incoming voice call';
  const body = `${callerName} is calling you`;

  await openDesktopNotification(
    title,
    body,
    `call-${callId}`,
    onClick,
    {
      type: 'meeting_invite',
      title: callerName,
      body,
      id: callId,
      timestamp: new Date().toISOString(),
      avatarInitials: callerName.slice(0, 2).toUpperCase(),
    },
  );
}

export async function showGroupMeetingDesktopNotification(
  starterName: string,
  conversationTitle: string,
  video: boolean,
  onClick: () => void,
): Promise<void> {
  const title = video ? 'Video meeting started' : 'Voice meeting started';
  const body = `${starterName} started a meeting in ${conversationTitle}`;

  await openDesktopNotification(
    title,
    body,
    `meeting-${conversationTitle}-${Date.now()}`,
    onClick,
  );
}

export async function showCalendarEventReminder(
  title: string,
  body: string,
  onClick: () => void,
): Promise<void> {
  await openDesktopNotification(title || 'Calendar event', body, `calendar-${title}-${body}`, onClick);
}

export async function showWorkspaceInviteDesktopNotification(
  organizationLabel: string,
  role: string,
  onClick: () => void,
): Promise<void> {
  const label = organizationLabel.trim() || 'your team workspace';
  const body = `You've been invited to join ${label} as ${role || 'Member'}`;

  await openDesktopNotification(
    'Workspace invitation',
    body,
    `org-invite-${organizationLabel || role}`,
    onClick,
  );
}

const knownPendingFriendUserIds = new Set<string>();
let pendingFriendsSnapshotReady = false;

export function seedPendingFriendsSnapshot(items: PendingFriendItem[]): void {
  knownPendingFriendUserIds.clear();
  for (const item of items) {
    const key = item.userId || item.id;
    if (key) {
      knownPendingFriendUserIds.add(key);
    }
  }
  pendingFriendsSnapshotReady = true;
}

const knownPendingHubInviteIds = new Set<string>();
let pendingHubInvitesSnapshotReady = false;

export function seedPendingHubInvitesSnapshot(
  items: ReadonlyArray<{ id: string }>,
): void {
  knownPendingHubInviteIds.clear();
  for (const item of items) {
    if (item.id) {
      knownPendingHubInviteIds.add(item.id);
    }
  }
  pendingHubInvitesSnapshotReady = true;
}

export async function alertNewPendingHubInvites(
  items: ReadonlyArray<{
    id: string;
    channelName: string;
    inviterName: string;
  }>,
  onClick: () => void,
): Promise<void> {
  if (!shouldDeliverDesktopNotifications()) {
    if (!pendingHubInvitesSnapshotReady) {
      seedPendingHubInvitesSnapshot(items);
    }
    return;
  }

  if (!pendingHubInvitesSnapshotReady) {
    seedPendingHubInvitesSnapshot(items);
    return;
  }

  for (const item of items) {
    if (!item.id || knownPendingHubInviteIds.has(item.id)) {
      continue;
    }

    knownPendingHubInviteIds.add(item.id);
    const hubName = item.channelName.trim() || 'Hub';
    const inviter = item.inviterName.trim() || 'Someone';
    const title = hubName;
    const body = `${inviter} invited you to join`;

    void openDesktopNotification(
      title,
      body,
      `hub-invite-${item.id}`,
      onClick,
      {
        type: 'hub_invite',
        title,
        body,
        tag: `hub-invite-${item.id}`,
        id: item.id,
        timestamp: new Date().toISOString(),
      },
    );
  }
}

export async function alertNewPendingFriendRequests(
  items: PendingFriendItem[],
  onClick: () => void,
): Promise<void> {
  if (!shouldDeliverDesktopNotifications()) {
    if (!pendingFriendsSnapshotReady) {
      seedPendingFriendsSnapshot(items);
    }
    return;
  }

  if (!pendingFriendsSnapshotReady) {
    seedPendingFriendsSnapshot(items);
    return;
  }

  for (const item of items) {
    const key = item.userId || item.id;
    if (!key || knownPendingFriendUserIds.has(key)) {
      continue;
    }

    knownPendingFriendUserIds.add(key);
    const presentation = mapPendingFriendToFlexHubsData(item);

    void openDesktopNotification(
      presentation.title,
      presentation.body || 'Sent you a friend request',
      `friend-request-${key}`,
      onClick,
      { ...presentation, tag: `friend-request-${key}` },
    );
  }
}
