import { readEmbeddedSupabaseBuildConfig } from './supabaseEnv';
import { readUserStatusMessage, readUserStatusMessageUpdate } from './profile';
import {
  isDeletedMessage,
  normalizeMessage,
  parseMessageReactions,
  recordIndicatesDeletedForEveryone,
  type MessageItem,
  type MessageReaction,
} from './messages';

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

export function unwrapRealtimePayload(value: unknown): unknown {
  if (typeof value === 'string') {
    const trimmed = value.trim();

    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return value;
      }
    }
  }

  return value;
}

export type TypingUpdate = {
  userId: string;
  conversationId: string;
  username: string | null;
  isTyping: boolean;
};

export function buildConversationTypingChannel(conversationId: string): string {
  return `conversation:${conversationId}`;
}

export function isSameTypingUser(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const normalizedLeft = (left ?? '').trim().toLowerCase();
  const normalizedRight = (right ?? '').trim().toLowerCase();

  return Boolean(normalizedLeft && normalizedRight && normalizedLeft === normalizedRight);
}

export type RealtimeConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'unavailable';

export type RealtimeEvent = {
  type: string;
  payload: unknown;
  raw: unknown;
};

export type RealtimeStatusPayload = {
  enabled: boolean;
  mode: string | null;
  redis?: boolean;
};

export type PresenceItem = {
  userId: string;
  status: string;
  statusMessage: string;
  isOnline?: boolean | null;
};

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

function collectPresenceFromOnlineIdLists(record: Record<string, unknown>): PresenceItem[] {
  const items: PresenceItem[] = [];

  for (const key of ['onlineUserIds', 'onlineIds', 'onlineUsers'] as const) {
    const value = record[key];

    if (!Array.isArray(value)) {
      continue;
    }

    for (const entry of value) {
      if (typeof entry === 'string' && entry.trim()) {
        items.push({
          userId: entry.trim(),
          status: 'ONLINE',
          statusMessage: '',
        });
      }
    }
  }

  return items;
}

export function resolveLivePresenceStatusString(record: Record<string, unknown>): string | null {
  return readPresenceStatusValue(record);
}

function mergePresenceItems(items: PresenceItem[]): PresenceItem[] {
  const byUser = new Map<string, PresenceItem>();

  for (const item of items) {
    byUser.set(item.userId.trim(), item);
  }

  return [...byUser.values()];
}

function readPresenceStatusValue(record: Record<string, unknown>): string | null {
  const status =
    readString(record.presenceStatus) ??
    readString(record.presence) ??
    readString(record.onlineStatus) ??
    readString(record.state) ??
    readString(record.status);

  if (status) {
    return status;
  }

  const online = readBoolean(record.isOnline) ?? readBoolean(record.online);

  if (online === true) {
    return 'ONLINE';
  }

  if (online === false) {
    return 'OFFLINE';
  }

  return null;
}

function buildPresenceItem(
  userId: string,
  record: Record<string, unknown>,
  status: string,
): PresenceItem {
  return {
    userId,
    status,
    statusMessage: readUserStatusMessage(record),
    isOnline: readBoolean(record.isOnline) ?? readBoolean(record.online),
  };
}

function presenceEntryFromMapValue(
  userId: string,
  value: unknown,
): PresenceItem | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();

    if (!trimmed) {
      return null;
    }

    return buildPresenceItem(userId, { status: trimmed }, trimmed);
  }

  const entry = asRecord(value);

  if (!entry) {
    return null;
  }

  const status = readPresenceStatusValue(entry);

  if (!status) {
    return null;
  }

  return buildPresenceItem(userId, entry, status);
}

function presenceEntriesFromMapLike(mapLike: Record<string, unknown>): PresenceItem[] {
  return Object.entries(mapLike)
    .map(([userId, value]) => presenceEntryFromMapValue(userId, value))
    .filter((item): item is PresenceItem => item !== null);
}

export function normalizePresencePayload(payload: unknown): PresenceItem[] {
  if (Array.isArray(payload)) {
    return normalizePresencePayload({ items: payload });
  }

  const record = asRecord(payload);

  if (record) {
    const fromOnlineLists = collectPresenceFromOnlineIdLists(record);

    if (fromOnlineLists.length > 0) {
      return mergePresenceItems(fromOnlineLists);
    }

    const singleUserId =
      readString(record.userId) ??
      readString(asRecord(record.user)?.id) ??
      readString(asRecord(record.user)?.userId);
    const singleStatus = readPresenceStatusValue(record);

    if (singleUserId && singleStatus) {
      return [buildPresenceItem(singleUserId, record, singleStatus)];
    }

    if (Array.isArray(record.data)) {
      const nested = normalizePresencePayload(record.data);

      if (nested.length > 0) {
        return nested;
      }
    }

    const dataRecord = asRecord(record.data);

    if (dataRecord) {
      const nested = normalizePresencePayload(dataRecord);

      if (nested.length > 0) {
        return nested;
      }
    }

    for (const key of ['presence', 'users', 'statuses', 'results', 'presenceByUserId', 'presences'] as const) {
      const value = record[key];

      if (Array.isArray(value)) {
        const nested = normalizePresencePayload({ items: value });

        if (nested.length > 0) {
          return nested;
        }

        continue;
      }

      const mapLike = asRecord(value);

      if (mapLike) {
        const entries = presenceEntriesFromMapLike(mapLike);

        if (entries.length > 0) {
          return entries;
        }
      }
    }
  }

  return extractArray(payload, ['presence', 'users', 'items', 'data', 'results'])
    .map(asRecord)
    .filter((item): item is Record<string, unknown> => item !== null)
    .map((entry) => {
      const user = asRecord(entry.user) ?? entry;
      const userId =
        readString(entry.userId) ??
        readString(user.id) ??
        readString(user.userId) ??
        readString(entry.id) ??
        readString(entry._id) ??
        readString(user._id);

      const status =
        readPresenceStatusValue(entry) ??
        readPresenceStatusValue({
          presenceStatus: user.presenceStatus,
          presence: user.presence,
          isOnline: user.isOnline,
          online: user.online,
        });

      if (!userId || !status) {
        return null;
      }

      return buildPresenceItem(userId, { ...entry, ...user, status }, status);
    })
    .filter((item): item is PresenceItem => item !== null);
}

export function extractConversationMemberIds(conversation: Record<string, unknown> | null): string[] {
  if (!conversation) {
    return [];
  }

  const ids = new Set<string>();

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

      if (userId) {
        ids.add(userId);
      }
    }
  }

  return [...ids];
}

export function parseRealtimeEvent(data: unknown): RealtimeEvent {
  const record = asRecord(data);

  if (!record) {
    return { type: 'unknown', payload: data, raw: data };
  }

  const nestedEvent = asRecord(record.event);

  if (nestedEvent) {
    const channel = readString(record.channel) ?? '';
    let type = readString(nestedEvent.type) ?? 'unknown';

    if (channel.includes('typing') || type.toLowerCase().includes('typing')) {
      type = 'typing';
    }

    const payload = unwrapRealtimePayload(nestedEvent.payload ?? nestedEvent.data ?? nestedEvent);

    return { type, payload, raw: data };
  }

  const channel = readString(record.channel) ?? '';
  let type =
    readString(record.type) ??
    readString(record.event) ??
    readString(record.name) ??
    readString(record.action) ??
    'unknown';

  if (channel.includes('typing') || type.toLowerCase().includes('typing')) {
    type = 'typing';
  }

  const payload = unwrapRealtimePayload(record.payload ?? record.data ?? record);

  return { type, payload, raw: data };
}

export function normalizeRealtimeStatus(payload: unknown): RealtimeStatusPayload {
  const record = asRecord(payload);

  if (!record) {
    return { enabled: false, mode: null };
  }

  const mode =
    readString(record.realtime) ??
    readString(record.mode) ??
    readString(record.provider) ??
    readString(record.type);

  const enabled =
    record.redis === true ||
    record.enabled === true ||
    record.available === true ||
    record.connected === true ||
    String(record.status ?? '').toLowerCase() === 'ok' ||
    mode === 'redis';

  return {
    enabled,
    mode,
    redis: record.redis === true,
  };
}

function asRealtimeConfigRecord(payload: unknown): Record<string, unknown> | null {
  const record = asRecord(payload);

  if (!record) {
    return null;
  }

  const nested =
    asRecord(record.data) ??
    asRecord(record.config) ??
    asRecord(record.realtime) ??
    asRecord(record.supabase);

  if (nested) {
    return { ...nested, ...record };
  }

  return record;
}

export function extractRealtimeAccessToken(payload: unknown): string | null {
  if (typeof payload === 'string' && payload.trim()) {
    return payload.trim();
  }

  const record = asRealtimeConfigRecord(payload);

  if (!record) {
    return null;
  }

  return (
    readString(record.accessToken) ??
    readString(record.token) ??
    readString(record.realtimeToken) ??
    readString(record.jwt)
  );
}

export function extractRealtimeToken(payload: unknown): string | null {
  return extractRealtimeAccessToken(payload);
}

export type RealtimeClientConfig = {
  accessToken: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
};

function isSupabaseProjectUrl(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host.endsWith('.supabase.co') || host === 'supabase.co';
  } catch {
    return false;
  }
}

function readSupabaseUrlFromRealtimePayload(record: Record<string, unknown> | null): string | null {
  if (!record) {
    return null;
  }

  const explicit =
    readString(record.supabaseUrl) ??
    readString(record.projectUrl) ??
    readString(record.supabaseProjectUrl);

  if (explicit) {
    return explicit;
  }

  for (const key of ['url', 'realtimeUrl'] as const) {
    const candidate = readString(record[key]);

    if (candidate && isSupabaseProjectUrl(candidate)) {
      return candidate;
    }
  }

  const embedded = readEmbeddedSupabaseBuildConfig().supabaseUrl;
  return embedded || null;
}

function readSupabaseAnonKeyFromRealtimePayload(record: Record<string, unknown> | null): string | null {
  if (!record) {
    return null;
  }

  const explicit =
    readString(record.supabaseAnonKey) ??
    readString(record.anonKey) ??
    readString(record.publicKey) ??
    readString(record.apiKey) ??
    readString(record.supabaseKey);

  if (explicit) {
    return explicit;
  }

  const embedded = readEmbeddedSupabaseBuildConfig().supabaseAnonKey;
  return embedded || null;
}

export function extractRealtimeClientConfig(payload: unknown): RealtimeClientConfig | null {
  const accessToken = extractRealtimeAccessToken(payload);

  if (!accessToken) {
    return null;
  }

  const record = asRealtimeConfigRecord(payload);
  const supabaseUrl = readSupabaseUrlFromRealtimePayload(record);
  const supabaseAnonKey = readSupabaseAnonKeyFromRealtimePayload(record);

  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  return {
    accessToken,
    supabaseUrl,
    supabaseAnonKey,
  };
}

export function extractConversationId(payload: unknown): string | null {
  const record = asRecord(payload);

  if (!record) {
    return null;
  }

  const messageRecord = asRecord(record.message);

  const nestedNew = asRecord(record.new);
  const nestedOld = asRecord(record.old);
  const nestedData = asRecord(record.data);

  return (
    readString(record.conversationId) ??
    readString(record.conversation_id) ??
    readString(asRecord(record.conversation)?.id) ??
    readString(messageRecord?.conversationId) ??
    readString(messageRecord?.conversation_id) ??
    readString(nestedNew?.conversationId) ??
    readString(nestedNew?.conversation_id) ??
    readString(nestedOld?.conversationId) ??
    readString(nestedOld?.conversation_id) ??
    readString(nestedData?.conversationId) ??
    readString(nestedData?.conversation_id) ??
    readString(record.channelId) ??
    readString(record.channel_id) ??
    readString(record.chatId) ??
    readString(record.chat_id) ??
    readString(record.roomId) ??
    readString(record.room_id)
  );
}

function collectMessageRecordCandidates(payload: unknown): Record<string, unknown>[] {
  const unwrapped = unwrapRealtimePayload(payload);
  const record = asRecord(unwrapped);

  if (!record) {
    return [];
  }

  const nestedData = asRecord(record.data);
  const candidates = [
    asRecord(record.message),
    asRecord(record.record),
    asRecord(record.new),
    asRecord(nestedData?.message),
    asRecord(nestedData?.record),
    asRecord(nestedData?.new),
    nestedData,
    record,
  ].filter((value): value is Record<string, unknown> => Boolean(value));

  return candidates;
}

function messageRecordLooksComplete(candidate: Record<string, unknown>): boolean {
  const messageId =
    readString(candidate.messageId) ??
    readString(candidate.message_id) ??
    readString(candidate.id);

  if (!messageId) {
    return false;
  }

  return Boolean(
    readString(candidate.content) ||
      readString(candidate.text) ||
      readString(candidate.deletedForEveryoneAt) ||
      readString(candidate.deleted_for_everyone_at) ||
      candidate.deletedForEveryone === true ||
      candidate.deleted_for_everyone === true ||
      candidate.isDeletedForEveryone === true ||
      Array.isArray(candidate.reactions) ||
      readString(candidate.createdAt) ||
      readString(candidate.created_at) ||
      readString(candidate.sentAt) ||
      readString(candidate.sent_at),
  );
}

export function extractDeletedMessageId(
  payload: unknown,
  fallbackMessage?: MessageItem | null,
): string | null {
  if (fallbackMessage?.id) {
    return fallbackMessage.id;
  }

  for (const candidate of collectMessageRecordCandidates(payload)) {
    const nested = asRecord(candidate.message);
    const messageId =
      readString(candidate.messageId) ??
      readString(candidate.message_id) ??
      readString(nested?.id) ??
      readString(nested?.messageId) ??
      readString(candidate.id);

    if (messageId) {
      return messageId;
    }
  }

  return null;
}

export function extractConversationIdFromRealtime(rawEvent: unknown, payload: unknown): string | null {
  const fromPayload = extractConversationId(payload);

  if (fromPayload) {
    return fromPayload;
  }

  const rawRecord = asRecord(rawEvent);
  const channel = rawRecord ? readString(rawRecord.channel) : null;

  return extractConversationIdFromChannel(channel);
}

export function extractMessageFromRealtimePayload(payload: unknown): MessageItem | null {
  for (const candidate of collectMessageRecordCandidates(payload)) {
    const nestedMessage = asRecord(candidate.message);

    if (nestedMessage) {
      return normalizeMessage(nestedMessage, 0);
    }

    if (!messageRecordLooksComplete(candidate)) {
      continue;
    }

    const messageId =
      readString(candidate.messageId) ??
      readString(candidate.message_id) ??
      readString(candidate.id);

    if (!messageId) {
      continue;
    }

    return normalizeMessage({ ...candidate, id: messageId }, 0);
  }

  return null;
}

export type ReactionEventPatch = {
  messageId: string;
  message: MessageItem | null;
  reactions: MessageReaction[] | null;
  addedReaction: MessageReaction | null;
  removedReaction: { emoji: string; userId: string } | null;
};

export function isReactionEvent(type: string): boolean {
  return type.toLowerCase().includes('reaction');
}

function realtimePayloadIndicatesReaction(
  payload: unknown,
  fullMessage: MessageItem | null,
): boolean {
  const record = asRecord(unwrapRealtimePayload(payload));

  if (!record) {
    return Boolean(fullMessage?.reactions.length);
  }

  const eventHint = String(
    record.type ??
      record.eventType ??
      record.event_type ??
      record.event ??
      record.action ??
      '',
  ).toLowerCase();

  if (eventHint.includes('reaction')) {
    return true;
  }

  if (
    fullMessage?.editedAt &&
    !eventHint.includes('reaction') &&
    !readString(record.emoji) &&
    !readString(record.reaction)
  ) {
    return false;
  }

  if (eventHint.includes('edit') || eventHint.includes('updated') || eventHint.includes('update')) {
    if (
      !eventHint.includes('reaction') &&
      (fullMessage?.editedAt || readString(record.editedAt) || readString(record.edited_at))
    ) {
      return false;
    }
  }

  const row =
    asRecord(record.record) ?? asRecord(record.new) ?? asRecord(record.old) ?? record;

  if (
    readString(row.emoji) ||
    readString(row.reaction) ||
    readString(record.emoji) ||
    Array.isArray(record.reactions)
  ) {
    return true;
  }

  return Boolean(fullMessage?.reactions.length && eventHint.includes('reaction'));
}

export function extractReactionEvent(payload: unknown): ReactionEventPatch | null {
  const record = asRecord(payload);

  if (!record) {
    return null;
  }

  const message = extractMessageFromRealtimePayload(payload);

  if (message) {
    if (!realtimePayloadIndicatesReaction(payload, message)) {
      return null;
    }

    return {
      messageId: message.id,
      message,
      reactions: message.reactions.length > 0 ? message.reactions : null,
      addedReaction: null,
      removedReaction: null,
    };
  }

  const row =
    asRecord(record.record) ??
    asRecord(record.new) ??
    asRecord(record.old) ??
    record;

  const messageId =
    readString(row.messageId) ??
    readString(row.message_id) ??
    readString(asRecord(row.message)?.id) ??
    readString(row.id) ??
    readString(record.messageId) ??
    readString(record.message_id) ??
    readString(record.id);

  if (!messageId) {
    return null;
  }

  const user = asRecord(row.user) ?? asRecord(row.sender);
  const emoji = readString(row.emoji) ?? readString(row.reaction);
  const userId =
    readString(row.userId) ??
    readString(row.user_id) ??
    readString(row.senderId) ??
    readString(row.sender_id) ??
    readString(user?.id) ??
    readString(user?.userId);
  const username =
    readString(record.username) ??
    readString(user?.username) ??
    readString(user?.name) ??
    readString(user?.displayName) ??
    '';
  const action = String(record.action ?? record.event ?? record.type ?? '').toLowerCase();
  const removed =
    record.removed === true ||
    action.includes('remove') ||
    action.includes('delete') ||
    action.includes('unreact');

  if (Array.isArray(record.reactions)) {
    return {
      messageId,
      message: null,
      reactions: parseMessageReactions(record.reactions),
      addedReaction: null,
      removedReaction: null,
    };
  }

  if (removed && emoji && userId) {
    return {
      messageId,
      message: null,
      reactions: null,
      addedReaction: null,
      removedReaction: { emoji, userId },
    };
  }

  if (emoji && userId) {
    return {
      messageId,
      message: null,
      reactions: null,
      addedReaction: { emoji, userId, username },
      removedReaction: null,
    };
  }

  return null;
}

export function extractMessageUpdateFromRealtimePayload(payload: unknown): MessageItem | null {
  const existing = extractMessageFromRealtimePayload(payload);

  if (existing) {
    return existing;
  }

  const record = asRecord(unwrapRealtimePayload(payload));

  if (!record) {
    return null;
  }

  const row =
    asRecord(record.new) ??
    asRecord(record.record) ??
    asRecord(record.data) ??
    asRecord(asRecord(record.data)?.message) ??
    record;

  const messageId =
    readString(row.messageId) ??
    readString(row.message_id) ??
    readString(row.id) ??
    readString(record.messageId) ??
    readString(record.message_id);

  if (!messageId) {
    return null;
  }

  const content = readString(row.content) ?? readString(row.text);
  const editedAt = readString(row.editedAt) ?? readString(row.edited_at);
  const pinnedAt = readString(row.pinnedAt) ?? readString(row.pinned_at);

  const isEdited =
    row.isEdited === true ||
    row.is_edited === true ||
    record.isEdited === true ||
    Boolean(editedAt);

  if (!content && !editedAt && !pinnedAt && row.media === undefined && !isEdited) {
    return null;
  }

  return normalizeMessage(
    {
      ...row,
      id: messageId,
      ...(content ? { content } : {}),
      ...(editedAt ? { editedAt, edited_at: editedAt } : {}),
      ...(pinnedAt ? { pinnedAt, pinned_at: pinnedAt } : {}),
    },
    0,
  );
}

export function isNewMessageEvent(type: string, payload?: unknown): boolean {
  if (isMessageDeleteEvent(type, payload) || resolveRealtimeMessageDeletion(type, payload)) {
    return false;
  }

  const normalized = type.toLowerCase();

  if (
    normalized === 'message' ||
    normalized === 'message.created' ||
    normalized === 'message.new' ||
    normalized === 'message_created' ||
    normalized === 'new_message' ||
    normalized === 'newmessage'
  ) {
    return true;
  }

  return (
    normalized.includes('message') &&
    (normalized.includes('new') ||
      normalized.includes('create') ||
      normalized.includes('created') ||
      normalized.includes('sent') ||
      normalized.includes('insert') ||
      normalized.includes('received'))
  );
}

export function isMessageEditRealtimeEvent(type: string, payload?: unknown): boolean {
  const normalized = type.toLowerCase();

  if (normalized.includes('edit') && !normalized.includes('reaction')) {
    return true;
  }

  const record = asRecord(unwrapRealtimePayload(payload));

  if (!record) {
    return false;
  }

  const row =
    asRecord(record.new) ??
    asRecord(record.record) ??
    asRecord(record.data) ??
    record;

  if (
    readString(row.editedAt) ??
    readString(row.edited_at) ??
    readString(record.editedAt) ??
    readString(record.edited_at)
  ) {
    return true;
  }

  return row.isEdited === true || row.is_edited === true || record.isEdited === true;
}

export function extractEditMessageIdFromRealtime(payload: unknown): string | null {
  const record = asRecord(unwrapRealtimePayload(payload));

  if (!record) {
    return null;
  }

  const row =
    asRecord(record.new) ??
    asRecord(record.record) ??
    asRecord(record.data) ??
    record;

  return (
    readString(row.messageId) ??
    readString(row.message_id) ??
    readString(row.id) ??
    readString(record.messageId) ??
    readString(record.message_id) ??
    readString(asRecord(row.message)?.id)
  );
}

export function isMessageUpdateEvent(type: string, payload?: unknown): boolean {
  if (isMessageDeleteEvent(type, payload) || resolveRealtimeMessageDeletion(type, payload)) {
    return false;
  }

  const normalized = type.toLowerCase();

  if (
    normalized.includes('message') &&
    (normalized.includes('update') ||
      normalized.includes('edit') ||
      normalized.includes('reaction') ||
      normalized.includes('pin'))
  ) {
    return true;
  }

  if (normalized === 'update' || normalized === 'updated') {
    const record = asRecord(unwrapRealtimePayload(payload));
    const table = readString(record?.table)?.toLowerCase();

    if (table && table.includes('message')) {
      return true;
    }

    return collectMessageRecordCandidates(payload).some((candidate) =>
      messageRecordLooksComplete(candidate),
    );
  }

  return false;
}

function messageTableDeleteUpdate(record: Record<string, unknown>): boolean {
  const table = readString(record.table)?.toLowerCase() ?? '';

  if (table && !table.includes('message')) {
    return false;
  }

  const rows = [
    asRecord(record.new),
    asRecord(record.record),
    asRecord(record.message),
    record,
  ].filter((value): value is Record<string, unknown> => Boolean(value));

  return rows.some((row) => recordIndicatesDeletedForEveryone(row));
}

export function isMessageDeleteEvent(type: string, payload?: unknown): boolean {
  const normalized = type.toLowerCase();

  if (
    (normalized.includes('message') && normalized.includes('delete')) ||
    (normalized.includes('message') && normalized.includes('deleted'))
  ) {
    return true;
  }

  if (normalized === 'delete' || normalized === 'deleted') {
    return Boolean(extractDeletedMessageId(payload ?? null, null));
  }

  const record = asRecord(unwrapRealtimePayload(payload));
  const action = String(record?.action ?? record?.event ?? record?.type ?? '').toLowerCase();

  if (action.includes('delete') && extractDeletedMessageId(payload ?? null, null)) {
    return true;
  }

  if (record && messageTableDeleteUpdate(record)) {
    return true;
  }

  if (
    (normalized.includes('update') || normalized.includes('updated')) &&
    record &&
    messageTableDeleteUpdate(record)
  ) {
    return true;
  }

  return false;
}

export function resolveRealtimeMessageDeletion(
  type: string,
  payload: unknown,
  incomingMessage?: MessageItem | null,
): { messageId: string; scope: 'me' | 'everyone' } | null {
  const incoming = incomingMessage ?? extractMessageFromRealtimePayload(payload);

  if (incoming && isDeletedMessage(incoming)) {
    return {
      messageId: incoming.id,
      scope: 'everyone',
    };
  }

  const record = asRecord(unwrapRealtimePayload(payload));

  if (record && messageTableDeleteUpdate(record)) {
    const messageId = extractDeletedMessageId(payload, incoming);

    if (messageId) {
      return {
        messageId,
        scope: extractMessageDeleteScope(payload) ?? 'everyone',
      };
    }
  }

  if (isMessageDeleteEvent(type, payload)) {
    const messageId = extractDeletedMessageId(payload, incoming);

    if (messageId) {
      return {
        messageId,
        scope: extractMessageDeleteScope(payload) ?? 'everyone',
      };
    }
  }

  return null;
}

export function extractMessageDeleteScope(payload: unknown): 'me' | 'everyone' | null {
  const record = asRecord(payload);

  if (!record) {
    return null;
  }

  const scope = readString(record.scope)?.toLowerCase();

  if (scope === 'everyone' || scope === 'me') {
    return scope;
  }

  const messageRecord = asRecord(record.message);

  if (messageRecord) {
    if (
      readString(messageRecord.deletedForEveryoneAt) ||
      messageRecord.deletedForEveryone === true ||
      messageRecord.isDeletedForEveryone === true
    ) {
      return 'everyone';
    }
  }

  if (
    readString(record.deletedForEveryoneAt) ||
    record.deletedForEveryone === true ||
    record.isDeletedForEveryone === true
  ) {
    return 'everyone';
  }

  return null;
}

export function isConversationUpdateEvent(type: string): boolean {
  const normalized = type.toLowerCase();

  if (normalized.includes('typing')) {
    return false;
  }

  return normalized.includes('conversation') || normalized.includes('chat');
}

export function isUnreadUpdateEvent(type: string): boolean {
  const normalized = type.toLowerCase();

  return normalized.includes('unread') || normalized.includes('notification');
}

export function isMessageReadEvent(type: string): boolean {
  const normalized = type.toLowerCase().replace(/_/g, ':');

  if (normalized === 'read') {
    return true;
  }

  return normalized === 'message:read' || normalized === 'message.read';
}

export function extractMessageReadPayload(
  payload: unknown,
): { conversationId: string; userId: string; messageIds: string[] } | null {
  const record = asRecord(unwrapRealtimePayload(payload));

  if (!record) {
    return null;
  }

  const conversationId =
    readString(record.conversationId) ?? readString(record.chatId) ?? readString(record.channelId);

  const userId =
    readString(record.userId) ?? readString(record.readerId) ?? readString(record.readByUserId);

  const rawIds =
    record.messageIds ??
    record.message_ids ??
    record.ids ??
    (record.messageId ? [record.messageId] : null);

  const messageIds = Array.isArray(rawIds)
    ? rawIds
        .map((id) => readString(id))
        .filter((id): id is string => Boolean(id))
    : [];

  if (!conversationId || !userId) {
    return null;
  }

  return { conversationId, userId, messageIds };
}

/** Read/unread badge sync — messageIds may be empty when clearing stale sidebar counts. */
export function extractMessageReadSyncPayload(
  payload: unknown,
): { conversationId: string; userId: string; messageIds: string[] } | null {
  const record = asRecord(unwrapRealtimePayload(payload));

  if (!record) {
    return null;
  }

  const conversationId =
    readString(record.conversationId) ?? readString(record.chatId) ?? readString(record.channelId);

  const userId =
    readString(record.userId) ?? readString(record.readerId) ?? readString(record.readByUserId);

  if (!conversationId || !userId) {
    return null;
  }

  const rawIds =
    record.messageIds ??
    record.message_ids ??
    record.ids ??
    (record.messageId ? [record.messageId] : null);

  const messageIds = Array.isArray(rawIds)
    ? rawIds
        .map((id) => readString(id))
        .filter((id): id is string => Boolean(id))
    : [];

  return { conversationId, userId, messageIds };
}

export function isCacheInvalidateEvent(type: string): boolean {
  const normalized = type.toLowerCase().replace(/_/g, ':');
  return normalized === 'cache:invalidate' || normalized.includes('cache') && normalized.includes('invalidate');
}

export function isPresenceEvent(type: string): boolean {
  const normalized = type.toLowerCase();

  return (
    normalized === 'presence' ||
    normalized.includes('presence') ||
    normalized === 'status' ||
    normalized === 'user_status' ||
    normalized === 'user:status'
  );
}

export function extractPresenceUpdate(
  payload: unknown,
): { userId: string; status: string; statusMessage?: string } | null {
  const record = asRecord(unwrapRealtimePayload(payload));

  if (!record) {
    return null;
  }

  const inner = asRecord(record.payload) ?? asRecord(record.data) ?? record;
  const nested = asRecord(inner.presence) ?? asRecord(inner.user) ?? asRecord(record.presence) ?? asRecord(record.user);
  const userId =
    readString(inner.userId) ??
    readString(record.userId) ??
    readString(nested?.id) ??
    readString(nested?.userId) ??
    readString(record.id);
  const status =
    resolveLivePresenceStatusString(inner) ??
    resolveLivePresenceStatusString(record) ??
    (nested ? resolveLivePresenceStatusString(nested) : null);

  const statusMessage =
    readUserStatusMessageUpdate(inner) ??
    readUserStatusMessageUpdate(record) ??
    readUserStatusMessageUpdate(nested ?? {});

  if (!userId || (!status && statusMessage === undefined)) {
    return null;
  }

  return {
    userId,
    status: status ?? '',
    ...(statusMessage !== undefined ? { statusMessage } : {}),
  };
}

export function isTypingEvent(type: string): boolean {
  const normalized = type.toLowerCase();

  return normalized === 'typing' || normalized.includes('typing');
}

export function extractConversationIdFromChannel(channel: string | null): string | null {
  if (!channel) {
    return null;
  }

  const normalized = channel.trim();

  const conversationMatch = normalized.match(/conversation[:/][^:/]+/i);

  if (conversationMatch) {
    const id = conversationMatch[0].split(/[:/]/).slice(1).join(':').split(':')[0];
    return id && id.length > 4 ? id : null;
  }

  const typingMatch = normalized.match(/typing[:/][^:/]+/i);

  if (typingMatch) {
    const id = typingMatch[0].split(/[:/]/).slice(1).join(':').split(':')[0];
    return id && id.length > 4 ? id : null;
  }

  const parts = normalized.split(':').filter(Boolean);

  for (const part of parts) {
    if (part.length > 8 && /^c[a-z0-9-]+$/i.test(part)) {
      return part;
    }
  }

  const last = parts[parts.length - 1];

  if (last && last.length > 12 && /^c[a-z0-9-]+$/i.test(last)) {
    return last;
  }

  return null;
}

export function isTypingChannelEvent(rawEvent: unknown): boolean {
  const record = asRecord(rawEvent);

  if (!record) {
    return false;
  }

  const channel = readString(record.channel);

  return Boolean(channel?.includes('typing'));
}

function readTypingEventType(rawEvent: unknown, record: Record<string, unknown>): string {
  const rawRecord = asRecord(rawEvent);

  return (
    readString(record.eventType) ??
    readString(record.event_type) ??
    readString(rawRecord?.eventType) ??
    readString(rawRecord?.event_type) ??
    readString(rawRecord?.type) ??
    ''
  ).toLowerCase();
}

function extractPostgresTypingUpdate(
  record: Record<string, unknown>,
  rawEvent: unknown,
  fallbackConversationId?: string | null,
): TypingUpdate | null {
  const table =
    readString(record.table) ??
    readString(asRecord(rawEvent)?.table);

  if (!table || !/typing/i.test(table)) {
    return null;
  }

  const row =
    asRecord(record.record) ??
    asRecord(record.new) ??
    asRecord(record.old) ??
    record;
  const eventType = readTypingEventType(rawEvent, record);
  const conversationId =
    readString(row.conversation_id) ??
    readString(row.conversationId) ??
    readString(row.channel_id) ??
    readString(row.channelId) ??
    fallbackConversationId ??
    null;
  const userId =
    readString(row.user_id) ??
    readString(row.userId) ??
    readString(row.sender_id) ??
    readString(row.senderId) ??
    readString(asRecord(row.user)?.id);
  const username =
    readString(row.username) ??
    readString(asRecord(row.user)?.name) ??
    readString(asRecord(row.user)?.username) ??
    readString(row.displayName);

  if (!conversationId || (!userId && !username)) {
    return null;
  }

  const explicitTyping =
    readBoolean(row.isTyping) ??
    readBoolean(row.is_typing) ??
    readBoolean(row.typing);

  const isTyping =
    explicitTyping ??
    (eventType.includes('delete') || eventType.includes('remove') || eventType.includes('stop')
      ? false
      : true);

  return {
    userId: userId ?? username ?? 'unknown',
    conversationId,
    username,
    isTyping,
  };
}

export function extractTypingUpdate(
  payload: unknown,
  fallbackConversationId?: string | null,
  rawEvent?: unknown,
): TypingUpdate | null {
  const unwrappedPayload = unwrapRealtimePayload(payload);
  const rawRecord = asRecord(rawEvent);
  const nestedEvent = asRecord(rawRecord?.event);
  const record =
    asRecord(unwrappedPayload) ??
    asRecord(unwrapRealtimePayload(rawRecord?.payload)) ??
    asRecord(unwrapRealtimePayload(rawRecord?.data)) ??
    nestedEvent ??
    rawRecord;

  if (!record) {
    return null;
  }

  const postgresUpdate = extractPostgresTypingUpdate(record, rawEvent, fallbackConversationId);

  if (postgresUpdate) {
    return postgresUpdate;
  }

  const typingRecord = asRecord(record.typing);
  const user =
    asRecord(record.user) ??
    asRecord(record.sender) ??
    asRecord(nestedEvent?.user) ??
    asRecord(typingRecord?.user);
  const userId =
    readString(record.userId) ??
    readString(record.user_id) ??
    readString(record.senderId) ??
    readString(record.sender_id) ??
    readString(record.id) ??
    readString(user?.id) ??
    readString(user?.userId) ??
    readString(typingRecord?.userId) ??
    readString(typingRecord?.user_id) ??
    readString(rawRecord?.userId) ??
    readString(rawRecord?.user_id);

  const channelConversationId = extractConversationIdFromChannel(
    rawRecord ? readString(rawRecord.channel) : null,
  );

  const conversationId =
    readString(record.conversationId) ??
    readString(record.conversation_id) ??
    readString(record.channelId) ??
    readString(record.channel_id) ??
    readString(record.chatId) ??
    readString(record.chat_id) ??
    readString(typingRecord?.conversationId) ??
    readString(typingRecord?.conversation_id) ??
    readString(rawRecord?.conversationId) ??
    readString(rawRecord?.conversation_id) ??
    channelConversationId ??
    fallbackConversationId ??
    null;

  if (!conversationId) {
    return null;
  }

  const username =
    readString(record.username) ??
    readString(user?.username) ??
    readString(user?.name) ??
    readString(record.name) ??
    readString(record.displayName) ??
    readString(record.display_name) ??
    readString(typingRecord?.username) ??
    readString(typingRecord?.name);

  if (!userId && !username) {
    return null;
  }

  const action = readString(record.action) ?? readString(record.state) ?? readString(record.event);
  const explicitTyping =
    readBoolean(record.isTyping) ??
    readBoolean(record.is_typing) ??
    (typeof record.typing === 'boolean' ? record.typing : null) ??
    readBoolean(typingRecord?.isTyping) ??
    readBoolean(typingRecord?.is_typing);
  const isTyping =
    explicitTyping ??
    (action === 'start' ||
    action === 'typing' ||
    action === 'typing_start' ||
    action === 'typing:start'
      ? true
      : action === 'stop' ||
          action === 'stopped' ||
          action === 'typing_stop' ||
          action === 'typing:stop'
        ? false
        : readTypingEventType(rawEvent, record).includes('stop') ||
            readTypingEventType(rawEvent, record).includes('delete')
          ? false
          : true);

  return {
    userId: userId ?? username ?? 'unknown',
    conversationId,
    username,
    isTyping,
  };
}

/** Status copy without trailing ellipsis (UI renders animated dots). */
export function buildTypingIndicatorPhrase(names: string[]): string {
  const unique = [...new Set(names.map((name) => name.trim()).filter(Boolean))];

  if (unique.length === 0) {
    return '';
  }

  if (unique.length === 1) {
    return `${unique[0]} is typing`;
  }

  if (unique.length === 2) {
    return `${unique[0]} and ${unique[1]} are typing`;
  }

  if (unique.length === 3) {
    return `${unique[0]}, ${unique[1]} and ${unique[2]} are typing`;
  }

  const others = unique.length - 2;
  const otherLabel = others === 1 ? '1 other' : `${others} others`;
  return `${unique[0]}, ${unique[1]} and ${otherLabel} are typing`;
}

export function formatTypingIndicatorLabel(names: string[]): string {
  const phrase = buildTypingIndicatorPhrase(names);
  return phrase ? `${phrase}...` : '';
}
