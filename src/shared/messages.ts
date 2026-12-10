import {
  formatCallLogPreview,
  isCallLogMessage as isCallLogContent,
  parseCallLogContent,
} from './calls';
import type { LinkPreviewSummary } from './linkPreview';
import { isMapPreviewUrl, mapPreviewFallbackLabel } from './linkPreview';
import {
  isCalendarEventAnnouncementMessage as isCalendarEventAnnouncementContent,
  parseCalendarEventAnnouncementContent,
} from './calendarChat';
import { normalizeUploadUrl, readUserStatusMessage, resolveAvatarUrl } from './profile';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  return value as Record<string, unknown>;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export type MessageReaction = {
  emoji: string;
  userId: string;
  username: string;
};

function normalizeReactionUserId(userId: string | null | undefined): string {
  return (userId ?? '').trim().toLowerCase();
}

export function messageReactionMatchesUser(
  reaction: MessageReaction,
  currentUserId: string | null | undefined,
): boolean {
  const me = normalizeReactionUserId(currentUserId);

  if (!me) {
    return false;
  }

  return normalizeReactionUserId(reaction.userId) === me;
}

export function userHasMessageReaction(
  reactions: MessageReaction[],
  currentUserId: string | null | undefined,
  emoji: string,
): boolean {
  return reactions.some(
    (reaction) => reaction.emoji === emoji && messageReactionMatchesUser(reaction, currentUserId),
  );
}

export type MessageMediaKind = 'gif' | 'sticker' | 'image' | 'file' | 'video';

export type MessageMedia = {
  kind: MessageMediaKind;
  url: string;
  previewUrl: string | null;
  name: string | null;
};

const VIDEO_FILE_PATTERN = /\.(mp4|webm|mov|mkv|avi|m4v)(\?|#|$)/i;
const DOCUMENT_FILE_PATTERN =
  /\.(zip|txt|pdf|doc|docx|xls|xlsx|ppt|pptx|csv|json|xml|md|rar|7z|tar|gz|mp3|wav)(\?|#|$)/i;

function looksLikeDocumentAttachment(item: Pick<MessageMedia, 'kind' | 'url' | 'name'>): boolean {
  if (item.kind === 'file') {
    return true;
  }

  const name = item.name ?? '';
  const url = item.url ?? '';

  if (DOCUMENT_FILE_PATTERN.test(name) || DOCUMENT_FILE_PATTERN.test(url)) {
    return true;
  }

  return false;
}

export function isVideoMediaItem(
  item: Pick<MessageMedia, 'kind' | 'url' | 'name'>,
  mimeType?: string | null,
): boolean {
  if (item.kind === 'video') {
    return true;
  }

  const normalizedMime = mimeType?.toLowerCase() ?? '';
  if (normalizedMime.startsWith('video/')) {
    return true;
  }

  if (item.name && VIDEO_FILE_PATTERN.test(item.name)) {
    return true;
  }

  if (item.url && VIDEO_FILE_PATTERN.test(item.url)) {
    return true;
  }

  return false;
}

export function isDownloadableFileMedia(
  item: Pick<MessageMedia, 'kind' | 'url' | 'name'>,
): boolean {
  return looksLikeDocumentAttachment(item) && !isVideoMediaItem(item);
}

export function withResolvedAttachmentKind(
  item: MessageMedia,
  mimeType?: string | null,
): MessageMedia {
  if (isVideoMediaItem(item, mimeType) && item.kind !== 'video') {
    return { ...item, kind: 'video' };
  }

  if (isDownloadableFileMedia(item) && item.kind !== 'file') {
    return { ...item, kind: 'file' };
  }

  return item;
}

export type PollOptionItem = {
  id: string;
  text: string;
  voteCount: number;
  votedByMe: boolean;
};

export type MessagePoll = {
  question: string;
  options: PollOptionItem[];
  allowMultiple: boolean;
  totalVotes: number;
};

export function pollOptionIdLooksUnresolved(id: string): boolean {
  return /^option-\d+$/i.test(id.trim());
}

export function applyOptimisticPollVote(
  poll: MessagePoll,
  optionId: string,
): MessagePoll {
  const previousMyVotes = poll.options.filter((option) => option.votedByMe);

  const options = poll.options.map((option) => {
    if (option.id === optionId) {
      const wasVoted = option.votedByMe;
      return {
        ...option,
        votedByMe: true,
        voteCount: wasVoted ? option.voteCount : option.voteCount + 1,
      };
    }

    if (!poll.allowMultiple && option.votedByMe) {
      return {
        ...option,
        votedByMe: false,
        voteCount: Math.max(0, option.voteCount - 1),
      };
    }

    return option;
  });

  const totalVotes = options.reduce((sum, option) => sum + option.voteCount, 0);

  return {
    ...poll,
    options,
    totalVotes,
  };
}

export type MessageReadReceipt = {
  userId: string;
  name: string;
  readAt: string | null;
};

export type MessageItem = {
  id: string;
  content: string;
  senderId: string | null;
  senderName: string;
  senderInitials: string;
  senderAvatarUrl: string | null;
  createdAt: string;
  editedAt: string | null;
  pinnedAt: string | null;
  isOwn: boolean;
  status: 'sending' | 'delivered' | 'seen' | 'failed' | null;
  readBy: MessageReadReceipt[];
  reactions: MessageReaction[];
  replyToMessageId?: string;
  replyToMessage?: MessageItem;
  messageType: string | null;
  media: MessageMedia[];
  poll: MessagePoll | null;
  threadRootId?: string;
  threadReplyCount?: number;
  deletedForEveryone?: boolean;
  linkPreviews?: LinkPreviewSummary[];
  /** When set (2+ URLs), render mobile-style image collage in the thread. */
  galleryImageUrls?: string[];
  /** Client-issued id grouping images sent together in one album (persisted locally). */
  photoAlbumId?: string;
};

export type { LinkPreviewSummary };

function normalizeLinkPreviewEntry(value: unknown): LinkPreviewSummary | null {
  const record = asRecord(value);
  if (!record) {
    return null;
  }

  const url = readString(record.url);
  if (!url) {
    return null;
  }

  let title = readString(record.title);
  let description = readString(record.description);
  const imageUrl = readString(record.imageUrl) ?? readString(record.image);
  const siteName = readString(record.siteName) ?? readString(record.site);

  if (isMapPreviewUrl(url) && !title) {
    const fallback = mapPreviewFallbackLabel(url);
    title = fallback.title;
    description = description ?? fallback.description;
  }

  return {
    url,
    title: title ?? null,
    description: description ?? null,
    imageUrl: imageUrl ?? null,
    siteName: siteName ?? null,
  };
}

export function normalizeLinkPreviews(payload: unknown): LinkPreviewSummary[] {
  if (!payload) {
    return [];
  }

  const list = Array.isArray(payload)
    ? payload
  : extractArray(asRecord(payload), ['linkPreviews', 'previews', 'items', 'data']);

  return list
    .map(normalizeLinkPreviewEntry)
    .filter((item): item is LinkPreviewSummary => item !== null);
}

const threadReplyMessageIds = new Set<string>();
const threadRootByMessageId = new Map<string, string>();

type PendingThreadSend = {
  content: string;
  threadRootId: string;
  sentAt: number;
};

const pendingThreadSends: PendingThreadSend[] = [];

export function clearThreadReplyRegistry(): void {
  threadReplyMessageIds.clear();
  threadRootByMessageId.clear();
  pendingThreadSends.length = 0;
}

export function registerThreadReplyMessage(messageId: string, threadRootId: string): void {
  threadReplyMessageIds.add(messageId);
  threadRootByMessageId.set(messageId, threadRootId);
}

export function registerThreadReplyMessages(messages: MessageItem[], threadRootId: string): void {
  for (const message of messages) {
    registerThreadReplyMessage(message.id, message.threadRootId ?? threadRootId);
  }
}

export function trackPendingThreadSend(content: string, threadRootId: string): void {
  const trimmed = content.trim();
  if (!trimmed) {
    return;
  }

  pendingThreadSends.push({ content: trimmed, threadRootId, sentAt: Date.now() });

  const cutoff = Date.now() - 60_000;
  while (pendingThreadSends.length > 0 && pendingThreadSends[0].sentAt < cutoff) {
    pendingThreadSends.shift();
  }
}

export function resolveThreadRootId(
  message: Pick<MessageItem, 'id' | 'threadRootId' | 'content' | 'isOwn' | 'senderId'>,
  userId: string | null,
): string | null {
  if (message.threadRootId) {
    registerThreadReplyMessage(message.id, message.threadRootId);
    return message.threadRootId;
  }

  const knownRoot = threadRootByMessageId.get(message.id);
  if (knownRoot) {
    return knownRoot;
  }

  const isOwn = message.isOwn || (userId ? message.senderId === userId : false);
  if (!isOwn) {
    return null;
  }

  const trimmed = message.content.trim();
  if (!trimmed) {
    return null;
  }

  const pendingIndex = pendingThreadSends.findIndex(
    (pending) => pending.content === trimmed && Date.now() - pending.sentAt < 60_000,
  );

  if (pendingIndex < 0) {
    return null;
  }

  const pending = pendingThreadSends.splice(pendingIndex, 1)[0];
  registerThreadReplyMessage(message.id, pending.threadRootId);
  return pending.threadRootId;
}

export function isThreadReply(message: Pick<MessageItem, 'id' | 'threadRootId'>): boolean {
  return Boolean(message.threadRootId) || threadReplyMessageIds.has(message.id);
}

export function filterMainChatMessages(messages: MessageItem[]): MessageItem[] {
  return messages.filter((message) => !isThreadReply(message));
}

export const DELETED_MESSAGE_TEXT = 'This message was deleted.';

export function isDeletedMessage(
  message: Pick<MessageItem, 'content' | 'deletedForEveryone'>,
): boolean {
  return message.deletedForEveryone || message.content.trim() === DELETED_MESSAGE_TEXT;
}

/** True when a raw API / realtime payload row represents delete-for-everyone. */
export function recordIndicatesDeletedForEveryone(record: Record<string, unknown>): boolean {
  return readDeletedForEveryone(record);
}

export function isAlreadyDeletedForEveryoneError(error: string): boolean {
  return /already deleted/i.test(error);
}

export function markMessageDeletedForEveryone(message: MessageItem): MessageItem {
  return {
    ...message,
    content: DELETED_MESSAGE_TEXT,
    media: [],
    messageType: 'TEXT',
    deletedForEveryone: true,
    poll: null,
  };
}

export function applyMessageDeletionToList(
  messages: MessageItem[],
  messageId: string,
  scope: 'me' | 'everyone',
): MessageItem[] {
  if (scope === 'everyone') {
    return messages.map((message) =>
      message.id === messageId ? markMessageDeletedForEveryone(message) : message,
    );
  }

  return messages.filter((message) => message.id !== messageId);
}

function readDeletedForEveryone(record: Record<string, unknown>): boolean {
  if (
    readString(record.deletedForEveryoneAt) ??
    readString(record.deleted_for_everyone_at)
  ) {
    return true;
  }

  if (
    record.deletedForEveryone === true ||
    record.isDeletedForEveryone === true ||
    record.deleted_for_everyone === true
  ) {
    return true;
  }

  const content =
    readString(record.content) ??
    readString(record.text) ??
    readString(record.body) ??
    readString(record.message) ??
    '';

  return content.trim() === DELETED_MESSAGE_TEXT;
}

export type ConversationBootstrap = {
  conversation: Record<string, unknown> | null;
  messages: MessageItem[];
  pinnedMessageIds: string[];
  isFavorite: boolean;
  hasMoreMessages?: boolean;
};

export type MessageHistoryPage = {
  messages: MessageItem[];
  hasMore: boolean;
  nextCursor?: string | null;
};

function resolveMessageHistoryRecord(payload: unknown): Record<string, unknown> | null {
  const record = asRecord(payload);

  if (!record) {
    return null;
  }

  const nested = asRecord(record.data);

  if (!nested) {
    return record;
  }

  const nestedHasMessages =
    extractArray(nested, ['messages', 'items']).length > 0 ||
    Boolean(asRecord(nested.messages)) ||
    Array.isArray(nested.messages);

  if (!nestedHasMessages) {
    return record;
  }

  const pagination =
    asRecord(record.pagination) ?? asRecord(record.meta) ?? asRecord(record.pageInfo);
  const nestedPagination =
    asRecord(nested.pagination) ?? asRecord(nested.meta) ?? asRecord(nested.pageInfo);

  return {
    ...nested,
    ...(pagination ?? {}),
    ...(nestedPagination ?? {}),
  };
}

function extractMessageHistoryItems(payload: unknown): unknown[] {
  const direct = extractArray(payload, ['messages', 'items']);

  if (direct.length > 0) {
    return direct;
  }

  if (Array.isArray(payload)) {
    return payload;
  }

  const record = resolveMessageHistoryRecord(payload);

  if (!record) {
    return [];
  }

  const fromMessages = extractArray(record.messages, ['items', 'data']);

  if (fromMessages.length > 0) {
    return fromMessages;
  }

  return extractArray(record, ['messages', 'items', 'results']);
}

export function compareMessagesChronologically(left: MessageItem, right: MessageItem): number {
  const leftTime = Date.parse(left.createdAt);
  const rightTime = Date.parse(right.createdAt);

  if (!Number.isNaN(leftTime) && !Number.isNaN(rightTime) && leftTime !== rightTime) {
    return leftTime - rightTime;
  }

  return left.id.localeCompare(right.id);
}

export function mergeMessageListsChronologically(
  ...lists: MessageItem[][]
): MessageItem[] {
  const byId = new Map<string, MessageItem>();

  for (const list of lists) {
    for (const message of list) {
      const existing = byId.get(message.id);
      byId.set(message.id, existing ? mergeMessageUpdates(existing, message) : message);
    }
  }

  return [...byId.values()].sort(compareMessagesChronologically);
}

export type RecentMessageEdit = {
  content: string;
  editedAt: string;
  savedAt: number;
};

const RECENT_MESSAGE_EDIT_TTL_MS = 5 * 60_000;

export function applyRecentMessageEdits(
  messages: MessageItem[],
  edits: Map<string, RecentMessageEdit>,
  maxAgeMs = RECENT_MESSAGE_EDIT_TTL_MS,
): MessageItem[] {
  if (edits.size === 0) {
    return messages;
  }

  const now = Date.now();

  return messages.map((message) => {
    const edit = edits.get(message.id);

    if (!edit || now - edit.savedAt > maxAgeMs) {
      return message;
    }

    const serverEditedMs = editedAtMillis(message.editedAt);
    const localEditedMs = editedAtMillis(edit.editedAt);

    if (localEditedMs >= serverEditedMs && message.content !== edit.content) {
      return { ...message, content: edit.content, editedAt: edit.editedAt };
    }

    if (localEditedMs >= serverEditedMs && edit.editedAt && !message.editedAt) {
      return { ...message, content: edit.content, editedAt: edit.editedAt };
    }

    return message;
  });
}

export type ConversationDraftSummary = {
  id: string;
  conversationId: string;
  content: string;
  replyToId: string | null;
  updatedAt: string;
};

/** @deprecated Use ConversationDraftSummary; kept for gradual migration. */
export type MessageDraft = ConversationDraftSummary;

export type NotificationItem = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  type: string;
  isRead: boolean;
  conversationId: string | null;
  channelId: string | null;
  eventId: string | null;
  messageId: string | null;
  scheduledMessageId: string | null;
  inviteId: string | null;
  link: string | null;
  /** User who triggered the notification (e.g. friend-request sender). */
  actorUserId: string | null;
};

export type NotificationAction =
  | { kind: 'calendar'; eventId: string | null }
  | { kind: 'chat'; conversationId: string; messageId: string | null }
  | { kind: 'hubs'; channelId: string | null; inviteId: string | null }
  | { kind: 'none' };

export type PendingFriendItem = {
  /** Pending request row id — use for PATCH /friends/:requestId/respond. */
  id: string;
  requestId: string;
  /** Sender user id (display / open DM fallback). */
  userId: string;
  title: string;
  body: string;
  createdAt: string;
};

export type TeammateItem = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  initials: string;
  statusMessage: string;
};

function initialsFromName(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  return name.slice(0, 2).toUpperCase();
}

function extractArray(payload: unknown, keys: string[]): unknown[] {
  if (Array.isArray(payload)) {
    return payload;
  }

  const record = asRecord(payload);

  if (!record) {
    return [];
  }

  for (const key of keys) {
    const value = record[key];

    if (Array.isArray(value)) {
      return value;
    }
  }

  return [];
}

function readReactionUserId(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }

  const record = asRecord(value);

  if (!record) {
    return '';
  }

  return (
    readString(record.id) ??
    readString(record._id) ??
    readString(record.userId) ??
    readString(record.user_id) ??
    ''
  );
}

function readReactionUsername(value: unknown): string {
  if (typeof value === 'string') {
    return '';
  }

  const record = asRecord(value);

  if (!record) {
    return '';
  }

  return (
    readString(record.username) ??
    readString(record.name) ??
    readString(record.displayName) ??
    ''
  );
}

function appendReactionUsers(
  reactions: MessageReaction[],
  emoji: string,
  users: unknown[],
): void {
  for (const user of users) {
    const userId = readReactionUserId(user);

    if (!userId) {
      continue;
    }

    reactions.push({
      emoji,
      userId,
      username: readReactionUsername(user),
    });
  }
}

function normalizeGroupedReactionRecord(
  record: Record<string, unknown>,
  fallbackEmoji?: string,
): MessageReaction[] {
  const reactions: MessageReaction[] = [];
  const emoji =
    readString(record.emoji) ??
    readString(record.reaction) ??
    fallbackEmoji ??
    '👍';
  const user = asRecord(record.user) ?? asRecord(record.sender);
  const userId =
    readString(record.userId) ??
    readString(record.user_id) ??
    readReactionUserId(user);

  if (userId) {
    reactions.push({
      emoji,
      userId,
      username:
        readString(record.username) ??
        readReactionUsername(user),
    });
    return reactions;
  }

  const nestedUsers = [
    ...(Array.isArray(record.users) ? record.users : []),
    ...(Array.isArray(record.userIds) ? record.userIds : []),
    ...(Array.isArray(record.user_ids) ? record.user_ids : []),
    ...(Array.isArray(record.reactors) ? record.reactors : []),
    ...(Array.isArray(record.reactorIds) ? record.reactorIds : []),
    ...(Array.isArray(record.reactor_ids) ? record.reactor_ids : []),
  ];

  appendReactionUsers(reactions, emoji, nestedUsers);
  return reactions;
}

export function mergeMessageReactions(
  previous: MessageReaction[],
  incoming: MessageReaction[],
): MessageReaction[] {
  const merged = new Map<string, MessageReaction>();

  for (const reaction of previous) {
    merged.set(`${reaction.userId}::${reaction.emoji}`, reaction);
  }

  for (const reaction of incoming) {
    const key = `${reaction.userId}::${reaction.emoji}`;
    const existing = merged.get(key);
    merged.set(key, {
      emoji: reaction.emoji,
      userId: reaction.userId,
      username: reaction.username || existing?.username || '',
    });
  }

  return Array.from(merged.values());
}

function normalizeReactions(value: unknown): MessageReaction[] {
  if (Array.isArray(value)) {
    const reactions: MessageReaction[] = [];

    for (const entry of value) {
      const record = asRecord(entry);

      if (!record) {
        continue;
      }

      reactions.push(...normalizeGroupedReactionRecord(record));
    }

    return reactions.filter((reaction) => reaction.userId);
  }

  const record = asRecord(value);

  if (!record) {
    return [];
  }

  const reactions: MessageReaction[] = [];

  for (const [key, entry] of Object.entries(record)) {
    if (Array.isArray(entry)) {
      appendReactionUsers(reactions, key, entry);
      continue;
    }

    const entryRecord = asRecord(entry);

    if (entryRecord) {
      reactions.push(...normalizeGroupedReactionRecord(entryRecord, key));
    }
  }

  return reactions;
}

export function applyReactionPatch(
  message: MessageItem,
  patch: {
    incoming?: MessageItem;
    replaceReactions?: boolean;
    reactions?: MessageReaction[];
    addedReaction?: MessageReaction | null;
    removedReaction?: { emoji: string; userId: string } | null;
  },
): MessageItem {
  if (patch.incoming) {
    return mergeMessageUpdates(message, patch.incoming, {
      replaceReactions: patch.replaceReactions === true,
    });
  }

  if (patch.reactions) {
    return {
      ...message,
      reactions: mergeMessageReactions(message.reactions, patch.reactions),
    };
  }

  if (patch.addedReaction) {
    const withoutDuplicate = message.reactions.filter(
      (reaction) =>
        !(
          messageReactionMatchesUser(reaction, patch.addedReaction!.userId) &&
          reaction.emoji === patch.addedReaction!.emoji
        ),
    );

    return { ...message, reactions: [...withoutDuplicate, patch.addedReaction] };
  }

  if (patch.removedReaction) {
    return {
      ...message,
      reactions: message.reactions.filter(
        (reaction) =>
          !(
            messageReactionMatchesUser(reaction, patch.removedReaction!.userId) &&
            reaction.emoji === patch.removedReaction!.emoji
          ),
      ),
    };
  }

  return message;
}

export function mergeServerMessagesWithLocal(
  serverMessages: MessageItem[],
  localMessages: MessageItem[],
): MessageItem[] {
  if (localMessages.length === 0) {
    return serverMessages;
  }

  const serverIds = new Set(serverMessages.map((message) => message.id));
  const localById = new Map(localMessages.map((message) => [message.id, message]));

  const mergedServer = serverMessages.map((serverMessage) => {
    const localMessage = localById.get(serverMessage.id);

    if (!localMessage) {
      return serverMessage;
    }

    const localEditedMs = editedAtMillis(localMessage.editedAt);
    const serverEditedMs = editedAtMillis(serverMessage.editedAt);

    if (
      typeof localMessage.editedAt === 'string' &&
      (!serverMessage.editedAt || localEditedMs > serverEditedMs)
    ) {
      return mergeMessageUpdates(serverMessage, localMessage);
    }

    if (typeof serverMessage.editedAt === 'string' && serverEditedMs >= localEditedMs) {
      return mergeMessageUpdates(localMessage, serverMessage);
    }

    return mergeMessageUpdates(serverMessage, localMessage);
  });

  const olderOnly = localMessages.filter((message) => !serverIds.has(message.id));

  if (olderOnly.length === 0) {
    return [...mergedServer].sort(compareMessagesChronologically);
  }

  return mergeMessageListsChronologically(olderOnly, mergedServer);
}

function editedAtMillis(value: string | null | undefined): number {
  if (!value) {
    return 0;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function resolveMergedEditedContent(
  previous: MessageItem,
  incoming: MessageItem,
): Pick<MessageItem, 'content' | 'editedAt'> {
  const previousEditedMs = editedAtMillis(previous.editedAt);
  const incomingEditedMs = editedAtMillis(incoming.editedAt);

  if (
    incoming.content.trim() &&
    incoming.content !== previous.content &&
    incomingEditedMs >= previousEditedMs
  ) {
    return {
      content: incoming.content,
      editedAt: incoming.editedAt ?? previous.editedAt ?? new Date().toISOString(),
    };
  }

  if (incomingEditedMs > previousEditedMs) {
    return {
      content: incoming.content,
      editedAt: incoming.editedAt,
    };
  }

  if (previousEditedMs > incomingEditedMs) {
    return {
      content: previous.content,
      editedAt: previous.editedAt,
    };
  }

  if (previous.editedAt && !incoming.editedAt) {
    return {
      content: previous.content,
      editedAt: previous.editedAt,
    };
  }

  if (incoming.editedAt && !previous.editedAt) {
    return {
      content: incoming.content,
      editedAt: incoming.editedAt,
    };
  }

  if (previous.content !== incoming.content) {
    const incomingLooksEdited = Boolean(incoming.editedAt);
    const previousLooksEdited = Boolean(previous.editedAt);

    if (incomingLooksEdited && !previousLooksEdited) {
      return {
        content: incoming.content,
        editedAt: incoming.editedAt,
      };
    }

    if (previousLooksEdited && !incomingLooksEdited) {
      return {
        content: previous.content,
        editedAt: previous.editedAt,
      };
    }

    return {
      content: incoming.content,
      editedAt: incoming.editedAt ?? previous.editedAt ?? null,
    };
  }

  return {
    content: previous.content,
    editedAt: incoming.editedAt ?? previous.editedAt ?? null,
  };
}

const MESSAGE_DELIVERY_STATUS_RANK: Record<
  NonNullable<MessageItem['status']>,
  number
> = {
  failed: 0,
  sending: 1,
  delivered: 2,
  seen: 3,
};

export function mergeMessageDeliveryStatus(
  a: MessageItem['status'],
  b: MessageItem['status'],
): MessageItem['status'] {
  if (!a) {
    return b ?? null;
  }

  if (!b) {
    return a;
  }

  return MESSAGE_DELIVERY_STATUS_RANK[a] >= MESSAGE_DELIVERY_STATUS_RANK[b] ? a : b;
}

export function mergeMessageUpdates(
  previous: MessageItem,
  incoming: MessageItem,
  options?: { replaceReactions?: boolean },
): MessageItem {
  if (isDeletedMessage(previous) && !isDeletedMessage(incoming)) {
    return previous;
  }

  if (isDeletedMessage(incoming)) {
    return markMessageDeletedForEveryone({
      ...previous,
      ...incoming,
      senderName: incoming.senderName !== 'Unknown' ? incoming.senderName : previous.senderName,
      senderId: incoming.senderId ?? previous.senderId,
      status: incoming.status ?? previous.status,
    });
  }

  const mergedReactions = options?.replaceReactions
    ? incoming.reactions
    : incoming.reactions.length > 0
      ? mergeMessageReactions(previous.reactions, incoming.reactions)
      : previous.reactions;

  const editedFields = resolveMergedEditedContent(previous, incoming);

  return {
    ...previous,
    ...incoming,
    ...editedFields,
    senderName: incoming.senderName !== 'Unknown' ? incoming.senderName : previous.senderName,
    senderId: incoming.senderId ?? previous.senderId,
    reactions: mergedReactions,
    media:
      incoming.media.length > 0
        ? incoming.media
        : isDeletedMessage(incoming)
          ? []
          : previous.media,
    deletedForEveryone: isDeletedMessage(incoming)
      ? true
      : previous.deletedForEveryone ?? incoming.deletedForEveryone,
    status: mergeMessageDeliveryStatus(previous.status, incoming.status),
    readBy: incoming.readBy.length > 0 ? incoming.readBy : previous.readBy,
    poll: mergeMessagePollUpdates(previous.poll, incoming.poll),
  };
}

export function parseMessageReactions(value: unknown): MessageReaction[] {
  return normalizeReactions(value);
}

function reactionDisplayName(reaction: MessageReaction, currentUserId: string | null): string {
  if (messageReactionMatchesUser(reaction, currentUserId)) {
    return 'You';
  }

  return reaction.username.trim() || 'Someone';
}

export function listReactionAuthors(
  reactions: MessageReaction[],
  emoji: string,
  currentUserId: string | null,
): string[] {
  const names: string[] = [];

  for (const reaction of reactions) {
    if (reaction.emoji !== emoji) {
      continue;
    }

    const name = reactionDisplayName(reaction, currentUserId);

    if (!names.includes(name)) {
      names.push(name);
    }
  }

  return names;
}

export function formatReactionAuthors(
  reactions: MessageReaction[],
  emoji: string,
  currentUserId: string | null,
): string {
  const names = listReactionAuthors(reactions, emoji, currentUserId);

  if (names.length === 0) {
    return '';
  }

  if (names.length === 1) {
    return names[0];
  }

  if (names.length === 2) {
    return `${names[0]} and ${names[1]}`;
  }

  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

export function groupMessageReactions(
  reactions: MessageReaction[],
  currentUserId: string | null,
): { emoji: string; count: number; reactedByMe: boolean }[] {
  const groups = new Map<string, { count: number; reactedByMe: boolean }>();
  const seenByEmoji = new Map<string, Set<string>>();

  for (const reaction of reactions) {
    const reactors = seenByEmoji.get(reaction.emoji) ?? new Set<string>();
    const reactorKey = normalizeReactionUserId(reaction.userId);
    if (reactors.has(reactorKey)) {
      continue;
    }
    reactors.add(reactorKey);
    seenByEmoji.set(reaction.emoji, reactors);

    const existing = groups.get(reaction.emoji) ?? { count: 0, reactedByMe: false };
    groups.set(reaction.emoji, {
      count: existing.count + 1,
      reactedByMe: existing.reactedByMe || messageReactionMatchesUser(reaction, currentUserId),
    });
  }

  return Array.from(groups.entries()).map(([emoji, data]) => ({
    emoji,
    ...data,
  }));
}

function normalizeMediaKind(value: unknown, fallback: MessageMediaKind = 'image'): MessageMediaKind {
  const normalized = String(value ?? '').toLowerCase();

  if (normalized.includes('voice')) {
    return 'file';
  }

  if (normalized.includes('sticker')) {
    return 'sticker';
  }

  if (normalized.includes('gif')) {
    return 'gif';
  }

  if (
    normalized.includes('video') ||
    normalized.includes('mp4') ||
    normalized.includes('mov') ||
    normalized.includes('avi') ||
    normalized.includes('webm')
  ) {
    return 'video';
  }

  if (
    normalized.includes('file') ||
    normalized.includes('document') ||
    normalized.includes('attachment') ||
    normalized.includes('pdf') ||
    normalized.includes('zip') ||
    normalized.includes('audio') ||
    normalized.includes('text') ||
    normalized.includes('application/')
  ) {
    return 'file';
  }

  if (normalized.includes('image') || normalized.includes('photo')) {
    return 'image';
  }

  return fallback;
}

function normalizeMediaUrl(url: string): string {
  return normalizeUploadUrl(url.trim());
}

function isLikelyMediaUrl(url: string): boolean {
  const normalized = normalizeMediaUrl(url);

  if (!/^https?:\/\//i.test(normalized)) {
    return false;
  }

  if (/\.(gif|webp|png|jpe?g|bmp|svg|avif)(\?|$)/i.test(normalized)) {
    return true;
  }

  return /giphy\.com|tenor\.com|media\.tenor|media\d?\.giphy|klipy\.com|imgur\.com|flexhubs\.in\/api\/|flexhubs\.in\/uploads|cloudinary|amazonaws\.com|supabase\.co/i.test(
    normalized,
  );
}

function isLikelyAttachmentUrl(url: string): boolean {
  const normalized = normalizeMediaUrl(url);

  if (!/^https?:\/\//i.test(normalized)) {
    return false;
  }

  if (isLikelyMediaUrl(normalized)) {
    return true;
  }

  return /\.(zip|txt|pdf|doc|docx|xls|xlsx|ppt|pptx|csv|json|xml|md|rar|7z|tar|gz|mp3|wav|mp4|mov|avi|webm|mkv)(\?|$)/i.test(
    normalized,
  );
}

function readMediaFromObject(
  record: Record<string, unknown>,
  fallbackKind: MessageMediaKind = 'image',
): MessageMedia | null {
  const rawUrl =
    readString(record.url) ??
    readString(record.fileUrl) ??
    readString(record.src) ??
    readString(record.href) ??
    readString(record.mediaUrl) ??
    readString(record.imageUrl) ??
    readString(record.originalUrl) ??
    readString(record.fullUrl);

  if (!rawUrl) {
    return null;
  }

  const url = normalizeMediaUrl(rawUrl);

  let kind = normalizeMediaKind(
    record.type ?? record.kind ?? record.mediaType ?? record.mimeType ?? record.contentType,
    fallbackKind,
  );

  const attachmentName =
    readString(record.name) ?? readString(record.fileName) ?? readString(record.title);

  if (kind === 'image' || kind === 'file') {
    const mimeHint = String(record.mimeType ?? record.contentType ?? '').toLowerCase();
    if (mimeHint.startsWith('video/')) {
      kind = 'video';
    } else if (attachmentName && VIDEO_FILE_PATTERN.test(attachmentName)) {
      kind = 'video';
    } else if (VIDEO_FILE_PATTERN.test(url)) {
      kind = 'video';
    } else if (
      kind === 'image' &&
      (DOCUMENT_FILE_PATTERN.test(url) ||
        (attachmentName ? DOCUMENT_FILE_PATTERN.test(attachmentName) : false))
    ) {
      kind = 'file';
    } else if (kind === 'file' && /\.(gif|webp|png|jpe?g|bmp|svg|avif)(\?|$)/i.test(url)) {
      kind = 'image';
    }
  }

  if (!isLikelyAttachmentUrl(url) && kind !== 'file' && kind !== 'video') {
    return null;
  }

  if (kind !== 'file' && kind !== 'video' && !isLikelyMediaUrl(url)) {
    return null;
  }

  const rawPreview =
    readString(record.previewUrl) ??
    readString(record.thumbnailUrl) ??
    readString(record.thumbUrl) ??
    readString(record.preview) ??
    null;

  return {
    kind,
    url,
    previewUrl: rawPreview ? normalizeMediaUrl(rawPreview) : null,
    name: readString(record.name) ?? readString(record.fileName) ?? readString(record.title),
  };
}

export function extractMessageMedia(record: Record<string, unknown>, content: string): MessageMedia[] {
  if (readString(record.deletedForEveryoneAt)) {
    return [];
  }

  const media: MessageMedia[] = [];
  const seen = new Set<string>();

  const pushMedia = (item: MessageMedia | null) => {
    if (!item || seen.has(item.url)) {
      return;
    }

    seen.add(item.url);
    media.push(item);
  };

  for (const key of ['attachments', 'files', 'media', 'embeds', 'assets']) {
    const value = record[key];

    if (Array.isArray(value)) {
      for (const entry of value) {
        const entryRecord = asRecord(entry);
        if (entryRecord) {
          pushMedia(readMediaFromObject(entryRecord));
        }
      }
    } else {
      const nested = asRecord(value);
      if (nested) {
        pushMedia(readMediaFromObject(nested));
      }
    }
  }

  for (const key of ['gif', 'sticker', 'image', 'media', 'attachment']) {
    const nested = asRecord(record[key]);
    if (nested) {
      pushMedia(readMediaFromObject(nested, key === 'sticker' ? 'sticker' : key === 'gif' ? 'gif' : 'image'));
    }
  }

  const metadata = asRecord(record.metadata) ?? asRecord(record.meta) ?? asRecord(record.payload);
  if (metadata) {
    pushMedia(
      readMediaFromObject(
        metadata,
        normalizeMediaKind(metadata.type ?? metadata.kind ?? record.type, 'gif'),
      ),
    );

    const metadataUrl =
      readString(metadata.url) ??
      readString(metadata.gifUrl) ??
      readString(metadata.stickerUrl) ??
      readString(metadata.mediaUrl) ??
      readString(metadata.imageUrl);

    if (metadataUrl) {
      const url = normalizeMediaUrl(metadataUrl);
      if (isLikelyMediaUrl(url)) {
        const rawPreview =
          readString(metadata.previewUrl) ?? readString(metadata.thumbnailUrl);
        pushMedia({
          kind: normalizeMediaKind(metadata.type ?? metadata.kind ?? record.type, 'gif'),
          url,
          previewUrl: rawPreview ? normalizeMediaUrl(rawPreview) : null,
          name: readString(metadata.name),
        });
      }
    }
  }

  const topLevelUrl =
    readString(record.mediaUrl) ??
    readString(record.gifUrl) ??
    readString(record.stickerUrl) ??
    readString(record.imageUrl) ??
    readString(record.attachmentUrl) ??
    readString(record.fileUrl);

  if (topLevelUrl) {
    const url = normalizeMediaUrl(topLevelUrl);
    if (isLikelyMediaUrl(url)) {
      const rawPreview =
        readString(record.previewUrl) ?? readString(record.thumbnailUrl);
      pushMedia({
        kind: normalizeMediaKind(record.type ?? record.messageType ?? record.kind, 'gif'),
        url,
        previewUrl: rawPreview ? normalizeMediaUrl(rawPreview) : null,
        name: readString(record.name) ?? readString(record.fileName),
      });
    }
  }

  const trimmedContent = content.trim();
  const jsonContent = trimmedContent.startsWith('{')
    ? (() => {
        try {
          return asRecord(JSON.parse(trimmedContent));
        } catch {
          return null;
        }
      })()
    : null;

  if (jsonContent) {
    const nestedLists = [
      jsonContent.attachments,
      jsonContent.images,
      jsonContent.files,
      jsonContent.media,
    ];

    let nestedPushed = false;

    for (const list of nestedLists) {
      if (!Array.isArray(list)) {
        continue;
      }

      for (const entry of list) {
        const entryRecord = asRecord(entry);
        if (!entryRecord) {
          continue;
        }

        pushMedia(
          readMediaFromObject(
            entryRecord,
            normalizeMediaKind(entryRecord.type ?? entryRecord.kind ?? jsonContent.type, 'image'),
          ),
        );
        nestedPushed = true;
      }
    }

    if (!nestedPushed) {
      pushMedia(readMediaFromObject(jsonContent, normalizeMediaKind(jsonContent.type, 'gif')));
    }
  }

  if (trimmedContent && isLikelyMediaUrl(trimmedContent)) {
    pushMedia({
      kind: normalizeMediaKind(record.type ?? record.messageType ?? record.kind, 'gif'),
      url: trimmedContent,
      previewUrl: null,
      name: null,
    });
  }

  const markdownImage = trimmedContent.match(/^!\[[^\]]*]\((https?:\/\/[^)]+)\)$/i);
  if (markdownImage?.[1]) {
    pushMedia({
      kind: normalizeMediaKind(record.type ?? record.messageType, 'gif'),
      url: markdownImage[1],
      previewUrl: null,
      name: null,
    });
  }

  const fileUrl = readString(record.fileUrl);
  if (fileUrl) {
    const url = normalizeMediaUrl(fileUrl);
    const mimeType = readString(record.mimeType)?.toLowerCase() ?? '';
    const messageType = String(record.type ?? record.messageType ?? '').toUpperCase();
    const fileName = readString(record.fileName) ?? readString(record.name);
    const isAttachmentMessage =
      messageType === 'FILE' ||
      messageType === 'VIDEO' ||
      normalizeMediaKind(messageType, 'file') === 'file' ||
      normalizeMediaKind(messageType, 'video') === 'video';

    if (isAttachmentMessage || isLikelyAttachmentUrl(url)) {
      let finalKind: MessageMediaKind = 'file';

      if (isAttachmentMessage) {
        if (
          mimeType.startsWith('video/') ||
          messageType === 'VIDEO' ||
          (fileName && VIDEO_FILE_PATTERN.test(fileName))
        ) {
          finalKind = 'video';
        } else if (mimeType.startsWith('image/')) {
          finalKind = 'image';
        } else if (VIDEO_FILE_PATTERN.test(url)) {
          finalKind = 'video';
        } else if (/\.(gif|webp|png|jpe?g|bmp|svg|avif)(\?|$)/i.test(url)) {
          finalKind = 'image';
        }

        if (finalKind === 'file') {
          pushMedia({
            kind: 'file',
            url,
            previewUrl: null,
            name: fileName,
          });
        } else {
          pushMedia({
            kind: finalKind,
            url,
            previewUrl: null,
            name: fileName,
          });
        }
      } else if (isLikelyMediaUrl(url)) {
        const isStickerMarker = trimmedContent === 'sticker';
        const isSticker =
          isStickerMarker ||
          (messageType === 'GIF' && (mimeType === 'image/png' || mimeType === 'image/webp'));
        const rawPreview =
          readString(record.previewUrl) ?? readString(record.thumbnailUrl);

        pushMedia({
          kind: isSticker ? 'sticker' : messageType === 'GIF' || mimeType.includes('gif') ? 'gif' : 'image',
          url,
          previewUrl: rawPreview ? normalizeMediaUrl(rawPreview) : null,
          name: fileName,
        });
      }
    }
  }

  return media;
}

function readReplyToRecord(record: Record<string, unknown>): Record<string, unknown> | null {
  return (
    asRecord(record.replyTo) ??
    asRecord(record.replyToMessage) ??
    asRecord(record.repliedToMessage) ??
    asRecord(record.quotedMessage) ??
    asRecord(record.parentMessage)
  );
}

export function resolveReplyTarget(
  message: Pick<MessageItem, 'replyToMessageId' | 'replyToMessage'>,
  allMessages: MessageItem[],
): MessageItem | null {
  const stub = message.replyToMessage ?? null;
  const replyId = message.replyToMessageId ?? stub?.id;
  const full = replyId ? allMessages.find((item) => item.id === replyId) ?? null : null;

  if (!stub && !full) {
    return null;
  }

  if (full && (!stub || stub.media.length === 0) && full.media.length > 0) {
    return {
      ...full,
      senderName: stub?.senderName || full.senderName,
      senderId: stub?.senderId ?? full.senderId,
    };
  }

  return stub ?? full;
}

export function enrichMessageReplies(messages: MessageItem[]): MessageItem[] {
  if (messages.length === 0) {
    return messages;
  }

  const byId = new Map(messages.map((message) => [message.id, message]));

  return messages.map((message) => {
    const replyId = message.replyToMessageId ?? message.replyToMessage?.id;

    if (!replyId) {
      return message;
    }

    const full = byId.get(replyId);

    if (!full) {
      return message;
    }

    const stub = message.replyToMessage;
    const stubHasMedia = Boolean(stub?.media.length);
    const fullHasMedia = full.media.length > 0;

    if (!stub) {
      return fullHasMedia ? { ...message, replyToMessage: full } : message;
    }

    if (stubHasMedia || !fullHasMedia) {
      return message;
    }

    return {
      ...message,
      replyToMessage: {
        ...full,
        senderName: stub.senderName || full.senderName,
        senderId: stub.senderId ?? full.senderId,
      },
    };
  });
}

export function extractPeerLastReadMessageIds(
  conversation: Record<string, unknown> | null,
  currentUserId: string | null,
): string[] {
  if (!conversation) {
    return [];
  }

  const ids = new Set<string>();

  const addId = (value: unknown) => {
    const id = readString(value);
    if (id) {
      ids.add(id);
    }
  };

  addId(conversation.peerLastReadMessageId);
  addId(conversation.otherLastReadMessageId);
  addId(conversation.lastSeenByOtherMessageId);

  for (const key of ['members', 'participants', 'users']) {
    const value = conversation[key];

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

      if (currentUserId && userId === currentUserId) {
        continue;
      }

      addId(member.lastReadMessageId);
      addId(member.readUpToMessageId);
      addId(member.lastSeenMessageId);
      addId(user.lastReadMessageId);
      addId(user.readUpToMessageId);
    }
  }

  return [...ids];
}

function readMemberDisplayName(member: Record<string, unknown>): string {
  const user = asRecord(member.user) ?? member;

  return (
    readString(user.username) ??
    readString(user.name) ??
    readString(user.displayName) ??
    readString(member.username) ??
    readString(member.name) ??
    readString(member.displayName) ??
    'Someone'
  );
}

export function buildConversationMemberNameIndex(
  conversation: Record<string, unknown> | null,
): Map<string, string> {
  const index = new Map<string, string>();

  if (!conversation) {
    return index;
  }

  for (const key of ['members', 'participants', 'users', 'groupMembers']) {
    const value = conversation[key];

    if (!Array.isArray(value)) {
      continue;
    }

    for (const entry of value) {
      const member = asRecord(entry);

      if (!member) {
        continue;
      }

      const userId = readMemberUserId(member);

      if (!userId) {
        continue;
      }

      index.set(userId, readMemberDisplayName(member));
    }
  }

  const peerUserId =
    readString(conversation.peerUserId) ??
    readString(conversation.otherUserId) ??
    readString(conversation.directUserId);

  if (peerUserId) {
    const peerName =
      readString(conversation.title) ??
      readString(conversation.displayName) ??
      readString(conversation.name);

    if (peerName) {
      index.set(peerUserId, peerName);
    }
  }

  return index;
}

export function enrichMessageReadReceipts(
  readers: MessageReadReceipt[],
  nameIndex: Map<string, string>,
): MessageReadReceipt[] {
  return readers.map((reader) => {
    const resolvedName =
      (reader.name.trim() && reader.name !== 'Someone' ? reader.name : null) ??
      nameIndex.get(reader.userId) ??
      reader.name;

    return {
      ...reader,
      name: resolvedName.trim() || 'Someone',
    };
  });
}

function readMemberUserId(member: Record<string, unknown>): string | null {
  const user = asRecord(member.user) ?? member;

  return readString(user.id) ?? readString(member.userId) ?? readString(member.id);
}

function readMemberLastReadMessageId(member: Record<string, unknown>): string | null {
  const user = asRecord(member.user) ?? member;

  return (
    readString(member.lastReadMessageId) ??
    readString(member.readUpToMessageId) ??
    readString(member.lastSeenMessageId) ??
    readString(user.lastReadMessageId) ??
    readString(user.readUpToMessageId) ??
    readString(user.lastSeenMessageId)
  );
}

export function memberHasReadMessage(
  lastReadMessageId: string | null,
  messageId: string,
  messages: MessageItem[],
): boolean {
  if (!lastReadMessageId) {
    return false;
  }

  const messageIndex = messages.findIndex((message) => message.id === messageId);
  const readIndex = messages.findIndex((message) => message.id === lastReadMessageId);

  if (messageIndex < 0 || readIndex < 0) {
    return false;
  }

  return readIndex >= messageIndex;
}

export function normalizeMessageReadReceipts(
  value: unknown,
  nameIndex?: Map<string, string>,
): MessageReadReceipt[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const readers: MessageReadReceipt[] = [];

  for (const [index, entry] of value.entries()) {
    if (typeof entry === 'string') {
      const userId = entry.trim();

      if (!userId) {
        continue;
      }

      readers.push({
        userId,
        name: nameIndex?.get(userId) ?? 'Someone',
        readAt: null,
      });
      continue;
    }

    const record = asRecord(entry);
    if (!record) {
      continue;
    }

    const user =
      asRecord(record.user) ??
      asRecord(record.member) ??
      asRecord(record.reader) ??
      record;
    const userId =
      readString(record.userId) ??
      readString(user.id) ??
      readString(record.id) ??
      `reader-${index}`;
    const name =
      readString(record.name) ??
      readString(record.displayName) ??
      readString(record.username) ??
      readMemberDisplayName(asRecord(record.user) ? record : { user: record });
    const readAt =
      readString(record.readAt) ??
      readString(record.seenAt) ??
      readString(record.readAtUtc) ??
      null;

    readers.push({
      userId,
      name: nameIndex?.get(userId) ?? name,
      readAt,
    });
  }

  const unique = new Map<string, MessageReadReceipt>();

  for (const reader of readers) {
    unique.set(reader.userId, reader);
  }

  const deduped = [...unique.values()];

  return nameIndex ? enrichMessageReadReceipts(deduped, nameIndex) : deduped;
}

export function extractReadersFromConversation(
  conversation: Record<string, unknown> | null,
  messageId: string,
  messages: MessageItem[],
  currentUserId: string | null,
): MessageReadReceipt[] {
  if (!conversation) {
    return [];
  }

  const readers: MessageReadReceipt[] = [];
  const seenUserIds = new Set<string>();

  const addReader = (userId: string | null, name: string, readAt: string | null = null) => {
    if (!userId || (currentUserId && userId === currentUserId) || seenUserIds.has(userId)) {
      return;
    }

    seenUserIds.add(userId);
    readers.push({ userId, name, readAt });
  };

  const nameIndex = buildConversationMemberNameIndex(conversation);
  const peerLastReadId =
    readString(conversation.peerLastReadMessageId) ??
    readString(conversation.otherLastReadMessageId) ??
    readString(conversation.lastSeenByOtherMessageId);

  if (peerLastReadId && memberHasReadMessage(peerLastReadId, messageId, messages)) {
    const peerUserId =
      readString(conversation.peerUserId) ??
      readString(conversation.otherUserId) ??
      readString(conversation.directUserId);

    if (peerUserId && peerUserId !== currentUserId) {
      addReader(
        peerUserId,
        readString(conversation.title) ??
          readString(conversation.displayName) ??
          readString(conversation.name) ??
          nameIndex.get(peerUserId) ??
          'Someone',
      );
    }
  }

  for (const key of ['members', 'participants', 'users', 'groupMembers']) {
    const value = conversation[key];
    if (!Array.isArray(value)) {
      continue;
    }

    for (const entry of value) {
      const member = asRecord(entry);
      if (!member) {
        continue;
      }

      const userId = readMemberUserId(member);
      if (!userId || (currentUserId && userId === currentUserId)) {
        continue;
      }

      const lastReadMessageId = readMemberLastReadMessageId(member);
      if (!memberHasReadMessage(lastReadMessageId, messageId, messages)) {
        continue;
      }

      addReader(
        userId,
        nameIndex.get(userId) ?? readMemberDisplayName(member),
        readString(member.readAt) ?? readString(member.seenAt),
      );
    }
  }

  return enrichMessageReadReceipts(readers, nameIndex);
}

export function resolveMessageReadBy(
  message: Pick<MessageItem, 'id' | 'isOwn' | 'status' | 'readBy'>,
  conversation: Record<string, unknown> | null,
  messages: MessageItem[],
  currentUserId: string | null,
): MessageReadReceipt[] {
  if (!message.isOwn || message.status !== 'seen') {
    return [];
  }

  const nameIndex = buildConversationMemberNameIndex(conversation);

  if (message.readBy.length > 0) {
    return enrichMessageReadReceipts(message.readBy, nameIndex);
  }

  return extractReadersFromConversation(conversation, message.id, messages, currentUserId);
}

export function formatMessageSeenByLabel(readers: MessageReadReceipt[]): string {
  if (readers.length === 0) {
    return '';
  }

  return `Seen by ${formatMessageSeenByDetail(readers)}`;
}

export function formatMessageSeenByDetail(readers: MessageReadReceipt[]): string {
  if (readers.length === 0) {
    return '';
  }

  if (readers.length === 1) {
    return readers[0].name;
  }

  if (readers.length === 2) {
    return `${readers[0].name} and ${readers[1].name}`;
  }

  const remaining = readers.length - 2;
  return `${readers[0].name}, ${readers[1].name}, and ${remaining} other${remaining === 1 ? '' : 's'}`;
}

export function farthestMessageIdInTimeline(
  messages: MessageItem[],
  messageIds: string[],
): string | null {
  let bestIndex = -1;
  let bestId: string | null = null;

  for (const id of messageIds) {
    const index = messages.findIndex((message) => message.id === id);
    if (index > bestIndex) {
      bestIndex = index;
      bestId = id;
    }
  }

  return bestId;
}

/** Apply peer read receipts from a realtime `message:read` payload (immediate double-tick). */
export function applyRealtimePeerMessageRead(
  messages: MessageItem[],
  payload: { userId: string; messageIds: string[] },
  currentUserId: string | null,
): MessageItem[] {
  if (!currentUserId || payload.messageIds.length === 0 || payload.userId === currentUserId) {
    return messages;
  }

  const readerId = payload.userId;

  const readIdSet = new Set(payload.messageIds);
  let farthestIndex = -1;

  for (const id of payload.messageIds) {
    const index = messages.findIndex((message) => message.id === id);
    if (index > farthestIndex) {
      farthestIndex = index;
    }
  }

  const readAt = new Date().toISOString();
  let changed = false;

  const next = messages.map((message, index) => {
    if (!message.isOwn || message.status === 'sending') {
      return message;
    }

    const shouldMark =
      readIdSet.has(message.id) || (farthestIndex >= 0 && index <= farthestIndex);

    if (!shouldMark) {
      return message;
    }

    const existingReaders = message.readBy ?? [];
    const hasReader = existingReaders.some((reader) => reader.userId === readerId);
    const nextStatus = message.status === 'seen' ? 'seen' : 'seen';
    const nextReadBy = hasReader
      ? existingReaders
      : [...existingReaders, { userId: readerId, name: 'Member', readAt }];

    if (message.status === nextStatus && hasReader) {
      return message;
    }

    changed = true;
    return {
      ...message,
      status: nextStatus,
      readBy: nextReadBy,
    };
  });

  return changed ? next : messages;
}

export function patchConversationDetailsForPeerRead(
  details: Record<string, unknown> | null,
  readerUserId: string,
  farthestReadMessageId: string,
  messages: MessageItem[],
  currentUserId: string | null,
): Record<string, unknown> | null {
  if (!details || !farthestReadMessageId || readerUserId === currentUserId) {
    return details;
  }

  const existingPeer =
    readString(details.peerLastReadMessageId) ??
    readString(details.otherLastReadMessageId);

  if (
    existingPeer &&
    existingPeer !== farthestReadMessageId &&
    memberHasReadMessage(existingPeer, farthestReadMessageId, messages)
  ) {
    return details;
  }

  const next: Record<string, unknown> = { ...details };
  next.peerLastReadMessageId = farthestReadMessageId;
  next.otherLastReadMessageId = farthestReadMessageId;
  next.lastSeenByOtherMessageId = farthestReadMessageId;

  for (const key of ['members', 'participants', 'users'] as const) {
    const value = next[key];
    if (!Array.isArray(value)) {
      continue;
    }

    next[key] = value.map((entry) => {
      const member = asRecord(entry);
      if (!member) {
        return entry;
      }

      const user = asRecord(member.user) ?? member;
      const memberId =
        readString(user.id) ??
        readString(member.userId) ??
        readString(member.id);

      if (!memberId || memberId !== readerUserId) {
        return entry;
      }

      const patchedMember = {
        ...member,
        lastReadMessageId: farthestReadMessageId,
        readUpToMessageId: farthestReadMessageId,
        lastSeenMessageId: farthestReadMessageId,
      };

      if (member.user && typeof member.user === 'object') {
        return {
          ...patchedMember,
          user: {
            ...(asRecord(member.user) ?? {}),
            lastReadMessageId: farthestReadMessageId,
            readUpToMessageId: farthestReadMessageId,
          },
        };
      }

      return patchedMember;
    });
  }

  return next;
}

export function applyMessageReadReceipts(
  messages: MessageItem[],
  peerLastReadIds: string[],
): MessageItem[] {
  if (messages.length === 0) {
    return messages;
  }

  let farthestSeenIndex = -1;

  for (const id of peerLastReadIds) {
    const index = messages.findIndex((message) => message.id === id);
    if (index > farthestSeenIndex) {
      farthestSeenIndex = index;
    }
  }

  return messages.map((message, index) => {
    if (!message.isOwn) {
      return message;
    }

    if (message.status === 'seen') {
      return message;
    }

    const seenFromReceipts = message.readBy.length > 0;
    const seenFromCursor = farthestSeenIndex >= 0 && index <= farthestSeenIndex;
    const seen = seenFromReceipts || seenFromCursor;
    return {
      ...message,
      status: seen ? 'seen' : message.status === 'sending' ? 'sending' : 'delivered',
    };
  });
}

export function readLastReadMessageId(conversation: Record<string, unknown> | null): string | null {
  if (!conversation) {
    return null;
  }

  const membership =
    asRecord(conversation.membership) ??
    asRecord(conversation.member) ??
    asRecord(conversation.currentMember);

  return (
    readString(conversation.lastReadMessageId) ??
    readString(conversation.readUpToMessageId) ??
    readString(conversation.lastSeenMessageId) ??
    (membership ? readString(membership.lastReadMessageId) : null) ??
    (membership ? readString(membership.readUpToMessageId) : null)
  );
}

export function findFirstUnreadMessageId(
  messages: MessageItem[],
  unreadCount: number,
  lastReadMessageId: string | null,
  currentUserId: string | null,
): string | null {
  if (unreadCount <= 0) {
    return null;
  }

  const isIncoming = (message: MessageItem) =>
    !message.isOwn && message.senderId !== currentUserId;

  if (lastReadMessageId) {
    const lastReadIndex = messages.findIndex((message) => message.id === lastReadMessageId);

    if (lastReadIndex >= 0) {
      for (let index = lastReadIndex + 1; index < messages.length; index += 1) {
        if (isIncoming(messages[index])) {
          return messages[index].id;
        }
      }

      return null;
    }
  }

  let remaining = unreadCount;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];

    if (!isIncoming(message)) {
      continue;
    }

    remaining -= 1;

    if (remaining === 0) {
      return message.id;
    }
  }

  return messages.find(isIncoming)?.id ?? null;
}

const PREVIEW_EMOJI_PREFIX = /^(\p{Extended_Pictographic}\uFE0F?\s*)+/u;

function stripLeadingPreviewEmoji(text: string): string {
  return text.replace(PREVIEW_EMOJI_PREFIX, '').trim();
}

function decoratePreviewLabel(label: string): string {
  const trimmed = stripLeadingPreviewEmoji(label.trim());
  if (!trimmed) {
    return trimmed;
  }

  // File names (zip, pdf, etc.) — plain text, no emoji in the sidebar.
  if (/\.[a-z0-9]{1,8}$/i.test(trimmed) || /^file$/i.test(trimmed)) {
    return trimmed;
  }

  if (/^gif$/i.test(trimmed)) {
    return '🎞️ GIF';
  }

  if (/^sticker$/i.test(trimmed)) {
    return '🏷️ Sticker';
  }

  if (/^poll$/i.test(trimmed)) {
    return '📊 Poll';
  }

  if (/^video$/i.test(trimmed)) {
    return '🎥 Video';
  }

  if (/^(photo|image)$/i.test(trimmed)) {
    return '📷 Photo';
  }

  return trimmed;
}

export function formatAttachmentPreviewLabel(
  item: Pick<MessageMedia, 'kind' | 'name' | 'url'>,
  messageType?: string | null,
): string {
  const resolved = withResolvedAttachmentKind(
    { kind: item.kind, name: item.name, url: item.url, previewUrl: null },
    messageType,
  );

  if (resolved.kind === 'sticker') {
    return 'Sticker';
  }

  if (resolved.kind === 'gif') {
    return 'GIF';
  }

  if (resolved.kind === 'file') {
    return resolved.name?.trim() || 'File';
  }

  if (resolved.kind === 'video' || isVideoMediaItem(resolved, messageType)) {
    return 'Video';
  }

  if (resolved.kind === 'image') {
    return 'Photo';
  }

  return 'Photo';
}

export function decoratePreviewText(preview: string): string {
  const trimmed = preview.trim();
  if (!trimmed) {
    return '';
  }

  const separator = trimmed.indexOf(': ');
  if (separator > 0 && separator < 48) {
    const sender = trimmed.slice(0, separator);
    const rest = trimmed.slice(separator + 2);
    return `${sender}: ${decoratePreviewLabel(rest)}`;
  }

  return decoratePreviewLabel(trimmed);
}

export function formatMessagePreview(
  message: Pick<MessageItem, 'content' | 'media' | 'messageType' | 'deletedForEveryone' | 'poll'>,
  currentUserId: string | null = null,
): string {
  if (isDeletedMessage(message)) {
    return DELETED_MESSAGE_TEXT;
  }

  const callLog = parseCallLogContent(message.content);

  if (callLog) {
    return decoratePreviewText(formatCallLogPreview(callLog, currentUserId));
  }

  const calendarEvent = parseCalendarEventAnnouncementContent(message.content);
  if (calendarEvent) {
    return decoratePreviewText(
      calendarEvent.action === 'updated'
        ? `Event updated: ${calendarEvent.title}`
        : `Meeting scheduled: ${calendarEvent.title}`,
    );
  }

  if (isPollMessage(message)) {
    return 'Poll';
  }

  const trimmedContent =
    message.content.trim() === 'sticker' ? '' : message.content.trim();

  if (trimmedContent && message.media.length === 0) {
    return trimmedContent;
  }

  if (message.media.length > 0) {
    const primary = message.media[0];
    const label = formatAttachmentPreviewLabel(primary, message.messageType);
    return trimmedContent ? `${trimmedContent} (${label})` : label;
  }

  const type = String(message.messageType ?? '').toLowerCase();
  if (type.includes('sticker')) return 'Sticker';
  if (type.includes('gif')) return 'GIF';
  if (type.includes('file')) return 'File';
  if (type.includes('video')) return 'Video';
  if (type.includes('image')) return 'Photo';
  if (type.includes('poll')) return 'Poll';

  return trimmedContent;
}

export function isStickerMessage(
  message: Pick<MessageItem, 'content' | 'media' | 'messageType'>,
): boolean {
  const messageType = String(message.messageType ?? '').toUpperCase();
  const content = message.content.trim().toLowerCase();

  if (messageType === 'STICKER' || content === 'sticker') {
    return true;
  }

  return message.media.length > 0 && message.media.every((item) => item.kind === 'sticker');
}

export function shouldShowUploadProgress(
  message: Pick<MessageItem, 'isOwn' | 'status' | 'media' | 'messageType' | 'content'>,
): boolean {
  if (!message.isOwn || message.status !== 'sending') {
    return false;
  }

  const media = message.media ?? [];
  if (media.length === 0) {
    return false;
  }

  if (isStickerMessage(message)) {
    return false;
  }

  const messageType = String(message.messageType ?? '').toUpperCase();
  if (
    messageType === 'GIF' ||
    messageType === 'STICKER' ||
    messageType === 'TEXT' ||
    messageType === 'VOICE'
  ) {
    return false;
  }

  if (media.some((item) => item.kind === 'gif' || item.kind === 'sticker')) {
    return false;
  }

  return media.some(
    (item) => item.kind === 'image' || item.kind === 'video' || item.kind === 'file',
  );
}

function messageContentMatchesMediaUrl(
  content: string,
  media: MessageMedia[],
): boolean {
  const trimmed = content.trim();

  if (!trimmed) {
    return false;
  }

  return media.some((item) => item.url === trimmed || item.previewUrl === trimmed);
}

export function isMediaOnlyMessage(
  message: Pick<
    MessageItem,
    'content' | 'media' | 'messageType' | 'deletedForEveryone' | 'galleryImageUrls'
  >,
): boolean {
  if (isDeletedMessage(message)) {
    return false;
  }

  if (isStickerMessage(message)) {
    return message.media.length > 0;
  }

  let trimmedContent =
    message.content.trim() === 'sticker' ? '' : message.content.trim();

  if (trimmedContent && messageContentMatchesMediaUrl(trimmedContent, message.media)) {
    trimmedContent = '';
  }

  if (message.galleryImageUrls && message.galleryImageUrls.length >= 2) {
    return !trimmedContent;
  }

  if (trimmedContent || message.media.length === 0) {
    return false;
  }

  return message.media.every(
    (item) =>
      item.kind === 'gif' ||
      item.kind === 'sticker' ||
      item.kind === 'image' ||
      item.kind === 'video' ||
      isVoiceMediaAttachment(item, message.messageType),
  );
}

export function isVoiceMediaAttachment(
  item: Pick<MessageMedia, 'url' | 'name'>,
  messageType?: string | null,
): boolean {
  if (String(messageType ?? '').toUpperCase() === 'VOICE') {
    return true;
  }

  const name = item.name?.toLowerCase() ?? '';
  return (
    name.includes('voice') ||
    /\.(webm|ogg|mp3|m4a|wav)(\?|$)/i.test(item.url)
  );
}

export function isVoiceMessage(
  message: Pick<MessageItem, 'messageType' | 'media'>,
): boolean {
  if (String(message.messageType ?? '').toUpperCase() === 'VOICE') {
    return true;
  }

  return (message.media ?? []).some((item) => isVoiceMediaAttachment(item, message.messageType));
}

export function isVoiceOnlyMessage(
  message: Pick<MessageItem, 'content' | 'media' | 'messageType' | 'deletedForEveryone'>,
): boolean {
  if (isDeletedMessage(message) || !isVoiceMessage(message) || message.media.length === 0) {
    return false;
  }

  let trimmedContent =
    message.content.trim() === 'sticker' ? '' : message.content.trim();

  if (trimmedContent && messageContentMatchesMediaUrl(trimmedContent, message.media)) {
    trimmedContent = '';
  }

  return !trimmedContent;
}

export function isPollMessage(
  message: Pick<MessageItem, 'poll' | 'messageType'>,
): boolean {
  if (message.poll) {
    return true;
  }

  return String(message.messageType ?? '').toUpperCase() === 'POLL';
}

export function isCallLogMessage(
  message: Pick<MessageItem, 'content' | 'messageType'>,
): boolean {
  return isCallLogContent(message);
}

export function isCalendarEventAnnouncementMessage(
  message: Pick<MessageItem, 'content' | 'messageType'>,
): boolean {
  return isCalendarEventAnnouncementContent(message);
}

export {
  parseCalendarEventAnnouncementContent,
  type FlexhubCalendarEventAnnouncement,
} from './calendarChat';
export { parseCallLogContent } from './calls';

function normalizePollOption(
  record: Record<string, unknown> | string,
  index: number,
  myVotes: Set<string>,
): PollOptionItem | null {
  if (typeof record === 'string') {
    const id = `option-${index}`;
    return {
      id,
      text: record.trim(),
      voteCount: 0,
      votedByMe: myVotes.has(id),
    };
  }

  const text =
    readString(record.text) ??
    readString(record.label) ??
    readString(record.option) ??
    readString(record.optionText) ??
    readString(record.answer) ??
    readString(record.value) ??
    readString(record.title) ??
    readString(record.content) ??
    readString(record.name);

  if (!text) {
    return null;
  }

  const id =
    readString(record.id) ??
    readString(record.optionId) ??
    readString(record.pollOptionId) ??
    readString(record.option_id) ??
    readString(record.pollOption_id) ??
    `option-${index}`;
  const countRecord = asRecord(record._count);
  const voteCount =
    typeof record.voteCount === 'number'
      ? record.voteCount
      : typeof record.votes === 'number'
        ? record.votes
        : countRecord && typeof countRecord.votes === 'number'
          ? countRecord.votes
          : Array.isArray(record.votes)
            ? record.votes.length
            : 0;

  return {
    id,
    text,
    voteCount,
    votedByMe:
      myVotes.has(id) ||
      record.votedByMe === true ||
      record.voted === true ||
      record.selected === true,
  };
}

export function normalizeMessagePoll(record: Record<string, unknown>): MessagePoll | null {
  const metadata = asRecord(record.metadata);
  const pollRecord =
    asRecord(record.poll) ??
    asRecord(record.messagePoll) ??
    asRecord(metadata?.poll) ??
    asRecord(metadata?.messagePoll);
  const messageType = String(record.type ?? record.messageType ?? '').toUpperCase();

  if (!pollRecord && messageType !== 'POLL') {
    return null;
  }

  const source = pollRecord ?? record;
  const myVoteIds = new Set<string>();
  for (const vote of [
    ...(Array.isArray(source.myVotes) ? source.myVotes : []),
    ...(Array.isArray(source.myVoteIds) ? source.myVoteIds : []),
    ...(Array.isArray(source.myVoteOptionIds) ? source.myVoteOptionIds : []),
    ...(Array.isArray(record.myVotes) ? record.myVotes : []),
  ]) {
    if (typeof vote === 'string') {
      myVoteIds.add(vote);
    } else if (vote && typeof vote === 'object') {
      const voteRecord = vote as Record<string, unknown>;
      const optionId = readString(voteRecord.optionId) ?? readString(voteRecord.id);
      if (optionId) {
        myVoteIds.add(optionId);
      }
    }
  }

  const question =
    readString(source.question) ??
    readString(source.title) ??
    readString(source.pollQuestion) ??
    readString(record.pollQuestion) ??
    readString(record.question) ??
    (readString(record.content) && readString(record.content) !== 'select one option'
      ? readString(record.content)
      : null) ??
    'Poll';

  const rawOptionsSource =
    source.options ??
    source.items ??
    source.answers ??
    source.choices ??
    source.pollOptions ??
    record.pollOptions ??
    metadata?.pollOptions;

  let rawOptions: unknown[] = [];
  if (Array.isArray(rawOptionsSource)) {
    rawOptions = rawOptionsSource;
  } else if (typeof rawOptionsSource === 'string') {
    try {
      const parsed = JSON.parse(rawOptionsSource) as unknown;
      if (Array.isArray(parsed)) {
        rawOptions = parsed;
      }
    } catch {
      rawOptions = [];
    }
  }

  const options = rawOptions
    .map((item, index) =>
      normalizePollOption(
        typeof item === 'string' ? item : (asRecord(item) ?? {}),
        index,
        myVoteIds,
      ),
    )
    .filter((item): item is PollOptionItem => item !== null);

  if (options.length === 0 && messageType !== 'POLL') {
    return null;
  }

  const allowMultiple =
    source.allowMultiple === true ||
    source.multiple === true ||
    source.allowMultipleVotes === true ||
    source.maxSelections === null;

  const totalVotes =
    typeof source.totalVotes === 'number'
      ? source.totalVotes
      : options.reduce((sum, option) => sum + option.voteCount, 0);

  return {
    question,
    options,
    allowMultiple,
    totalVotes,
  };
}

export function pollVoteCountsSignature(poll: MessagePoll | null | undefined): string {
  if (!poll) {
    return '';
  }

  return `${poll.totalVotes}|${poll.options.map((option) => `${option.id}:${option.voteCount}:${option.votedByMe ? 1 : 0}`).join(',')}`;
}

export function mergeMessagePollUpdates(
  previous: MessagePoll | null,
  incoming: MessagePoll | null,
): MessagePoll | null {
  if (!incoming) {
    return previous;
  }

  if (!previous) {
    return incoming;
  }

  const options = incoming.options.map((option) => {
    const prior = previous.options.find((entry) => entry.id === option.id);
    return {
      ...option,
      votedByMe: option.votedByMe || prior?.votedByMe === true,
    };
  });

  return { ...incoming, options };
}

function readMessageEditedAt(record: Record<string, unknown>): string | null {
  return (
    readString(record.editedAt) ??
    readString(record.edited_at) ??
    (record.isEdited === true || record.edited === true
      ? readString(record.updatedAt) ?? readString(record.updated_at)
      : null)
  );
}

export function normalizeMessage(record: Record<string, unknown>, index: number): MessageItem {
  const sender = asRecord(record.sender) ?? asRecord(record.user) ?? asRecord(record.author);
  const senderName =
    readString(record.senderName) ??
    (sender ? readString(sender.name) ?? readString(sender.displayName) ?? readString(sender.username) : null) ??
    'Unknown';

  const deletedForEveryone = readDeletedForEveryone(record);

  const content = deletedForEveryone
    ? DELETED_MESSAGE_TEXT
    : readString(record.content) ??
      readString(record.text) ??
      readString(record.body) ??
      readString(record.message) ??
      '';

  const messageType = deletedForEveryone
    ? 'TEXT'
    : readString(record.type) ??
      readString(record.messageType) ??
      readString(record.kind) ??
      readString(record.contentType) ??
      null;

  const rawMedia = deletedForEveryone ? [] : extractMessageMedia(record, content);
  const attachmentMimeType = readString(record.mimeType) ?? readString(record.contentType);
  const stickerMessage =
    String(messageType ?? '').toUpperCase() === 'STICKER' ||
    content.trim().toLowerCase() === 'sticker';
  const media = (stickerMessage
    ? rawMedia.map((item) =>
        item.kind === 'file' ? item : { ...item, kind: 'sticker' as const },
      )
    : rawMedia
  ).map((item) => withResolvedAttachmentKind(item, attachmentMimeType));

  const statusRaw = String(record.status ?? record.deliveryStatus ?? record.readStatus ?? '').toLowerCase();
  let status: MessageItem['status'] = null;
  const readBy = normalizeMessageReadReceipts(record.readBy ?? record.seenBy ?? record.readReceipts);
  const hasReaders = readBy.length > 0;

  if (
    statusRaw.includes('seen') ||
    statusRaw.includes('read') ||
    record.isRead === true ||
    record.read === true ||
    record.seen === true ||
    Boolean(readString(record.readAt)) ||
    Boolean(readString(record.seenAt)) ||
    hasReaders
  ) {
    status = 'seen';
  } else if (
    statusRaw.includes('deliver') ||
    statusRaw.includes('sent') ||
    statusRaw.includes('success')
  ) {
    status = 'delivered';
  } else if (statusRaw.includes('pending') || statusRaw.includes('sending')) {
    status = 'sending';
  }

  return {
    id: readString(record.id) ?? readString(record.messageId) ?? `message-${index}`,
    content,
    senderId: sender ? readString(sender.id) : readString(record.senderId),
    senderName,
    senderInitials: initialsFromName(senderName),
    senderAvatarUrl: resolveAvatarUrl(sender) ?? resolveAvatarUrl(record),
    createdAt:
      readString(record.createdAt) ??
      readString(record.sentAt) ??
      readString(record.timestamp) ??
      '',
    editedAt: readMessageEditedAt(record),
    pinnedAt: readString(record.pinnedAt),
    isOwn: record.isOwn === true || record.isMine === true || record.mine === true,
    status,
    readBy,
    reactions: normalizeReactions(
      record.reactions ??
        record.reactionsSummary ??
        record.messageReactions ??
        record.reactionSummary ??
        record.reactionList ??
        asRecord(record.metadata)?.reactions,
    ),
    replyToMessageId: readString(record.replyToId) ?? readString(record.replyToMessageId) ?? undefined,
    replyToMessage: (() => {
      const replyRecord = readReplyToRecord(record);
      return replyRecord ? normalizeMessage(replyRecord, 0) : undefined;
    })(),
    messageType,
    media,
    poll: deletedForEveryone ? null : normalizeMessagePoll(record),
    threadRootId:
      readString(record.threadRootId) ??
      readString(record.threadRootMessageId) ??
      readString(record.threadParentId) ??
      readString(record.parentMessageId) ??
      readString(record.parentThreadId) ??
      (() => {
        const threadRoot = asRecord(record.threadRoot);
        return threadRoot ? readString(threadRoot.id) : null;
      })() ??
      threadRootByMessageId.get(readString(record.id) ?? '') ??
      undefined,
    threadReplyCount: typeof record.threadReplyCount === 'number' 
      ? record.threadReplyCount 
      : typeof record.repliesCount === 'number' 
        ? record.repliesCount 
        : Array.isArray(record.replies) ? record.replies.length : 0,
    deletedForEveryone,
    linkPreviews: deletedForEveryone
      ? []
      : normalizeLinkPreviews(record.linkPreviews ?? record.linkPreview),
    galleryImageUrls: (() => {
      if (deletedForEveryone) {
        return undefined;
      }

      const urls: string[] = [];
      const pushUrl = (raw: unknown) => {
        const value = readString(raw);
        if (!value) return;
        if (!urls.includes(value)) {
          urls.push(value);
        }
      };

      const imagesField = record.images ?? record.imageUrls;
      if (Array.isArray(imagesField)) {
        for (const entry of imagesField) {
          if (typeof entry === 'string') {
            pushUrl(entry);
          } else {
            const item = asRecord(entry);
            pushUrl(item?.url ?? item?.fileUrl ?? item?.uri);
          }
        }
      }

      if (urls.length >= 2) {
        return urls;
      }

      return undefined;
    })(),
  };
}

export function extractMessageFromPayload(payload: unknown): Record<string, unknown> | null {
  const record = asRecord(payload);

  if (!record) {
    return null;
  }

  const nestedMessage = asRecord(record.message);

  if (nestedMessage) {
    return nestedMessage;
  }

  const dataRecord = asRecord(record.data);

  if (dataRecord) {
    const dataMessage = asRecord(dataRecord.message);

    if (dataMessage) {
      return dataMessage;
    }

    if (
      readString(dataRecord.id) ||
      readString(dataRecord.messageId) ||
      readString(dataRecord.content) !== null
    ) {
      return dataRecord;
    }
  }

  if (readString(record.id) || readString(record.messageId)) {
    return record;
  }

  return record;
}

export function normalizeBootstrap(payload: unknown): ConversationBootstrap {
  const record = asRecord(payload);
  const messagesRaw = extractArray(payload, ['messages', 'items']).length
    ? extractArray(payload, ['messages', 'items'])
    : extractArray(record?.messages, ['items', 'data']);

  const pinnedRaw = extractArray(record?.pinned ?? record?.pinnedMessages, ['items', 'messages']);

  const conversation =
    asRecord(record?.conversation) ??
    asRecord(record?.chat) ??
    (record && !Array.isArray(record.messages) ? record : null);

  const isFavorite =
    record?.isFavorite === true ||
    record?.favorite === true ||
    record?.isFavorited === true ||
    Boolean(readString(record?.favoritedAt)) ||
    conversation?.isFavorite === true ||
    conversation?.favorite === true;

  const hasMoreMessages =
    record?.hasMoreMessages === true ||
    record?.messagesHasMore === true ||
    record?.hasMore === true ||
    record?.hasNextPage === true ||
    record?.has_more === true;

  const messages = enrichMessageReplies(
    messagesRaw
      .map(asRecord)
      .filter((item): item is Record<string, unknown> => item !== null)
      .map(normalizeMessage),
  ).sort(compareMessagesChronologically);

  return {
    conversation,
    messages,
    hasMoreMessages: hasMoreMessages || undefined,
    pinnedMessageIds: pinnedRaw
      .map((item) => {
        if (typeof item === 'string') {
          return item;
        }

        const pinnedRecord = asRecord(item);
        return pinnedRecord ? readString(pinnedRecord.id) : null;
      })
      .filter((item): item is string => Boolean(item)),
    isFavorite,
  };
}

export function normalizeMessageHistoryPage(
  payload: unknown,
  options?: { limit?: number },
): MessageHistoryPage {
  const record = resolveMessageHistoryRecord(payload);
  const messagesRaw = extractMessageHistoryItems(payload);

  const messages = enrichMessageReplies(
    messagesRaw
      .map(asRecord)
      .filter((item): item is Record<string, unknown> => item !== null)
      .map(normalizeMessage),
  ).sort(compareMessagesChronologically);

  const explicitHasMore =
    record?.hasMore === true ||
    record?.hasMoreMessages === true ||
    record?.messagesHasMore === true ||
    record?.hasNextPage === true ||
    record?.has_more === true ||
    record?.hasPreviousPage === true ||
    record?.hasPrevious === true;

  const explicitNoMore =
    record?.hasMore === false ||
    record?.hasMoreMessages === false ||
    record?.messagesHasMore === false ||
    record?.hasNextPage === false ||
    record?.has_more === false ||
    record?.hasPreviousPage === false ||
    record?.hasPrevious === false;

  const limit = options?.limit;
  const hasMore =
    explicitHasMore ||
    (!explicitNoMore && typeof limit === 'number' && limit > 0 && messages.length >= limit);

  const nextCursor =
    readString(record?.nextCursor) ??
    readString(record?.cursor) ??
    readString(record?.endCursor) ??
    readString(asRecord(record?.pagination)?.nextCursor) ??
    readString(asRecord(record?.meta)?.nextCursor) ??
    null;

  return { messages, hasMore, nextCursor };
}

function extractThreadMessageItems(payload: unknown): unknown[] {
  const direct = extractArray(payload, ['messages', 'items', 'replies', 'thread']);

  if (direct.length > 0) {
    return direct;
  }

  const record = asRecord(payload);

  if (!record) {
    return [];
  }

  const nestedData = asRecord(record.data);

  if (nestedData) {
    const nested = extractArray(nestedData, ['messages', 'items', 'replies', 'thread']);

    if (nested.length > 0) {
      return nested;
    }
  }

  const nestedThread = asRecord(record.thread);

  if (nestedThread) {
    return extractArray(nestedThread, ['messages', 'items', 'replies']);
  }

  return [];
}

export function normalizeMessageThread(payload: unknown, rootMessageId?: string): MessageItem[] {
  const items = extractThreadMessageItems(payload);

  return enrichMessageReplies(
    items
      .map(asRecord)
      .filter((item): item is Record<string, unknown> => item !== null)
      .map((item, index) => {
        const message = normalizeMessage(item, index);
        if (!rootMessageId || message.threadRootId) {
          return message;
        }

        return { ...message, threadRootId: rootMessageId };
      })
      .filter((message) => !rootMessageId || message.id !== rootMessageId),
  );
}

export function normalizeDraftSummary(payload: unknown): ConversationDraftSummary | null {
  const record = asRecord(payload);

  if (!record) {
    return null;
  }

  if (record.draft === null) {
    return null;
  }

  const draft = asRecord(record.draft) ?? record;
  const content =
    readString(draft.content) ??
    readString(draft.text) ??
    readString(record.content) ??
    readString(record.text) ??
    '';

  const id = readString(draft.id) ?? readString(record.id);
  const conversationId = readString(draft.conversationId) ?? readString(record.conversationId);

  if (!id && !content.trim()) {
    return null;
  }

  const replyRaw = draft.replyToId ?? record.replyToId;
  const replyToId =
    typeof replyRaw === 'string' && replyRaw.trim() ? replyRaw.trim() : null;

  return {
    id: id ?? '',
    conversationId: conversationId ?? '',
    content,
    replyToId,
    updatedAt: readString(draft.updatedAt) ?? readString(record.updatedAt) ?? '',
  };
}

/** Legacy normalizer — prefer normalizeDraftSummary for API responses. */
export function normalizeDraft(payload: unknown): ConversationDraftSummary {
  return (
    normalizeDraftSummary(payload) ?? {
      id: '',
      conversationId: '',
      content: '',
      replyToId: null,
      updatedAt: '',
    }
  );
}

export function normalizeNotifications(payload: unknown): NotificationItem[] {
  return extractArray(payload, ['notifications', 'items', 'data'])
    .map(asRecord)
    .filter((item): item is Record<string, unknown> => item !== null)
    .map((record, index) => {
      const data = asRecord(record.data) ?? asRecord(record.metadata);
      const conversation = asRecord(record.conversation) ?? asRecord(data?.conversation);
      const channel = asRecord(record.channel) ?? asRecord(data?.channel);
      const message = asRecord(record.message) ?? asRecord(data?.message);
      const event =
        asRecord(record.event) ??
        asRecord(data?.event) ??
        asRecord(record.calendarEvent) ??
        asRecord(data?.calendarEvent);
      const scheduledMessage =
        asRecord(record.scheduledMessage) ?? asRecord(data?.scheduledMessage);

      return {
        id: readString(record.id) ?? `notification-${index}`,
        title: readString(record.title) ?? readString(record.type) ?? 'Notification',
        body:
          readString(record.body) ??
          readString(record.message) ??
          readString(record.preview) ??
          readString(record.text) ??
          '',
        createdAt: readString(record.createdAt) ?? readString(record.timestamp) ?? '',
        type: readString(record.type) ?? 'notification',
        isRead:
          record.isRead === true ||
          record.read === true ||
          Boolean(readString(record.readAt)) ||
          Boolean(readString(record.seenAt)),
        conversationId:
          readString(record.conversationId) ??
          (conversation ? readString(conversation.id) : null) ??
          (data ? readString(data.conversationId) : null) ??
          (message ? readString(message.conversationId) : null) ??
          readString(record.targetConversationId) ??
          null,
        channelId:
          readString(record.channelId) ??
          (channel ? readString(channel.id) : null) ??
          (data ? readString(data.channelId) : null) ??
          null,
        eventId:
          readString(record.eventId) ??
          readString(data?.eventId) ??
          readString(data?.calendarEventId) ??
          (event ? readString(event.id) : null) ??
          null,
        messageId:
          readString(record.messageId) ??
          readString(data?.messageId) ??
          (message ? readString(message.id) : null) ??
          null,
        scheduledMessageId:
          readString(record.scheduledMessageId) ??
          readString(data?.scheduledMessageId) ??
          (scheduledMessage ? readString(scheduledMessage.id) : null) ??
          null,
        inviteId:
          readString(record.inviteId) ??
          readString(data?.inviteId) ??
          readString(data?.hubInviteId) ??
          readString(record.hubInviteId) ??
          null,
        link:
          readString(record.link) ??
          readString(record.url) ??
          readString(record.href) ??
          (data ? readString(data.link) : null) ??
          null,
        actorUserId:
          readString(record.actorUserId) ??
          readString(record.fromUserId) ??
          readString(record.senderUserId) ??
          (asRecord(record.actor) ? readString(asRecord(record.actor)?.id) : null) ??
          (asRecord(record.fromUser) ? readString(asRecord(record.fromUser)?.id) : null) ??
          (asRecord(record.sender) ? readString(asRecord(record.sender)?.id) : null) ??
          (asRecord(record.requester) ? readString(asRecord(record.requester)?.id) : null) ??
          readString(data?.actorUserId) ??
          readString(data?.fromUserId) ??
          readString(data?.senderUserId) ??
          readString(data?.requesterId) ??
          (asRecord(data?.fromUser) ? readString(asRecord(data?.fromUser)?.id) : null) ??
          (asRecord(data?.requester) ? readString(asRecord(data?.requester)?.id) : null) ??
          readString(record.userId) ??
          readString(data?.userId) ??
          (asRecord(record.user) ? readString(asRecord(record.user)?.id) : null) ??
          (asRecord(data?.user) ? readString(asRecord(data?.user)?.id) : null) ??
          null,
      };
    });
}

function resolvePeerUserIdByDisplayName(
  name: string,
  conversations: ReadonlyArray<{ kind: string; title: string; peerUserId: string | null }>,
): string | null {
  const normalized = name.trim().toLowerCase();

  if (!normalized) {
    return null;
  }

  const direct = conversations.find(
    (conversation) =>
      conversation.kind === 'direct' &&
      conversation.title.trim().toLowerCase() === normalized,
  );

  return direct?.peerUserId ?? null;
}

export function resolveFriendRequestUserId(
  notification: NotificationItem,
  conversations: ReadonlyArray<{ kind: string; title: string; peerUserId: string | null }> = [],
): string | null {
  if (notification.actorUserId) {
    return notification.actorUserId;
  }

  const body = notification.body.trim();
  const sentMatch = body.match(/^(.+?)\s+sent you a friend request/i);

  if (sentMatch) {
    const fromBody = resolvePeerUserIdByDisplayName(sentMatch[1], conversations);
    if (fromBody) {
      return fromBody;
    }
  }

  const title = notification.title.trim();
  if (title && !/friend request/i.test(title)) {
    const fromTitle = resolvePeerUserIdByDisplayName(title, conversations);
    if (fromTitle) {
      return fromTitle;
    }
  }

  return null;
}

function notificationHaystack(notification: NotificationItem): string {
  return `${notification.type} ${notification.title} ${notification.body} ${notification.link ?? ''}`.toLowerCase();
}

export function isHubInviteNotification(notification: NotificationItem): boolean {
  const type = notification.type.toLowerCase();
  const haystack = notificationHaystack(notification);

  return (
    (type.includes('hub') && type.includes('invite')) ||
    haystack.includes('hub invite') ||
    (haystack.includes('invited you') && haystack.includes('hub'))
  );
}

export function isGroupInviteNotification(notification: NotificationItem): boolean {
  const type = notification.type.toLowerCase();
  const haystack = notificationHaystack(notification);

  return (
    type === 'group_invite' ||
    (type.includes('group') && type.includes('invite')) ||
    haystack.includes('group invitation') ||
    haystack.includes('group invite') ||
    haystack.includes('hub invitation')
  );
}

export function isFriendRequestNotification(notification: NotificationItem): boolean {
  const type = notification.type.toUpperCase();
  if (type === 'FRIEND_REQUEST') {
    return true;
  }

  const haystack = notificationHaystack(notification);
  return haystack.includes('friend request') || haystack.includes('sent you a friend request');
}

/** Pending hub invite row (accept/decline via POST /hub-invites/:id/...). */
export function isPendingHubInviteNotification(notification: NotificationItem): boolean {
  return (
    notification.type.toUpperCase() === 'GROUP_INVITE' &&
    notification.title.trim().toLowerCase() === 'hub invitation'
  );
}

/** User was already added to a group/hub — Open only, no accept/decline. */
export function isGroupMembershipAddedNotification(notification: NotificationItem): boolean {
  if (notification.type.toUpperCase() !== 'GROUP_INVITE') {
    return false;
  }

  const title = notification.title.trim().toLowerCase();
  if (title === 'group invitation') {
    return true;
  }

  return /added you to/i.test(notification.body);
}

export function findFriendRequestNotificationForPending(
  pending: PendingFriendItem,
  notifications: ReadonlyArray<NotificationItem>,
): NotificationItem | null {
  for (const notification of notifications) {
    if (!isFriendRequestNotification(notification)) {
      continue;
    }

    if (pending.userId && notification.actorUserId === pending.userId) {
      return notification;
    }

    const title = notification.title.trim().toLowerCase();
    if (title === 'friend request') {
      const bodyMatch = notification.body.match(/^(.+?)\s+sent you a friend request/i);
      if (bodyMatch && bodyMatch[1].trim().toLowerCase() === pending.title.trim().toLowerCase()) {
        return notification;
      }
    }
  }

  return null;
}

export function parseFriendRequestRespondConversationId(payload: unknown): string | null {
  const record = asRecord(payload);
  if (!record) {
    return null;
  }

  const request = asRecord(record.request);
  return (
    readString(request?.conversationId) ??
    readString(record.conversationId) ??
    readString(asRecord(record.data)?.conversationId) ??
    null
  );
}

export function isIncomingHubInviteNotification(notification: NotificationItem): boolean {
  if (isHubInviteNotification(notification) || isGroupInviteNotification(notification)) {
    return true;
  }

  if (notification.type.toUpperCase() === 'GROUP_INVITE') {
    return true;
  }

  const haystack = notificationHaystack(notification);
  if (haystack.includes('added you to') && (haystack.includes('hub') || haystack.includes('channel'))) {
    return true;
  }

  if (haystack.includes('invited you to join') && (haystack.includes('hub') || haystack.includes('channel'))) {
    return true;
  }

  return false;
}

export const HUB_INVITE_CHANNEL_RESPOND_PREFIX = 'channel:';

export function buildHubInviteChannelRespondId(channelId: string): string {
  return `${HUB_INVITE_CHANNEL_RESPOND_PREFIX}${channelId}`;
}

export function parseHubInviteChannelRespondId(respondId: string): string | null {
  if (!respondId.startsWith(HUB_INVITE_CHANNEL_RESPOND_PREFIX)) {
    return null;
  }

  const channelId = respondId.slice(HUB_INVITE_CHANNEL_RESPOND_PREFIX.length).trim();
  return channelId || null;
}

export function resolveHubInviteRespondId(
  notification: NotificationItem,
  hubInvites: ReadonlyArray<{ id: string; conversationId: string; channelId: string }>,
): string | null {
  const matched = findHubInviteForNotification(notification, hubInvites);
  const inviteId = matched?.id ?? notification.inviteId ?? null;

  if (inviteId) {
    return inviteId;
  }

  const channelId =
    notification.channelId ??
    notification.conversationId ??
    matched?.channelId ??
    matched?.conversationId ??
    null;

  if (channelId) {
    return buildHubInviteChannelRespondId(channelId);
  }

  return null;
}

export function findHubInviteForNotification(
  notification: NotificationItem,
  hubInvites: ReadonlyArray<{ id: string; conversationId: string; channelId: string }>,
): { id: string; conversationId: string; channelId: string } | undefined {
  const conversationId = notification.conversationId;

  if (!conversationId) {
    return undefined;
  }

  return hubInvites.find(
    (invite) => invite.conversationId === conversationId || invite.channelId === conversationId,
  );
}

export function notificationMatchesHubInviteTarget(
  notification: NotificationItem,
  target: {
    inviteId?: string | null;
    conversationId?: string | null;
    channelId?: string | null;
  },
  hubInvites: ReadonlyArray<{ id: string; conversationId: string; channelId: string }> = [],
): boolean {
  const inviteId = target.inviteId?.trim() || null;
  const conversationId = target.conversationId?.trim() || null;
  const channelId = target.channelId?.trim() || null;

  if (inviteId && notification.inviteId === inviteId) {
    return true;
  }

  if (
    hubInvites.length > 0 &&
    (isPendingHubInviteNotification(notification) ||
      isGroupInviteNotification(notification) ||
      isGroupMembershipAddedNotification(notification))
  ) {
    const matched = findHubInviteForNotification(notification, hubInvites);
    if (inviteId && matched?.id === inviteId) {
      return true;
    }
  }

  for (const ref of [conversationId, channelId]) {
    if (!ref) {
      continue;
    }

    if (notification.conversationId === ref || notification.channelId === ref) {
      return true;
    }
  }

  return false;
}

export function isCalendarInviteNotification(notification: NotificationItem): boolean {
  if (isHubInviteNotification(notification) || isGroupInviteNotification(notification)) {
    return false;
  }

  if (!notification.eventId) {
    return false;
  }

  const type = notification.type.toLowerCase();
  const haystack = notificationHaystack(notification);

  if (
    haystack.includes('reminder') ||
    type.includes('reminder') ||
    haystack.includes('event reminder') ||
    haystack.includes('upcoming event reminder')
  ) {
    return false;
  }

  if (
    (type.includes('invite') && (type.includes('calendar') || type.includes('event'))) ||
    haystack.includes('invited you') ||
    haystack.includes('event invite') ||
    haystack.includes('calendar invite') ||
    haystack.includes('meeting invite')
  ) {
    return true;
  }

  return false;
}

export function isCalendarRelatedNotification(notification: NotificationItem): boolean {
  if (isHubInviteNotification(notification) || isGroupInviteNotification(notification)) {
    return false;
  }

  if (notification.eventId) {
    return true;
  }

  const type = notification.type.toLowerCase();
  if (
    type.includes('calendar') ||
    type.includes('event') ||
    type.includes('reminder') ||
    (type.includes('invite') && (type.includes('calendar') || type.includes('event')))
  ) {
    return true;
  }

  const haystack = notificationHaystack(notification);
  return (
    haystack.includes('calendar') ||
    haystack.includes('/calendar') ||
    haystack.includes('event reminder') ||
    haystack.includes('scheduled event') ||
    haystack.includes('event invite') ||
    haystack.includes('upcoming event')
  );
}

export function isScheduledMessageNotification(notification: NotificationItem): boolean {
  if (notification.scheduledMessageId) {
    return true;
  }

  const type = notification.type.toLowerCase();
  return type.includes('scheduled') && type.includes('message');
}

export function resolveNotificationAction(
  notification: NotificationItem,
  conversations: import('./chat').ConversationItem[],
): NotificationAction {
  if (isHubInviteNotification(notification) || isGroupInviteNotification(notification)) {
    return {
      kind: 'hubs',
      channelId: notification.channelId ?? notification.conversationId,
      inviteId: notification.inviteId,
    };
  }

  if (isCalendarRelatedNotification(notification) && !isScheduledMessageNotification(notification)) {
    return { kind: 'calendar', eventId: notification.eventId };
  }

  const conversationId = resolveNotificationConversationId(notification, conversations);

  if (conversationId) {
    return {
      kind: 'chat',
      conversationId,
      messageId: notification.messageId,
    };
  }

  if (isScheduledMessageNotification(notification)) {
    return { kind: 'calendar', eventId: null };
  }

  return { kind: 'none' };
}

export function isNotificationClickable(
  notification: NotificationItem,
  conversations: import('./chat').ConversationItem[],
): boolean {
  return resolveNotificationAction(notification, conversations).kind !== 'none';
}

function resolveConversationIdFromReference(
  conversations: import('./chat').ConversationItem[],
  id: string | null | undefined,
): string | null {
  if (!id?.trim()) {
    return null;
  }

  const normalizedId = id.trim();

  const byPrimaryId = conversations.find((item) => item.id === normalizedId);

  if (byPrimaryId) {
    return byPrimaryId.id;
  }

  const byPeerUserId = conversations.find(
    (item) =>
      item.kind === 'direct' &&
      !item.isSelf &&
      item.peerUserId?.toLowerCase() === normalizedId.toLowerCase(),
  );

  if (byPeerUserId) {
    return byPeerUserId.id;
  }

  const byChannelId = conversations.find(
    (item) => item.channelId !== null && item.channelId === normalizedId,
  );

  if (byChannelId) {
    return byChannelId.id;
  }

  const byConversationAsChannelId = conversations.find(
    (item) => item.channelId !== null && item.id === normalizedId,
  );

  if (byConversationAsChannelId) {
    return byConversationAsChannelId.id;
  }

  return null;
}

export function resolveNotificationConversationId(
  notification: NotificationItem,
  conversations: import('./chat').ConversationItem[],
): string | null {
  if (notification.conversationId) {
    const resolved = resolveConversationIdFromReference(
      conversations,
      notification.conversationId,
    );

    if (resolved) {
      return resolved;
    }
  }

  if (notification.channelId) {
    const resolved = resolveConversationIdFromReference(conversations, notification.channelId);

    if (resolved) {
      return resolved;
    }
  }

  const title = notification.title.trim();

  if (title) {
    const exactDirectMatch = conversations.find(
      (conversation) =>
        conversation.kind === 'direct' &&
        conversation.title.trim().toLowerCase() === title.toLowerCase(),
    );

    if (exactDirectMatch) {
      return exactDirectMatch.id;
    }
  }

  return notification.conversationId ?? null;
}

export function normalizePendingFriends(payload: unknown): PendingFriendItem[] {
  return extractArray(payload, ['requests', 'pending', 'items', 'data'])
    .map(asRecord)
    .filter((item): item is Record<string, unknown> => item !== null)
    .map((record, index) => {
      const sender =
        asRecord(record.sender) ??
        asRecord(record.user) ??
        asRecord(record.fromUser) ??
        asRecord(record.requester) ??
        record;
      const name =
        readString(sender.name) ??
        readString(sender.displayName) ??
        readString(sender.username) ??
        'Someone';

      const requestId = readString(record.id) ?? readString(record.requestId) ?? '';
      const userId =
        readString(sender.id) ??
        readString(record.senderId) ??
        readString(record.requesterId) ??
        readString(record.userId) ??
        readString(record.fromUserId) ??
        '';

      return {
        id: requestId || userId || `friend-${index}`,
        requestId: requestId || userId || `friend-${index}`,
        userId,
        title: name,
        body: 'Sent you a friend request',
        createdAt: readString(record.createdAt) ?? readString(record.timestamp) ?? '',
      };
    })
    .filter((item) => Boolean(item.requestId.trim()) && Boolean(item.userId.trim()));
}

export function normalizeTeammates(payload: unknown): TeammateItem[] {
  return extractArray(payload, ['members', 'users', 'items', 'data'])
    .map(asRecord)
    .filter((item): item is Record<string, unknown> => item !== null)
    .map((record, index) => {
      const user = asRecord(record.user) ?? record;
      const name =
        readString(user.name) ??
        readString(user.displayName) ??
        readString(user.username) ??
        readString(record.name) ??
        readString(record.displayName) ??
        readString(record.username) ??
        'Teammate';

      return {
        id:
          readString(user.id) ??
          readString(record.userId) ??
          readString(record.id) ??
          `member-${index}`,
        name,
        username: readString(user.username) ?? readString(record.username) ?? '',
        avatarUrl: resolveAvatarUrl(user) ?? resolveAvatarUrl(record),
        initials: initialsFromName(name),
        statusMessage: readUserStatusMessage(record),
      };
    });
}

export function validateMessageDraft(content: string): { ok: true } | { ok: false; error: string } {
  if (content.length > 4000) {
    return { ok: false, error: 'Message must be 4000 characters or fewer.' };
  }

  return { ok: true };
}

export function validateScheduleMessageContent(
  content: string,
): { ok: true; content: string } | { ok: false; error: string } {
  const trimmed = content.trim();

  if (!trimmed) {
    return { ok: false, error: 'Scheduled messages must include text.' };
  }

  const draftValidation = validateMessageDraft(trimmed);
  if (!draftValidation.ok) {
    return draftValidation;
  }

  return { ok: true, content: trimmed };
}

export function buildCreatePollPayload(input: {
  question: string;
  options: string[];
  allowMultiple?: boolean;
  expiresAt?: string | null;
}): Record<string, unknown> {
  const options = input.options.map((option) => option.trim()).filter(Boolean);

  return {
    question: input.question.trim(),
    options,
    optionTexts: options,
    pollOptions: options.map((text) => ({ text, label: text })),
    allowMultiple: input.allowMultiple === true,
    ...(input.expiresAt ? { expiresAt: input.expiresAt } : {}),
  };
}

export function buildScheduleMessageBody(input: {
  content: string;
  scheduledAt: string;
  replyToId?: string | null;
  mentionUserIds?: string[];
}): Record<string, unknown> {
  const body: Record<string, unknown> = {
    content: input.content.trim(),
    type: 'TEXT',
    scheduledAt: input.scheduledAt,
  };

  if (input.replyToId) {
    body.replyToId = input.replyToId;
  }

  if (input.mentionUserIds && input.mentionUserIds.length > 0) {
    body.mentionUserIds = input.mentionUserIds;
  }

  return body;
}
