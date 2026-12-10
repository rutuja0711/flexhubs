import { normalizeUploadUrl, readUserStatusMessage, resolveAvatarUrl } from './profile';
import { decoratePreviewText, formatMessagePreview, normalizeMessage } from './messages';

export type ConversationKind = 'direct' | 'hub';

export type PresenceStatus = 'online' | 'away' | 'busy' | 'dnd' | 'offline';

export type ConversationItem = {
  id: string;
  kind: ConversationKind;
  title: string;
  subtitle: string;
  messagePreview: string;
  draftPreview: string | null;
  isDraftPreview: boolean;
  timestamp: string;
  avatarUrl: string | null;
  avatarInitials: string;
  isPinned: boolean;
  isSelf: boolean;
  status: PresenceStatus | null;
  peerStatusMessage?: string | null;
  peerSharePresence?: boolean;
  unreadCount: number;
  peerUserId: string | null;
  channelId: string | null;
  /** Workspace hub (channel); web `isChannel`. */
  isChannel?: boolean;
  /** Group chat (not a channel); web `isGroup && !isChannel`. */
  isGroupConversation?: boolean;
  notificationsSnoozed?: boolean;
  memberAvatars?: { url: string | null; initials: string }[];
  totalMemberCount?: number;
  /** False when the viewer has a pending hub invite (not joined yet). */
  isHubMember?: boolean;
  pendingHubInviteId?: string | null;
};

export type ConversationsPayload = {
  conversations: ConversationItem[];
};

export type UnreadCountPayload = {
  count: number;
};

const BROKEN_DIRECT_TITLES = new Set([
  'your account',
  'conversation',
  'direct message',
  'unknown user',
  'unknown',
]);

export function isBrokenDirectTitle(
  title: string,
  selfDisplayName?: string | null,
): boolean {
  const normalized = title.trim().toLowerCase();

  if (!normalized) {
    return true;
  }

  if (BROKEN_DIRECT_TITLES.has(normalized)) {
    return true;
  }

  const normalizedSelf = selfDisplayName?.trim().toLowerCase();

  if (normalizedSelf && normalized === normalizedSelf) {
    return true;
  }

  return normalized.includes('yourself');
}

export function sanitizeDirectDisplayName(
  title: string,
  selfDisplayName?: string | null,
  fallback = 'Direct message',
): string {
  const trimmed = title.trim();

  if (!isBrokenDirectTitle(trimmed, selfDisplayName)) {
    return trimmed;
  }

  const trimmedFallback = fallback.trim();

  if (trimmedFallback && !isBrokenDirectTitle(trimmedFallback, selfDisplayName)) {
    return trimmedFallback;
  }

  return 'Direct message';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  return value as Record<string, unknown>;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function readBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') {
    return value;
  }

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  return null;
}

function readNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function isTruthyFlag(value: unknown): boolean {
  return value === true || value === 1 || value === 'true' || value === '1';
}

const CONVERSATION_SNOOZE_KEYS = ['snoozed', 'isSnoozed', 'notificationsSnoozed'] as const;

function conversationSnoozeSources(
  record: Record<string, unknown>,
): Record<string, unknown>[] {
  return [
    record,
    asRecord(record.notificationSettings),
    asRecord(asRecord(record.membership)?.notificationSettings),
    asRecord(asRecord(record.member)?.notificationSettings),
    asRecord(asRecord(record.currentMember)?.notificationSettings),
  ].filter((item): item is Record<string, unknown> => item !== null);
}

export function readConversationSnoozeState(
  record: Record<string, unknown> | null | undefined,
): boolean | null {
  if (!record) {
    return null;
  }

  let sawSignal = false;

  for (const source of conversationSnoozeSources(record)) {
    for (const key of CONVERSATION_SNOOZE_KEYS) {
      if (source[key] === undefined || source[key] === null) {
        continue;
      }

      sawSignal = true;
      if (isTruthyFlag(source[key])) {
        return true;
      }
    }
  }

  return sawSignal ? false : null;
}

export function readConversationSnoozed(record: Record<string, unknown> | null | undefined): boolean {
  return readConversationSnoozeState(record) === true;
}

export const CONVERSATION_SNOOZE_OPTIONS = [
  { value: '30m', label: '30 minutes' },
  { value: '1h', label: '1 hour' },
  { value: '2h', label: '2 hours' },
  { value: '4h', label: '4 hours' },
  { value: '8h', label: '8 hours' },
  { value: '24h', label: '24 hours' },
  { value: 'tomorrow', label: 'Until tomorrow 9:00 AM' },
  { value: 'forever', label: 'Forever' },
] as const;

export function conversationSnoozeUntil(duration: string): string | null {
  if (duration === 'off' || duration === 'forever') {
    return null;
  }

  if (duration === 'tomorrow') {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    return tomorrow.toISOString();
  }

  const match = duration.match(/^(\d+)(m|h)$/);

  if (!match) {
    return null;
  }

  const amount = Number(match[1]);
  const until = new Date();

  if (match[2] === 'm') {
    until.setMinutes(until.getMinutes() + amount);
  } else {
    until.setHours(until.getHours() + amount);
  }

  return until.toISOString();
}

export function formatConversationSnoozeUntil(until: string | null, forever = false): string {
  if (forever || !until) {
    return 'Snoozed indefinitely';
  }

  const date = new Date(until);

  if (Number.isNaN(date.getTime())) {
    return 'Snoozed';
  }

  return `Snoozed until ${date.toLocaleString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
  })}`;
}

export function buildConversationSnoozePayload(duration: string): Record<string, unknown> {
  if (duration === 'off') {
    return {
      snoozed: false,
      snoozedForever: false,
      snoozedUntil: null,
      duration: 'off',
      snoozeDuration: 'off',
    };
  }

  if (duration === 'forever') {
    return {
      snoozed: true,
      snoozedForever: true,
      snoozedUntil: null,
      duration: 'forever',
      snoozeDuration: 'forever',
    };
  }

  const snoozedUntil = conversationSnoozeUntil(duration);

  return {
    snoozed: true,
    snoozedForever: false,
    snoozedUntil,
    duration,
    snoozeDuration: duration,
  };
}

export function withConversationSnoozed(
  record: Record<string, unknown> | null,
  snoozed: boolean,
): Record<string, unknown> | null {
  if (!record) {
    return record;
  }

  const existing = asRecord(record.notificationSettings) ?? {};

  return {
    ...record,
    notificationSettings: {
      ...existing,
      snoozed,
    },
  };
}

function initialsFromName(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  return name.slice(0, 2).toUpperCase();
}

function readMemberCount(record: Record<string, unknown>): number | null {
  const explicit =
    (typeof record.memberCount === 'number' && Number.isFinite(record.memberCount)
      ? record.memberCount
      : null) ??
    (typeof record.participantCount === 'number' && Number.isFinite(record.participantCount)
      ? record.participantCount
      : null);

  if (explicit !== null) {
    return explicit;
  }

  let largest = 0;

  for (const key of ['members', 'participants', 'users', 'groupMembers']) {
    const value = record[key];

    if (Array.isArray(value)) {
      largest = Math.max(largest, value.length);
    }
  }

  return largest > 0 ? largest : null;
}

export function isHubChannelConversation(conversation: ConversationItem): boolean {
  return (
    conversation.kind === 'hub' ||
    conversation.isChannel === true ||
    conversation.isGroupConversation === true
  );
}

function readConversationHubMembership(record: Record<string, unknown>): {
  isHubMember?: boolean;
  pendingHubInviteId?: string | null;
} {
  const pendingInviteId =
    readString(record.pendingInviteId) ??
    readString(record.pendingHubInviteId) ??
    readString(asRecord(record.membership)?.pendingInviteId);

  const isMemberFlag = readBoolean(record.isMember);

  const membership =
    asRecord(record.membership) ?? asRecord(record.member) ?? asRecord(record.currentMember);
  const membershipStatus = String(membership?.status ?? membership?.state ?? '').toUpperCase();
  const membershipPending =
    membershipStatus.includes('PENDING') ||
    membershipStatus.includes('INVIT') ||
    membership?.isMember === false;

  if (pendingInviteId) {
    return { isHubMember: false, pendingHubInviteId: pendingInviteId };
  }

  if (isMemberFlag === false || membershipPending) {
    return {
      isHubMember: false,
      pendingHubInviteId:
        pendingInviteId ?? readString(membership?.inviteId) ?? readString(membership?.pendingInviteId),
    };
  }

  if (isMemberFlag === true || readString(membership?.role)) {
    return { isHubMember: true, pendingHubInviteId: null };
  }

  return {};
}

export function applyPendingHubInvitesToConversations(
  conversations: ConversationItem[],
  invites: ReadonlyArray<{ id: string; conversationId: string; channelId: string }>,
): ConversationItem[] {
  if (!invites.length) {
    return conversations;
  }

  const inviteByConversationId = new Map<string, string>();
  const inviteByChannelId = new Map<string, string>();

  for (const invite of invites) {
    if (invite.conversationId) {
      inviteByConversationId.set(invite.conversationId, invite.id);
    }

    if (invite.channelId) {
      inviteByChannelId.set(invite.channelId, invite.id);
    }
  }

  return conversations.map((conversation) => {
    if (!isHubChannelConversation(conversation)) {
      return conversation;
    }

    const pendingId =
      inviteByConversationId.get(conversation.id) ??
      (conversation.channelId ? inviteByChannelId.get(conversation.channelId) : undefined);

    if (!pendingId) {
      return conversation;
    }

    if (conversation.isHubMember === true) {
      return {
        ...conversation,
        pendingHubInviteId: null,
      };
    }

    return {
      ...conversation,
      isHubMember: false,
      pendingHubInviteId: pendingId,
    };
  });
}

export function isJoinedHubConversation(conversation: ConversationItem): boolean {
  if (!isHubChannelConversation(conversation)) {
    return true;
  }

  if (conversation.isHubMember === true) {
    return true;
  }

  if (conversation.pendingHubInviteId) {
    return false;
  }

  return true;
}

export function hubConversationMatchesTarget(
  conversation: ConversationItem,
  target: { conversationId?: string | null; channelId?: string | null },
): boolean {
  const conversationId = target.conversationId?.trim() || null;
  const channelId = target.channelId?.trim() || null;

  if (!conversationId && !channelId) {
    return false;
  }

  return (
    (conversationId !== null && conversation.id === conversationId) ||
    (channelId !== null && conversation.channelId === channelId) ||
    (channelId !== null && conversation.id === channelId) ||
    (conversationId !== null && conversation.channelId === conversationId)
  );
}

export function markHubConversationsJoined(
  conversations: ConversationItem[],
  target: { conversationId?: string | null; channelId?: string | null },
): ConversationItem[] {
  if (!target.conversationId?.trim() && !target.channelId?.trim()) {
    return conversations;
  }

  return conversations.map((conversation) => {
    if (!isHubChannelConversation(conversation)) {
      return conversation;
    }

    if (!hubConversationMatchesTarget(conversation, target)) {
      return conversation;
    }

    return {
      ...conversation,
      isHubMember: true,
      pendingHubInviteId: null,
    };
  });
}

function readConversationChannelFlags(record: Record<string, unknown>): {
  isChannel: boolean;
  isGroupConversation: boolean;
} {
  const type = String(record.type ?? record.kind ?? record.conversationType ?? '').toUpperCase();

  const isChannel =
    record.isChannel === true ||
    record.isHub === true ||
    type.includes('HUB') ||
    type.includes('CHANNEL') ||
    Boolean(record.hubId);

  const isGroupConversation =
    !isChannel &&
    (record.isGroup === true || type === 'GROUP' || (type.includes('GROUP') && !type.includes('CHANNEL')));

  return { isChannel, isGroupConversation };
}

function inferKind(record: Record<string, unknown>): ConversationKind {
  const { isChannel, isGroupConversation } = readConversationChannelFlags(record);

  if (isChannel || isGroupConversation) {
    return 'hub';
  }

  const type = String(record.type ?? record.kind ?? record.conversationType ?? '').toUpperCase();

  if (
    type === 'DIRECT' ||
    type === 'DM' ||
    type === 'PRIVATE' ||
    type === 'ONE_TO_ONE' ||
    type === 'ONE-TO-ONE'
  ) {
    return 'direct';
  }

  if (record.isDirect === true || record.isDm === true || record.isOneToOne === true) {
    return 'direct';
  }

  const memberCount = readMemberCount(record);

  if (memberCount !== null && memberCount <= 2 && !record.isGroup) {
    return 'direct';
  }

  if (Boolean(record.channelId) && memberCount !== null && memberCount > 2) {
    return 'hub';
  }

  if (memberCount !== null && memberCount > 2) {
    return 'hub';
  }

  return 'direct';
}

function readConversationUnread(record: Record<string, unknown>): number {
  const direct =
    readNumber(record.unreadCount) ??
    readNumber(record.unread) ??
    readNumber(record.unreadMessagesCount) ??
    readNumber(record.unreadMessages);

  if (direct !== null) {
    return direct;
  }

  const membership =
    asRecord(record.membership) ?? asRecord(record.member) ?? asRecord(record.currentMember);

  if (membership) {
    return readNumber(membership.unreadCount) ?? readNumber(membership.unread) ?? 0;
  }

  return 0;
}

function inferPresence(record: Record<string, unknown>): PresenceStatus | null {
  const raw =
    readString(record.presenceStatus) ??
    readString(record.status) ??
    readString(record.presence) ??
    readString(record.userStatus) ??
    readString(record.onlineStatus) ??
    readString(record.state);

  if (record.isOnline === true || record.online === true) {
    return 'online';
  }

  if ((record.isOnline === false || record.online === false) && !raw) {
    return 'offline';
  }

  if (!raw) {
    return null;
  }

  const status = raw.toLowerCase().replace(/[\s_-]+/g, '');

  if (status === 'online' || status === 'available' || status === 'active') {
    return 'online';
  }

  if (status === 'dnd' || status.includes('donotdisturb')) {
    return 'dnd';
  }

  if (status === 'busy') {
    return 'busy';
  }

  if (status === 'away' || status === 'idle') {
    return 'away';
  }

  if (status === 'offline') {
    return 'offline';
  }

  if (status.includes('offline')) {
    return 'offline';
  }

  if (status.includes('online') || status.includes('available')) {
    return 'online';
  }

  if (status.includes('away') || status.includes('idle')) {
    return 'away';
  }

  if (status.includes('dnd') || status.includes('disturb')) {
    return 'dnd';
  }

  if (status.includes('busy')) {
    return 'busy';
  }

  return null;
}

export function normalizePresenceUserId(userId: string): string {
  return userId.trim().toLowerCase();
}

export function lookupPresenceStatus(
  statusByUserId: ReadonlyMap<string, PresenceStatus>,
  userId: string | null | undefined,
): PresenceStatus | undefined {
  if (!userId) {
    return undefined;
  }

  return statusByUserId.get(normalizePresenceUserId(userId));
}

function inferLivePresenceFromRecord(record: Record<string, unknown>): PresenceStatus | null {
  const presenceStatus =
    readString(record.status) ??
    readString(record.presenceStatus) ??
    readString(record.presence) ??
    readString(record.onlineStatus);

  if (presenceStatus) {
    return mapApiPresenceToStatus(presenceStatus);
  }

  if (record.isOnline === true || record.online === true) {
    return 'online';
  }

  if (record.isOnline === false || record.online === false) {
    return 'offline';
  }

  return null;
}

function readDirectPeerUserRecord(
  record: Record<string, unknown>,
  viewerUserId: string | null,
): Record<string, unknown> | null {
  if (inferKind(record) !== 'direct') {
    return null;
  }

  const viewerId = viewerUserId ?? readViewerUserId(record);

  for (const key of ['members', 'participants', 'users']) {
    const value = record[key];

    if (!Array.isArray(value)) {
      continue;
    }

    for (const entry of value) {
      const member = asRecord(entry);

      if (!member) {
        continue;
      }

      const user = asRecord(member.user) ?? asRecord(member.profile) ?? member;
      const userId =
        readString(user.id) ??
        readString(member.userId) ??
        readString(member.id);

      if (!userId || userId === viewerId) {
        continue;
      }

      return user;
    }
  }

  for (const key of ['otherUser', 'peer', 'recipient', 'participant', 'partner', 'dmUser'] as const) {
    const nestedUser = asRecord(record[key]);

    if (!nestedUser) {
      continue;
    }

    const nestedId =
      readString(nestedUser.id) ??
      readString(nestedUser.userId) ??
      readString(nestedUser._id);

    if (nestedId && nestedId !== viewerId) {
      return nestedUser;
    }
  }

  return null;
}

function readDirectPeerStatusMessage(
  record: Record<string, unknown>,
  viewerUserId: string | null,
): string | null {
  const peerUser = readDirectPeerUserRecord(record, viewerUserId);
  const message = peerUser ? readUserStatusMessage(peerUser) : readUserStatusMessage(record);

  return message.trim() ? message.trim() : null;
}

function readDirectPeerMemberSnapshot(
  record: Record<string, unknown>,
  viewerUserId: string | null,
): { status: PresenceStatus | null; sharePresence: boolean } {
  if (inferKind(record) !== 'direct') {
    return { status: null, sharePresence: true };
  }

  const viewerId = viewerUserId ?? readViewerUserId(record);

  for (const key of ['members', 'participants', 'users']) {
    const value = record[key];

    if (!Array.isArray(value)) {
      continue;
    }

    for (const entry of value) {
      const member = asRecord(entry);

      if (!member) {
        continue;
      }

      const user = asRecord(member.user) ?? asRecord(member.profile) ?? member;
      const userId =
        readString(user.id) ??
        readString(member.userId) ??
        readString(member.id);

      if (!userId || userId === viewerId) {
        continue;
      }

      const sharePresence =
        readBoolean(user.sharePresence) ??
        readBoolean(user.shareOnlineStatus) ??
        readBoolean(member.sharePresence) ??
        true;

      const status =
        mapApiPresenceToStatus(readString(user.status) ?? readString(member.status)) ??
        inferPresence({
          status: readString(user.status) ?? readString(member.status),
          presenceStatus: readString(user.presenceStatus) ?? readString(member.presenceStatus),
          presence: readString(user.presence) ?? readString(member.presence),
        });

      const bootstrapStatus = status === 'online' ? null : status;

      return { status: bootstrapStatus, sharePresence };
    }
  }

  for (const key of ['otherUser', 'peer', 'recipient', 'participant', 'partner', 'dmUser'] as const) {
    const nestedUser = asRecord(record[key]);

    if (!nestedUser) {
      continue;
    }

    const nestedId =
      readString(nestedUser.id) ??
      readString(nestedUser.userId) ??
      readString(nestedUser._id);

    if (nestedId && nestedId !== viewerId) {
      return {
        status: mapApiPresenceToStatus(readString(nestedUser.status)),
        sharePresence:
          readBoolean(nestedUser.sharePresence) ??
          readBoolean(nestedUser.shareOnlineStatus) ??
          true,
      };
    }
  }

  return { status: null, sharePresence: true };
}

function readDirectPeerPresence(
  record: Record<string, unknown>,
  viewerUserId: string | null,
): PresenceStatus | null {
  if (inferKind(record) !== 'direct') {
    return null;
  }

  const viewerId = viewerUserId ?? readViewerUserId(record);

  for (const key of ['members', 'participants', 'users']) {
    const value = record[key];

    if (!Array.isArray(value)) {
      continue;
    }

    for (const entry of value) {
      const member = asRecord(entry);

      if (!member) {
        continue;
      }

      const user = asRecord(member.user) ?? asRecord(member.profile) ?? member;
      const userId =
        readString(user.id) ??
        readString(member.userId) ??
        readString(member.id);

      if (!userId || userId === viewerId) {
        continue;
      }

      const status = inferLivePresenceFromRecord({
        presenceStatus:
          readString(member.presenceStatus) ?? readString(user.presenceStatus) ?? undefined,
        presence: readString(member.presence) ?? readString(user.presence) ?? undefined,
        isOnline: member.isOnline ?? user.isOnline,
        online: member.online ?? user.online,
        onlineStatus:
          readString(member.onlineStatus) ?? readString(user.onlineStatus) ?? undefined,
      });

      if (status) {
        return status;
      }
    }
  }

  for (const key of ['otherUser', 'peer', 'recipient', 'participant', 'partner', 'dmUser'] as const) {
    const nestedUser = asRecord(record[key]);

    if (!nestedUser) {
      continue;
    }

    const nestedId =
      readString(nestedUser.id) ??
      readString(nestedUser.userId) ??
      readString(nestedUser._id);

    if (nestedId && nestedId !== viewerId) {
      const status = inferLivePresenceFromRecord(nestedUser);

      if (status) {
        return status;
      }
    }
  }

  return null;
}

export function mapApiPresenceToStatus(value: string | null | undefined): PresenceStatus | null {
  if (!value) {
    return null;
  }

  return inferPresence({ presenceStatus: value, status: value });
}

/** Live presence from `/realtime/presence` or presence events — unknown values are offline. */
export function mapLivePresenceToStatus(value: string | null | undefined): PresenceStatus {
  return mapApiPresenceToStatus(value) ?? 'offline';
}

function readDirectPeerUserId(
  record: Record<string, unknown>,
  viewerUserId: string | null = readViewerUserId(record),
): string | null {
  if (inferKind(record) !== 'direct') {
    return null;
  }

  const memberIds: string[] = [];

  for (const key of ['members', 'participants', 'users']) {
    const value = record[key];

    if (!Array.isArray(value)) {
      continue;
    }

    for (const entry of value) {
      const member = asRecord(entry);
      if (!member) {
        continue;
      }

      const user = asRecord(member.user) ?? member;
      const userId =
        readString(user.id) ??
        readString(member.userId) ??
        readString(member.id);

      if (userId) {
        memberIds.push(userId);
      }
    }
  }

  const viewerId = viewerUserId;

  if (viewerId && memberIds.length > 0) {
    const peerId = memberIds.find((id) => id !== viewerId);

    if (peerId) {
      return peerId;
    }
  }

  if (memberIds.length === 2) {
    return memberIds.find((id) => id !== viewerId) ?? memberIds[1];
  }

  for (const key of ['otherUser', 'peer', 'recipient', 'participant', 'partner', 'dmUser'] as const) {
    const nestedUser = asRecord(record[key]);

    if (!nestedUser) {
      continue;
    }

    const nestedId =
      readString(nestedUser.id) ??
      readString(nestedUser.userId) ??
      readString(nestedUser._id);

    if (nestedId && nestedId !== viewerId) {
      return nestedId;
    }
  }

  const directId =
    readString(record.otherUserId) ??
    readString(record.peerUserId) ??
    readString(record.recipientId) ??
    readString(record.targetUserId) ??
    readString(record.dmUserId) ??
    readString(record.partnerId) ??
    readString(record.participantId);

  if (directId && directId !== viewerId) {
    return directId;
  }

  const fallbackUser = asRecord(record.user);
  const fallbackUserId =
    readString(fallbackUser?.id) ??
    readString(fallbackUser?.userId) ??
    readString(fallbackUser?._id);

  if (fallbackUserId && fallbackUserId !== viewerId && !memberIds.includes(fallbackUserId)) {
    return fallbackUserId;
  }

  return null;
}

function readDraftPreview(record: Record<string, unknown>): string | null {
  const direct =
    readString(record.draftPreview) ??
    readString(record.draft_preview) ??
    readString(record.messageDraft) ??
    readString(record.messageDraftPreview) ??
    readString(record.draftContent);

  if (direct) {
    return direct;
  }

  const draft = asRecord(record.draft) ?? asRecord(record.messageDraft);
  return draft
    ? readString(draft.content) ?? readString(draft.text) ?? readString(draft.body)
    : null;
}

function buildConversationSubtitle(messagePreview: string, draftPreview: string | null): {
  subtitle: string;
  isDraftPreview: boolean;
} {
  const trimmedDraft = draftPreview?.trim();
  if (trimmedDraft) {
    return {
      subtitle: `Draft: ${trimmedDraft}`,
      isDraftPreview: true,
    };
  }

  return {
    subtitle: messagePreview,
    isDraftPreview: false,
  };
}

export function applyDraftPreviewToConversation(
  conversation: ConversationItem,
  draftPreview: string | null,
): ConversationItem {
  const { subtitle, isDraftPreview } = buildConversationSubtitle(
    conversation.messagePreview,
    draftPreview,
  );
  const normalizedDraft = draftPreview?.trim() || null;

  if (
    conversation.draftPreview === normalizedDraft &&
    conversation.subtitle === subtitle &&
    conversation.isDraftPreview === isDraftPreview
  ) {
    return conversation;
  }

  return {
    ...conversation,
    draftPreview: normalizedDraft,
    subtitle,
    isDraftPreview,
  };
}

export function areConversationSidebarListsEqual(
  left: ConversationItem[],
  right: ConversationItem[],
): boolean {
  if (left.length !== right.length) {
    return false;
  }

  for (let index = 0; index < left.length; index += 1) {
    const a = left[index];
    const b = right[index];

    if (
      a.id !== b.id ||
      a.title !== b.title ||
      a.subtitle !== b.subtitle ||
      a.timestamp !== b.timestamp ||
      a.unreadCount !== b.unreadCount ||
      a.isPinned !== b.isPinned ||
      a.status !== b.status ||
      a.avatarUrl !== b.avatarUrl ||
      a.draftPreview !== b.draftPreview ||
      a.isDraftPreview !== b.isDraftPreview
    ) {
      return false;
    }
  }

  return true;
}

export function seedDraftPreviewCache(
  conversations: ConversationItem[],
  cache: Record<string, string | null | undefined>,
): void {
  for (const conversation of conversations) {
    const conversationId = conversation.id;

    if (
      Object.prototype.hasOwnProperty.call(cache, conversationId) &&
      cache[conversationId] === null
    ) {
      // Client cleared this draft (e.g. after send); don't resurrect from stale API data.
      continue;
    }

    const preview = conversation.draftPreview?.trim();

    if (preview) {
      cache[conversationId] = preview;
    }
  }
}

export function mergeConversationDraftPreviews(
  conversations: ConversationItem[],
  draftPreviews: Readonly<Record<string, string | null | undefined>>,
  activeConversationId?: string | null,
  activeDraft?: string,
): ConversationItem[] {
  return conversations.map((conversation) => {
    if (activeConversationId && conversation.id === activeConversationId) {
      return applyDraftPreviewToConversation(conversation, activeDraft?.trim() || null);
    }

    if (!Object.prototype.hasOwnProperty.call(draftPreviews, conversation.id)) {
      return conversation;
    }

    const cached = draftPreviews[conversation.id];
    return applyDraftPreviewToConversation(conversation, cached?.trim() || null);
  });
}

function readMessageSenderName(record: Record<string, unknown>): string | null {
  const sender = asRecord(record.sender) ?? asRecord(record.user) ?? asRecord(record.author);

  return (
    readString(record.senderName) ??
    (sender
      ? readString(sender.name) ??
        readString(sender.displayName) ??
        readString(sender.username)
      : null)
  );
}

function prefixGroupPreview(senderName: string | null | undefined, preview: string): string {
  const trimmedPreview = preview.trim();
  const trimmedSender = senderName?.trim();

  if (!trimmedPreview || !trimmedSender || trimmedSender === 'Unknown') {
    return trimmedPreview;
  }

  const separator = trimmedPreview.indexOf(': ');
  if (separator > 0 && separator < 48) {
    const existingSender = trimmedPreview.slice(0, separator).trim();
    if (existingSender.toLowerCase() === trimmedSender.toLowerCase()) {
      return trimmedPreview;
    }
  }

  return `${trimmedSender}: ${trimmedPreview}`;
}

export function buildConversationListPreview(
  kind: ConversationKind,
  preview: string,
  senderName?: string | null,
): string {
  const trimmed = preview.trim();

  if (!trimmed) {
    return '';
  }

  if (kind !== 'hub') {
    return decoratePreviewText(trimmed);
  }

  return decoratePreviewText(prefixGroupPreview(senderName, trimmed));
}

function readLastMessagePreview(record: Record<string, unknown>): string {
  const kind = inferKind(record);
  const lastMessage = asRecord(record.lastMessage) ?? asRecord(record.latestMessage);

  if (lastMessage) {
    const normalized = normalizeMessage(lastMessage, 0);
    const preview = formatMessagePreview(normalized);

    if (preview) {
      const senderName = readMessageSenderName(lastMessage) ?? normalized.senderName;
      return buildConversationListPreview(kind, preview, senderName);
    }
  }

  const fallback =
    readString(record.preview) ??
    readString(record.lastMessagePreview) ??
    readString(record.subtitle) ??
    '';

  return buildConversationListPreview(kind, fallback);
}

function readMemberPeople(record: Record<string, unknown>): Record<string, unknown>[] {
  const participants = Array.isArray(record.participants) ? record.participants : [];
  const members = Array.isArray(record.members) ? record.members : [];
  const users = Array.isArray(record.users) ? record.users : [];

  return [...participants, ...members, ...users]
    .map(asRecord)
    .filter((item): item is Record<string, unknown> => item !== null);
}

function readViewerUserId(record: Record<string, unknown>): string | null {
  return (
    readString(record.viewerId) ??
    readString(record.currentUserId) ??
    readString(asRecord(record.membership)?.userId)
  );
}

function readDirectConversationPeerTitle(
  record: Record<string, unknown>,
  viewerId: string | null = readViewerUserId(record),
): string | null {
  for (const member of readMemberPeople(record)) {
    const user = asRecord(member.user) ?? member;
    const memberId =
      readString(user.id) ??
      readString(member.userId) ??
      readString(member.id);

    if (viewerId && memberId === viewerId) {
      continue;
    }

    const name =
      readString(user.username) ??
      readString(user.name) ??
      readString(user.displayName) ??
      readString(member.username) ??
      readString(member.name) ??
      readString(member.displayName);

    if (name) {
      return name;
    }
  }

  return null;
}

function readConversationTitle(
  record: Record<string, unknown>,
  viewerUserId: string | null = readViewerUserId(record),
): string {
  if (inferKind(record) === 'direct') {
    const peerTitle = readDirectConversationPeerTitle(record, viewerUserId);

    if (peerTitle && !isBrokenDirectTitle(peerTitle)) {
      return peerTitle;
    }
  }

  const directName =
    readString(record.name) ??
    readString(record.title) ??
    readString(record.displayName);

  if (directName && !isBrokenDirectTitle(directName)) {
    return directName;
  }

  const member = readMemberPeople(record)[0];

  if (member) {
    const user = asRecord(member.user) ?? member;

    const memberName =
      readString(user.username) ??
      readString(user.name) ??
      readString(user.displayName) ??
      readString(member.username) ??
      readString(member.name) ??
      readString(member.displayName);

    if (memberName && !isBrokenDirectTitle(memberName)) {
      return memberName;
    }
  }

  return inferKind(record) === 'direct' ? 'Direct message' : 'Conversation';
}

function readConversationId(record: Record<string, unknown>, index: number): string {
  const nested = asRecord(record.conversation);
  const id =
    readString(record.id) ??
    readString(record.conversationId) ??
    readString(record._id) ??
    readString(nested?.id);

  return id ?? `conversation-${index}`;
}

function readAvatarPeerRecord(
  record: Record<string, unknown>,
  viewerUserId: string | null,
): Record<string, unknown> | null {
  for (const key of ['otherUser', 'peer', 'recipient', 'participant', 'partner', 'dmUser'] as const) {
    const nested = asRecord(record[key]);

    if (nested) {
      return nested;
    }
  }

  for (const member of readMemberPeople(record)) {
    const user = asRecord(member.user) ?? member;
    const memberId =
      readString(user.id) ??
      readString(member.userId) ??
      readString(member.id);

    if (viewerUserId && memberId === viewerUserId) {
      continue;
    }

    return user;
  }

  return null;
}

function readAvatar(
  record: Record<string, unknown>,
  viewerUserId: string | null = readViewerUserId(record),
): { url: string | null; initials: string } {
  const title = readConversationTitle(record, viewerUserId);
  const conversationUrl = resolveAvatarUrl(record);

  if (conversationUrl) {
    return { url: conversationUrl, initials: initialsFromName(title) };
  }

  const peerRecord = readAvatarPeerRecord(record, viewerUserId);

  if (peerRecord) {
    const peerUrl = resolveAvatarUrl(peerRecord);
    const peerName =
      readString(peerRecord.name) ??
      readString(peerRecord.displayName) ??
      readString(peerRecord.username) ??
      title;

    return {
      url: peerUrl,
      initials: initialsFromName(peerName),
    };
  }

  return { url: null, initials: initialsFromName(title) };
}

function readTimestamp(record: Record<string, unknown>): string {
  const lastMessage = asRecord(record.lastMessage) ?? asRecord(record.latestMessage);

  return (
    readString(record.updatedAt) ??
    readString(record.lastMessageAt) ??
    readString(lastMessage?.createdAt) ??
    readString(record.createdAt) ??
    ''
  );
}

export function extractConversationRecords(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.map(asRecord).filter((item): item is Record<string, unknown> => item !== null);
  }

  const record = asRecord(payload);

  if (!record) {
    return [];
  }

  const collected: Record<string, unknown>[] = [];

  for (const key of [
    'conversations',
    'direct',
    'directMessages',
    'hubs',
    'channels',
    'groups',
    'items',
    'results',
  ]) {
    const value = record[key];

    if (Array.isArray(value)) {
      const fromHubList = key === 'hubs' || key === 'channels' || key === 'groups';
      collected.push(
        ...value
          .map(asRecord)
          .filter((item): item is Record<string, unknown> => item !== null)
          .map((item) =>
            fromHubList
              ? {
                  ...item,
                  isHub: item.isHub === false ? item.isHub : true,
                  isGroup: key === 'groups' ? true : item.isGroup,
                }
              : item,
          ),
      );
    }
  }

  if (collected.length > 0) {
    return collected;
  }

  const nestedData = asRecord(record.data);

  if (nestedData) {
    const nested = extractConversationRecords(nestedData);

    if (nested.length > 0) {
      return nested;
    }
  }

  return [];
}

export function readDirectPeerDisplayName(
  record: Record<string, unknown>,
  viewerUserId?: string | null,
): string | null {
  const viewerId = viewerUserId ?? readViewerUserId(record);
  const peerTitle = readDirectConversationPeerTitle(record, viewerId);

  if (peerTitle && !isBrokenDirectTitle(peerTitle)) {
    return peerTitle;
  }

  return null;
}

function readConversationPinned(record: Record<string, unknown>): boolean {
  if (
    record.isPinned === true ||
    record.pinned === true ||
    record.favorite === true ||
    record.isFavorite === true ||
    record.isFavorited === true
  ) {
    return true;
  }

  if (readString(record.favoritedAt)) {
    return true;
  }

  const membership =
    asRecord(record.membership) ?? asRecord(record.member) ?? asRecord(record.currentMember);

  if (
    membership &&
    (membership.isFavorite === true ||
      membership.favorite === true ||
      membership.isFavorited === true ||
      readString(membership.favoritedAt))
  ) {
    return true;
  }

  return false;
}

function flattenConversationRecord(record: Record<string, unknown>): Record<string, unknown> {
  const nested = asRecord(record.conversation);

  if (!nested) {
    return record;
  }

  const merged: Record<string, unknown> = { ...nested };

  for (const key of [
    'isFavorite',
    'favorite',
    'favoritedAt',
    'isFavorited',
    'isPinned',
    'pinned',
    'unreadCount',
    'unread',
    'lastMessage',
    'latestMessage',
    'draft',
    'notificationSettings',
    'membership',
    'member',
    'currentMember',
    'hub',
    'channel',
    'group',
    'members',
    'groupMembers',
    'participants',
    'users',
    'memberCount',
    'participantCount',
  ] as const) {
    if (record[key] !== undefined && record[key] !== null) {
      merged[key] = record[key];
    }
  }

  merged.id = readString(record.id) ?? readString(nested.id) ?? readString(record.conversationId) ?? merged.id;

  return merged;
}

export function normalizeConversation(
  record: Record<string, unknown>,
  index: number,
  viewerUserId?: string | null,
): ConversationItem {
  const source = flattenConversationRecord(record);
  const viewerId = viewerUserId ?? readViewerUserId(source);
  const title = readConversationTitle(source, viewerId);
  const avatar = readAvatar(source, viewerId);
  const messagePreview = readLastMessagePreview(source);
  const draftPreview = readDraftPreview(source);
  const { subtitle, isDraftPreview } = buildConversationSubtitle(messagePreview, draftPreview);

  const isSelf =
    source.isSelf === true || source.isYourself === true || title.toLowerCase().includes('yourself');

  const peerSnapshot =
    inferKind(source) === 'direct' && !isSelf
      ? readDirectPeerMemberSnapshot(source, viewerId)
      : { status: readDirectPeerPresence(source, viewerId), sharePresence: true };

  const channelFlags = readConversationChannelFlags(source);
  const hubMembership = readConversationHubMembership(source);

  return {
    id: readConversationId(source, index),
    kind: inferKind(source),
    title,
    subtitle,
    messagePreview,
    draftPreview: draftPreview?.trim() || null,
    isDraftPreview,
    timestamp: readTimestamp(source),
    avatarUrl: avatar.url,
    avatarInitials: avatar.initials,
    isPinned: readConversationPinned(source),
    isSelf,
    status: peerSnapshot.status,
    peerSharePresence: inferKind(source) === 'direct' && !isSelf ? peerSnapshot.sharePresence : undefined,
    unreadCount: readConversationUnread(source),
    peerUserId: readDirectPeerUserId(source, viewerId),
    channelId: readHubChannelId(source),
    isChannel: channelFlags.isChannel,
    isGroupConversation: channelFlags.isGroupConversation,
    notificationsSnoozed: readConversationSnoozed(source),
    peerStatusMessage:
      inferKind(source) === 'direct' && !isSelf
        ? readDirectPeerStatusMessage(source, viewerId)
        : undefined,
    ...readConversationMembers(source),
    ...hubMembership,
  };
}

function readConversationMembers(source: Record<string, unknown>): {
  memberAvatars?: { url: string | null; initials: string }[];
  totalMemberCount?: number;
} {
  const hub = asRecord(source.hub);
  const channel = asRecord(source.channel);
  const group = asRecord(source.group);
  const nestedCount = asRecord(source._count) ?? asRecord(source.count);

  const memberSources = [source, hub, channel, group].filter(
    (entry): entry is Record<string, unknown> => entry !== null,
  );

  const membersList: Record<string, unknown>[] = [];
  const seenMemberKeys = new Set<string>();

  for (const record of memberSources) {
    for (const member of collectHubMembers(record)) {
      const user = asRecord(member.user) ?? asRecord(member.profile) ?? member;
      const memberKey =
        readString(user.id) ??
        readString(member.userId) ??
        readString(member.id) ??
        `${membersList.length}`;

      if (seenMemberKeys.has(memberKey)) {
        continue;
      }

      seenMemberKeys.add(memberKey);
      membersList.push(member);
    }
  }

  const totalMemberCount =
    readNumber(source.memberCount) ??
    readNumber(source.participantCount) ??
    readNumber(source.membersCount) ??
    readNumber(hub?.memberCount) ??
    readNumber(hub?.membersCount) ??
    readNumber(channel?.memberCount) ??
    readNumber(group?.memberCount) ??
    readNumber(nestedCount?.members) ??
    readNumber(nestedCount?.memberCount) ??
    (membersList.length > 0 ? membersList.length : null);

  const viewerUserId = readViewerUserId(source);

  const avatars = membersList
    .map((member) => {
      const user = asRecord(member.user) ?? asRecord(member.profile) ?? member;
      const avatar = readAvatar(user, viewerUserId);
      const memberUrl = resolveAvatarUrl(member);

      if (!avatar.url && memberUrl) {
        return { url: memberUrl, initials: avatar.initials };
      }

      return avatar;
    })
    .filter((avatar, index, list) => {
      const signature = `${avatar.url ?? ''}:${avatar.initials}`;
      return list.findIndex((item) => `${item.url ?? ''}:${item.initials}` === signature) === index;
    });

  if (avatars.length === 0 && inferKind(source) === 'hub') {
    const fallback = readAvatar(source, viewerUserId);
    if (fallback.url || fallback.initials) {
      return {
        memberAvatars: [fallback],
        totalMemberCount: totalMemberCount ?? 1,
      };
    }
  }

  if (avatars.length === 0) {
    return totalMemberCount && totalMemberCount > 0 ? { totalMemberCount } : {};
  }

  return {
    memberAvatars: avatars,
    totalMemberCount: totalMemberCount ?? avatars.length,
  };
}

export function readConversationMemberPreview(record: Record<string, unknown>): {
  memberAvatars?: { url: string | null; initials: string }[];
  totalMemberCount?: number;
} {
  return readConversationMembers(flattenConversationRecord(record));
}

export function mergeConversationMemberPreview(
  conversation: ConversationItem,
  record: Record<string, unknown>,
): ConversationItem {
  if (conversation.kind !== 'hub') {
    return conversation;
  }

  const preview = readConversationMemberPreview(record);
  const existingAvatars = conversation.memberAvatars ?? [];
  const nextAvatars = preview.memberAvatars ?? [];
  const existingTotal = conversation.totalMemberCount ?? existingAvatars.length;
  const nextTotal = preview.totalMemberCount ?? nextAvatars.length;
  const mergedTotal = Math.max(existingTotal, nextTotal);

  if (nextAvatars.length === 0 && mergedTotal <= existingTotal) {
    return mergedTotal > existingTotal
      ? { ...conversation, totalMemberCount: mergedTotal }
      : conversation;
  }

  const useNextAvatars =
    nextAvatars.length > existingAvatars.length ||
    (nextAvatars.length === existingAvatars.length && nextTotal >= existingTotal);

  return {
    ...conversation,
    memberAvatars: useNextAvatars ? nextAvatars : existingAvatars,
    totalMemberCount: mergedTotal,
  };
}

export function readHubChannelId(
  source: Record<string, unknown> | null | undefined,
  fallbackId?: string | null,
): string | null {
  const record = source ?? {};
  const channel = asRecord(record.channel);
  const hub = asRecord(record.hub);

  return (
    readString(record.channelId) ??
    readString(record.hubId) ??
    readString(channel?.id) ??
    readString(hub?.id) ??
    (fallbackId?.trim() ? fallbackId.trim() : null)
  );
}

export function findConversationByAnyId(
  conversations: ConversationItem[],
  id: string | null | undefined,
): ConversationItem | null {
  if (!id) {
    return null;
  }

  const normalizedId = id.trim();

  if (!normalizedId) {
    return null;
  }

  const byPrimaryId = conversations.find((item) => item.id === normalizedId);

  if (byPrimaryId) {
    return byPrimaryId;
  }

  const byPeerUserId = findDirectConversationForUser(conversations, normalizedId);

  if (byPeerUserId) {
    return byPeerUserId;
  }

  const byChannelId = conversations.find(
    (item) => item.channelId !== null && item.channelId === normalizedId,
  );

  if (byChannelId) {
    return byChannelId;
  }

  const byConversationAsChannelId = conversations.find(
    (item) => item.channelId !== null && item.id === normalizedId,
  );

  if (byConversationAsChannelId) {
    return byConversationAsChannelId;
  }

  return null;
}

export function resolveTypingConversationId(
  rawConversationId: string,
  conversations: ConversationItem[],
  senderUserId?: string | null,
): string {
  const matched =
    findConversationByAnyId(conversations, rawConversationId) ??
    (senderUserId ? findDirectConversationForUser(conversations, senderUserId) : null);

  return matched?.id ?? rawConversationId;
}

export function resolveConversationForMessage(
  conversations: ConversationItem[],
  rawConversationId: string,
  senderUserId?: string | null,
): { conversationId: string; conversation: ConversationItem | null } {
  const conversation =
    findConversationByAnyId(conversations, rawConversationId) ??
    (senderUserId ? findDirectConversationForUser(conversations, senderUserId) : null);

  return {
    conversationId: conversation?.id ?? rawConversationId,
    conversation,
  };
}

export function normalizeConversations(
  payload: unknown,
  viewerUserId?: string | null,
): ConversationItem[] {
  return dedupeDirectConversations(
    extractConversationRecords(payload).map((record, index) =>
      normalizeConversation(record, index, viewerUserId),
    ),
  );
}

export function mergeConversationLists(
  existing: ConversationItem[],
  incoming: ConversationItem[],
): ConversationItem[] {
  const byId = new Map<string, ConversationItem>();

  for (const conversation of existing) {
    byId.set(conversation.id, conversation);
  }

  for (const conversation of incoming) {
    const previous = byId.get(conversation.id);
    const previousTime = previous ? conversationRecency(previous) : 0;
    const incomingTime = conversationRecency(conversation);
    const timestamp =
      previous && previousTime > incomingTime ? previous.timestamp : conversation.timestamp;
    const preserveLiveDirectPresence =
      Boolean(previous) && conversation.kind === 'direct' && !conversation.isSelf;

    byId.set(conversation.id, {
      ...previous,
      ...conversation,
      timestamp,
      isPinned: conversation.isPinned,
      ...(preserveLiveDirectPresence
        ? {
            status: previous.status,
            peerStatusMessage:
              previous.peerStatusMessage?.trim() ||
              conversation.peerStatusMessage?.trim() ||
              previous.peerStatusMessage,
          }
        : {}),
    });
  }

  return [...byId.values()];
}

function conversationRecency(conversation: ConversationItem): number {
  const time = Date.parse(conversation.timestamp);
  return Number.isNaN(time) ? 0 : time;
}

function directDedupeKey(conversation: ConversationItem): string | null {
  if (conversation.kind !== 'direct' || conversation.isSelf || !conversation.peerUserId) {
    return null;
  }

  return `user:${conversation.peerUserId.toLowerCase()}`;
}

function mergeSelfConversationPick(
  existing: ConversationItem,
  incoming: ConversationItem,
): ConversationItem {
  const keepExisting = conversationRecency(existing) >= conversationRecency(incoming);
  const winner = keepExisting ? existing : incoming;
  const loser = keepExisting ? incoming : existing;
  return {
    ...winner,
    isPinned: winner.isPinned || loser.isPinned,
  };
}

export function dedupeDirectConversations(conversations: ConversationItem[]): ConversationItem[] {
  const byId = new Map<string, ConversationItem>();

  for (const conversation of conversations) {
    byId.set(conversation.id, conversation);
  }

  let selfConversation: ConversationItem | null = null;
  const withoutSelf: ConversationItem[] = [];

  for (const conversation of byId.values()) {
    if (conversation.isSelf) {
      selfConversation = selfConversation
        ? mergeSelfConversationPick(selfConversation, conversation)
        : conversation;
      continue;
    }

    withoutSelf.push(conversation);
  }

  const byPeer = new Map<string, ConversationItem>();
  const passthrough: ConversationItem[] = [];

  for (const conversation of withoutSelf) {
    const key = directDedupeKey(conversation);

    if (!key) {
      passthrough.push(conversation);
      continue;
    }

    const existing = byPeer.get(key);

    if (!existing) {
      byPeer.set(key, conversation);
      continue;
    }

    const keepExisting = conversationRecency(existing) >= conversationRecency(conversation);
    const picked = keepExisting ? existing : conversation;
    byPeer.set(key, {
      ...picked,
      isPinned: existing.isPinned || conversation.isPinned,
    });
  }

  const brokenTitleByKey = new Map<string, ConversationItem>();
  const finalPassthrough: ConversationItem[] = [];

  for (const conversation of passthrough) {
    if (
      conversation.kind !== 'direct' ||
      conversation.peerUserId ||
      !isBrokenDirectTitle(conversation.title)
    ) {
      finalPassthrough.push(conversation);
      continue;
    }

    const key = conversation.title.trim().toLowerCase();
    const existing = brokenTitleByKey.get(key);

    if (!existing || conversationRecency(conversation) > conversationRecency(existing)) {
      brokenTitleByKey.set(key, conversation);
    }
  }

  const deduped = [...finalPassthrough, ...brokenTitleByKey.values(), ...byPeer.values()];
  return selfConversation ? [selfConversation, ...deduped] : deduped;
}

export function repairConversationPeerIds(
  conversations: ConversationItem[],
  currentUserId: string | null,
): ConversationItem[] {
  if (!currentUserId) {
    return conversations;
  }

  return conversations.map((conversation) => {
    if (
      conversation.kind !== 'direct' ||
      conversation.isSelf ||
      !conversation.peerUserId ||
      conversation.peerUserId !== currentUserId
    ) {
      return conversation;
    }

    return {
      ...conversation,
      peerUserId: null,
    };
  });
}

export function findDirectConversationForUser(
  conversations: ConversationItem[],
  userId: string,
): ConversationItem | null {
  const normalizedId = userId.toLowerCase();

  const matches = conversations.filter(
    (conversation) =>
      conversation.kind === 'direct' &&
      !conversation.isSelf &&
      conversation.peerUserId?.toLowerCase() === normalizedId,
  );

  if (matches.length === 0) {
    return null;
  }

  return [...matches].sort((left, right) => conversationRecency(right) - conversationRecency(left))[0];
}

export type DirectChatMetadata = {
  peerUserId: string;
  displayName: string;
};

export function collectDirectPeerUserIds(conversations: ConversationItem[]): string[] {
  return [
    ...new Set(
      conversations
        .filter(
          (conversation) =>
            conversation.kind === 'direct' &&
            !conversation.isSelf &&
            Boolean(conversation.peerUserId),
        )
        .map((conversation) => conversation.peerUserId as string),
    ),
  ];
}

export function applyStoredDirectChatMetadata(
  conversations: ConversationItem[],
  metadataByConversationId: Readonly<Record<string, DirectChatMetadata>>,
  selfDisplayName?: string | null,
): ConversationItem[] {
  return conversations.map((conversation) => {
    const stored = metadataByConversationId[conversation.id];

    if (!stored || conversation.kind !== 'direct' || conversation.isSelf) {
      return conversation;
    }

    if (isBrokenDirectTitle(stored.displayName, selfDisplayName)) {
      return conversation;
    }

    return patchDirectConversationMetadata(
      conversation,
      stored.peerUserId,
      stored.displayName,
      selfDisplayName,
    );
  });
}

export function findConversationForPeerUserId(
  conversations: ConversationItem[],
  userId: string,
  metadataByConversationId: Readonly<Record<string, DirectChatMetadata>> = {},
): ConversationItem | null {
  const byPeer = findDirectConversationForUser(conversations, userId);

  if (byPeer) {
    return byPeer;
  }

  for (const conversation of conversations) {
    if (conversation.kind !== 'direct' || conversation.isSelf) {
      continue;
    }

    const stored = metadataByConversationId[conversation.id];

    if (stored?.peerUserId === userId) {
      return patchDirectConversationMetadata(conversation, stored.peerUserId, stored.displayName);
    }
  }

  return null;
}

export function teammateHasDirectChat(
  conversations: ConversationItem[],
  teammate: { id: string; name: string; username?: string },
  metadataByConversationId: Readonly<Record<string, DirectChatMetadata>> = {},
): boolean {
  return Boolean(findConversationForPeerUserId(conversations, teammate.id, metadataByConversationId));
}

export function findDirectConversationForTeammate(
  conversations: ConversationItem[],
  teammate: { id: string; name: string; username?: string },
): ConversationItem | null {
  return findDirectConversationForUser(conversations, teammate.id);
}

export function filterTeammatesWithoutDirectChat<T extends { id: string; name: string; username?: string }>(
  teammates: T[],
  conversations: ConversationItem[],
  metadataByConversationId: Readonly<Record<string, DirectChatMetadata>> = {},
): T[] {
  return teammates.filter(
    (teammate) => !teammateHasDirectChat(conversations, teammate, metadataByConversationId),
  );
}

/** Web: hide empty DMs from the main list; hubs/channels always show once joined. */
export function isConversationStarted(conversation: ConversationItem): boolean {
  if (conversation.isSelf) {
    return true;
  }

  if (isHubChannelConversation(conversation)) {
    return isJoinedHubConversation(conversation);
  }

  if (conversation.unreadCount > 0) {
    return true;
  }

  if (conversation.draftPreview?.trim()) {
    return true;
  }

  if (conversation.messagePreview?.trim()) {
    return true;
  }

  const subtitle = conversation.subtitle?.trim();

  if (!subtitle || conversation.isDraftPreview) {
    return false;
  }

  const normalized = subtitle.toLowerCase();

  if (
    normalized.includes('no messages yet') ||
    normalized.includes('say hello') ||
    normalized === 'start a conversation'
  ) {
    return false;
  }

  return true;
}

export function collectStartedDirectPeerUserIds(conversations: ConversationItem[]): Set<string> {
  const ids = new Set<string>();

  for (const conversation of conversations) {
    if (conversation.kind !== 'direct' || conversation.isSelf || !conversation.peerUserId) {
      continue;
    }

    if (isConversationStarted(conversation)) {
      ids.add(conversation.peerUserId);
    }
  }

  return ids;
}

export function filterTeammatesForSidebar<T extends { id: string }>(
  teammates: T[],
  conversations: ConversationItem[],
): T[] {
  const activePeerIds = collectStartedDirectPeerUserIds(conversations);
  return teammates.filter((teammate) => !activePeerIds.has(teammate.id));
}

export type SidebarConversationTab = 'all' | 'direct' | 'hub';

export function filterConversationsForSidebarTab(
  conversations: ConversationItem[],
  tab: SidebarConversationTab,
): ConversationItem[] {
  return conversations.filter((conversation) => {
    if (tab === 'all') {
      return true;
    }

    if (tab === 'hub') {
      return conversation.isChannel === true || conversation.isGroupConversation === true;
    }

    return (
      conversation.kind === 'direct' &&
      conversation.isChannel !== true &&
      conversation.isGroupConversation !== true
    );
  });
}

export function filterStartedConversationsForSidebar(
  conversations: ConversationItem[],
  options?: { keepConversationId?: string | null },
): ConversationItem[] {
  const keepId = options?.keepConversationId ?? null;

  return conversations.filter((conversation) => {
    if (keepId && conversation.id === keepId) {
      if (isHubChannelConversation(conversation) && !isJoinedHubConversation(conversation)) {
        return false;
      }

      return true;
    }

    return isConversationStarted(conversation);
  });
}

export function prepareSidebarConversationList(
  conversations: ConversationItem[],
  options?: {
    tab?: SidebarConversationTab;
    selectedId?: string | null;
  },
): ConversationItem[] {
  const tab = options?.tab ?? 'all';
  const started = filterStartedConversationsForSidebar(conversations, {
    keepConversationId: options?.selectedId ?? null,
  });
  return filterConversationsForSidebarTab(started, tab);
}

export function isGeneratedAvatarUrl(url: string | null | undefined): boolean {
  if (!url?.trim()) {
    return false;
  }

  return /dicebear\.com/i.test(url);
}

/** Prefer a stable upload URL over a generated avatar when sources disagree. */
export function pickPreferredAvatarUrl(
  incoming: string | null | undefined,
  current: string | null | undefined,
): string | null {
  const next = incoming?.trim() ? normalizeUploadUrl(incoming.trim()) : null;
  const existing = current?.trim() ? normalizeUploadUrl(current.trim()) : null;

  if (!next) {
    return existing;
  }

  if (!existing || next === existing) {
    return next;
  }

  if (!isGeneratedAvatarUrl(next)) {
    return next;
  }

  if (isGeneratedAvatarUrl(existing)) {
    return next;
  }

  return existing;
}

export function enrichSidebarConversationAvatars(
  conversations: ConversationItem[],
  options: {
    viewerDisplayName?: string | null;
    viewerAvatarUrl?: string | null;
    teammateAvatars?: ReadonlyMap<string, string | null>;
    peerAvatars?: ReadonlyMap<string, string | null>;
  },
): ConversationItem[] {
  const { viewerDisplayName, viewerAvatarUrl, teammateAvatars, peerAvatars } = options;

  return conversations.map((conversation) => {
    if (conversation.isSelf) {
      const normalizedTitle = conversation.title.trim().toLowerCase();
      const shouldRenameSelf =
        Boolean(viewerDisplayName?.trim()) &&
        (normalizedTitle.includes('saved') ||
          normalizedTitle.includes('yourself') ||
          normalizedTitle === 'direct message');

      const nextTitle = shouldRenameSelf ? viewerDisplayName!.trim() : conversation.title;
      const nextAvatar =
        viewerAvatarUrl ??
        (conversation.avatarUrl && !isGeneratedAvatarUrl(conversation.avatarUrl)
          ? conversation.avatarUrl
          : null) ??
        conversation.avatarUrl;

      if (nextTitle === conversation.title && nextAvatar === conversation.avatarUrl) {
        return conversation;
      }

      return {
        ...conversation,
        title: nextTitle,
        avatarUrl: nextAvatar,
        avatarInitials: initialsFromName(nextTitle),
      };
    }

    if (conversation.kind !== 'direct' || !conversation.peerUserId) {
      return conversation;
    }

    const rosterUrl = teammateAvatars?.get(conversation.peerUserId) ?? null;
    const cachedPeerUrl = peerAvatars?.get(conversation.peerUserId) ?? null;
    const currentUrl = conversation.avatarUrl;

    let preferredUrl: string | null = null;

    if (rosterUrl) {
      preferredUrl = rosterUrl;
    } else if (cachedPeerUrl) {
      preferredUrl = cachedPeerUrl;
    } else if (currentUrl && !isGeneratedAvatarUrl(currentUrl)) {
      preferredUrl = currentUrl;
    }

    const mergedUrl = pickPreferredAvatarUrl(preferredUrl, currentUrl);
    if (!mergedUrl || mergedUrl === currentUrl) {
      return conversation;
    }

    return { ...conversation, avatarUrl: mergedUrl };
  });
}

const SIDEBAR_PRESENCE_RANK: Record<PresenceStatus, number> = {
  online: 0,
  away: 1,
  busy: 2,
  dnd: 3,
  offline: 4,
};

export function sortSidebarTeammates<T extends { id: string; name: string }>(
  teammates: T[],
  presenceByUserId?: ReadonlyMap<string, PresenceStatus>,
): T[] {
  return [...teammates].sort((left, right) => {
    const leftRank = SIDEBAR_PRESENCE_RANK[presenceByUserId?.get(left.id) ?? 'offline'] ?? 4;
    const rightRank = SIDEBAR_PRESENCE_RANK[presenceByUserId?.get(right.id) ?? 'offline'] ?? 4;

    if (leftRank !== rightRank) {
      return leftRank - rightRank;
    }

    return left.name.localeCompare(right.name);
  });
}

/** Hub / group member lists: signed-in user first, stable order for everyone else. */
export function sortMemberListWithViewerFirst<T extends { id: string }>(
  members: T[],
  viewerUserId: string | null | undefined,
): T[] {
  if (!viewerUserId) {
    return members;
  }

  const self: T[] = [];
  const others: T[] = [];

  for (const member of members) {
    if (member.id === viewerUserId) {
      self.push(member);
    } else {
      others.push(member);
    }
  }

  return [...self, ...others];
}

export function collectSidebarPresenceUserIds(
  conversations: ConversationItem[],
  teammates: ReadonlyArray<{ id: string }>,
): string[] {
  return [
    ...new Set([...collectDirectPeerUserIds(conversations), ...teammates.map((teammate) => teammate.id)]),
  ];
}

export function patchDirectConversationMetadata(
  conversation: ConversationItem,
  peerUserId: string,
  title: string,
  selfDisplayName?: string | null,
  avatarUrl?: string | null,
  peerStatusMessage?: string | null,
): ConversationItem {
  const resolvedTitle = sanitizeDirectDisplayName(title, selfDisplayName, conversation.title);
  const trimmedStatus = peerStatusMessage?.trim();

  return {
    ...conversation,
    kind: 'direct',
    peerUserId,
    title: resolvedTitle,
    avatarUrl: pickPreferredAvatarUrl(avatarUrl, conversation.avatarUrl),
    avatarInitials: initialsFromName(resolvedTitle),
    ...(trimmedStatus
      ? { peerStatusMessage: trimmedStatus }
      : peerStatusMessage === ''
        ? { peerStatusMessage: null }
        : {}),
  };
}

export function reconcileDirectConversations(
  conversations: ConversationItem[],
  currentUserId: string | null,
  currentUserDisplayName: string,
  teammatesById: ReadonlyMap<string, { name: string; username?: string }>,
): ConversationItem[] {
  const normalizedSelfName = currentUserDisplayName.trim().toLowerCase();

  return conversations.map((conversation) => {
    if (conversation.kind !== 'direct' || conversation.isSelf) {
      return conversation;
    }

    let peerUserId =
      conversation.peerUserId && conversation.peerUserId !== currentUserId
        ? conversation.peerUserId
        : null;

    if (!peerUserId) {
      for (const [teammateId, teammate] of teammatesById.entries()) {
        if (teammateId === currentUserId) {
          continue;
        }

        const teammateName = teammate.name.trim().toLowerCase();
        const teammateUsername = teammate.username?.trim().toLowerCase() ?? '';
        const title = conversation.title.trim().toLowerCase();

        if (
          (teammateName && title === teammateName) ||
          (teammateUsername && title === teammateUsername)
        ) {
          peerUserId = teammateId;
          break;
        }
      }
    }

    if (peerUserId) {
      const teammate = teammatesById.get(peerUserId);
      const teammateName = teammate?.name.trim() || teammate?.username?.trim() || '';
      const displayName =
        teammateName && !isBrokenDirectTitle(teammateName, currentUserDisplayName)
          ? teammateName
          : conversation.title;

      if (
        !isBrokenDirectTitle(displayName, currentUserDisplayName) &&
        (conversation.peerUserId !== peerUserId ||
          isBrokenDirectTitle(conversation.title, currentUserDisplayName) ||
          conversation.title.trim().toLowerCase() === normalizedSelfName)
      ) {
        return patchDirectConversationMetadata(
          conversation,
          peerUserId,
          displayName,
          currentUserDisplayName,
        );
      }

      if (conversation.peerUserId !== peerUserId) {
        return { ...conversation, peerUserId };
      }
    }

    if (isBrokenDirectTitle(conversation.title, currentUserDisplayName)) {
      return {
        ...conversation,
        peerUserId: peerUserId ?? conversation.peerUserId,
        title: 'Direct message',
      };
    }

    if (normalizedSelfName && conversation.title.trim().toLowerCase() === normalizedSelfName) {
      return {
        ...conversation,
        peerUserId: null,
        title: 'Direct message',
      };
    }

    return conversation;
  });
}

export function dropBrokenDirectConversations(
  conversations: ConversationItem[],
  currentUserId: string | null,
  currentUserDisplayName: string,
): ConversationItem[] {
  const normalizedSelfName = currentUserDisplayName.trim().toLowerCase();

  return conversations.filter((conversation) => {
    if (conversation.kind !== 'direct' || conversation.isSelf) {
      return true;
    }

    if (conversation.peerUserId && conversation.peerUserId !== currentUserId) {
      return true;
    }

    if (!normalizedSelfName) {
      return !isBrokenDirectTitle(conversation.title, currentUserDisplayName);
    }

    return (
      conversation.title.trim().toLowerCase() !== normalizedSelfName &&
      !isBrokenDirectTitle(conversation.title, currentUserDisplayName)
    );
  });
}

export function buildPlaceholderDirectConversation(
  conversationId: string,
  peerUserId: string,
  title: string,
): ConversationItem {
  return {
    id: conversationId,
    kind: 'direct',
    title,
    subtitle: '',
    messagePreview: '',
    draftPreview: null,
    isDraftPreview: false,
    timestamp: new Date().toISOString(),
    avatarUrl: null,
    avatarInitials: initialsFromName(title),
    isPinned: false,
    isSelf: false,
    status: null,
    unreadCount: 0,
    peerUserId,
    channelId: null,
    notificationsSnoozed: false,
  };
}

function collectHubMembers(record: Record<string, unknown>): Record<string, unknown>[] {
  const rawMembers = [record.groupMembers, record.members, record.participants, record.users].find((value) =>
    Array.isArray(value),
  );

  if (!Array.isArray(rawMembers)) {
    return [];
  }

  return rawMembers.map(asRecord).filter((item): item is Record<string, unknown> => item !== null);
}

function isHubAdminMember(member: Record<string, unknown>): boolean {
  const user = asRecord(member.user);
  const role = String(member.role ?? user?.role ?? '').toUpperCase();
  return (
    role === 'ADMIN' ||
    role === 'OWNER' ||
    member.isAdmin === true ||
    user?.isAdmin === true
  );
}

function statsFromHubRecord(record: Record<string, unknown>): { memberCount: number; adminCount: number } {
  const nestedCount = asRecord(record._count) ?? asRecord(record.count);
  const members = collectHubMembers(record);
  const memberCount =
    readNumber(record.memberCount) ??
    readNumber(record.membersCount) ??
    readNumber(record.participantCount) ??
    readNumber(nestedCount?.members) ??
    readNumber(nestedCount?.memberCount) ??
    (members.length > 0 ? members.length : 0);
  const admins = members.filter(isHubAdminMember);
  const adminCount =
    readNumber(record.adminCount) ??
    readNumber(record.adminsCount) ??
    (admins.length > 0 ? admins.length : 0);

  return { memberCount, adminCount };
}

export function mergeHubPanelRecord(source: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!source) {
    return null;
  }

  const channel = asRecord(source.channel);
  const hub = asRecord(source.hub);
  const group = asRecord(source.group);
  const nested = channel ?? hub ?? group;
  const membership = asRecord(source.membership) ?? asRecord(nested?.membership);

  const merged: Record<string, unknown> = nested ? { ...nested, ...source } : { ...source };

  if (membership) {
    merged.membership = membership;

    if (merged.myRole === undefined && membership.role !== undefined) {
      merged.myRole = membership.role;
    }

    if (merged.role === undefined && membership.role !== undefined) {
      merged.role = membership.role;
    }
  }

  const members =
    source.members ?? source.groupMembers ?? nested?.members ?? nested?.groupMembers;

  if (Array.isArray(members)) {
    merged.members = members;
    merged.groupMembers = members;
  }

  return merged;
}

export function resolveHubViewerIsAdmin(
  hub: Record<string, unknown> | null,
  currentUserId: string | null,
  options?: { isOrganizationAdmin?: boolean },
): boolean {
  if (!currentUserId) {
    return false;
  }

  if (options?.isOrganizationAdmin === true) {
    return true;
  }

  if (!hub) {
    return false;
  }

  const record = mergeHubPanelRecord(hub) ?? hub;

  if (record.isAdmin === true || record.isOwner === true || record.youAreAdmin === true) {
    return true;
  }

  for (const key of ['myRole', 'role', 'currentUserRole', 'viewerRole', 'membershipRole'] as const) {
    const role = String(record[key] ?? '').toUpperCase();

    if (role === 'ADMIN' || role.includes('FOUNDER') || role.includes('OWNER')) {
      return true;
    }
  }

  const membership = asRecord(record.membership);
  const membershipRole = String(membership?.role ?? '').toUpperCase();

  if (membershipRole === 'ADMIN' || membershipRole.includes('FOUNDER') || membershipRole.includes('OWNER')) {
    return true;
  }

  const members = collectHubMembers(record);

  for (const member of members) {
    if (!isHubAdminMember(member)) {
      continue;
    }

    const user = asRecord(member.user);
    const memberId =
      readString(user?.id) ?? readString(member.userId) ?? readString(member.id);

    if (memberId === currentUserId) {
      return true;
    }
  }

  if (members.length === 1) {
    const member = members[0];
    const user = asRecord(member.user) ?? member;
    const memberId = readString(user.id) ?? readString(member.userId) ?? readString(member.id);

    if (memberId === currentUserId) {
      return true;
    }
  }

  const createdBy =
    readString(record.createdById) ??
    readString(record.ownerId) ??
    readString(record.createdBy);

  if (createdBy === currentUserId) {
    return true;
  }

  return false;
}

export function readHubMemberStats(hub: Record<string, unknown> | null): {
  memberCount: number;
  adminCount: number;
} {
  if (!hub) {
    return { memberCount: 0, adminCount: 0 };
  }

  const sources = [hub, asRecord(hub.conversation), asRecord(hub.channel), asRecord(hub.group), asRecord(hub.details)];
  let memberCount = 0;
  let adminCount = 0;

  for (const source of sources) {
    if (!source) {
      continue;
    }

    const stats = statsFromHubRecord(source);
    memberCount = Math.max(memberCount, stats.memberCount);
    adminCount = Math.max(adminCount, stats.adminCount);
  }

  if (memberCount > 0 && adminCount === 0) {
    adminCount = 1;
  }

  return { memberCount, adminCount };
}

export function formatHubMemberSubtitle(memberCount: number, adminCount: number): string {
  const membersLabel = `${memberCount} member${memberCount === 1 ? '' : 's'}`;
  const adminsLabel = `${adminCount} admin${adminCount === 1 ? '' : 's'}`;
  return `${membersLabel} · ${adminsLabel}`;
}

export function normalizeUnreadCount(payload: unknown): number {
  if (typeof payload === 'number') {
    return payload;
  }

  const record = asRecord(payload);

  if (!record) {
    return 0;
  }

  const nested = asRecord(record.data);

  return (
    readNumber(record.count) ??
    readNumber(record.unreadCount) ??
    readNumber(record.unread) ??
    readNumber(record.total) ??
    (nested ? readNumber(nested.count) ?? readNumber(nested.unreadCount) ?? readNumber(nested.unread) : null) ??
    0
  );
}

export function validateSearchQuery(query: string): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = query.trim();

  if (trimmed.length > 120) {
    return { ok: false, error: 'Search must be 120 characters or fewer.' };
  }

  return { ok: true, value: trimmed };
}
