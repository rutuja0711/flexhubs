import { validateSearchQuery } from './chat';
import { decoratePreviewText } from './messages';
import { resolveAvatarUrl } from './profile';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  return value as Record<string, unknown>;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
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

function initialsFromName(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  return name.slice(0, 2).toUpperCase();
}

export type SearchPerson = {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  initials: string;
  status: string | null;
  role?: string;
  organizationName?: string;
};

export type SearchChat = {
  id: string;
  title: string;
  subtitle: string;
  description?: string;
  membersCount?: number;
  kind: 'direct' | 'hub';
};

export type GlobalSearchMessageHit = {
  messageId: string;
  conversationId: string;
  content: string;
  senderName: string;
  createdAt: string;
  type: string;
  fileName: string | null;
  fileUrl: string | null;
  conversationTitle: string;
};

export type GlobalSearchResult = {
  people: SearchPerson[];
  chats: SearchChat[];
  messages: GlobalSearchMessageHit[];
};

export type MessageSearchHit = {
  messageId: string;
  content: string;
  highlight: string;
  senderName: string;
  createdAt: string;
};

export type MessageSearchResult = {
  hits: MessageSearchHit[];
  count: number;
};

function normalizePerson(record: Record<string, unknown>, index: number): SearchPerson {
  const name =
    readString(record.name) ??
    readString(record.displayName) ??
    readString(record.username) ??
    'User';

  const organizationRole = asRecord(record.organizationRole);

  return {
    id: readString(record.id) ?? readString(record.userId) ?? `user-${index}`,
    name,
    username: readString(record.username) ?? '',
    avatarUrl: resolveAvatarUrl(record),
    initials: initialsFromName(name),
    status: readString(record.status) ?? readString(record.presence),
    role:
      readString(record.role) ??
      readString(organizationRole?.name) ??
      undefined,
    organizationName:
      readString(asRecord(record.organization)?.name) ??
      readString(record.organizationName) ??
      undefined,
  };
}

function normalizeSearchChat(record: Record<string, unknown>, index: number): SearchChat {
  const type = String(record.type ?? record.kind ?? '').toUpperCase();
  const title =
    readString(record.name) ??
    readString(record.title) ??
    readString(record.displayName) ??
    'Chat';

  const members = Array.isArray(record.members) ? record.members : [];
  const lastMessage = asRecord(record.lastMessage);
  const previewFromLast =
    lastMessage != null
      ? readString(lastMessage.content) ?? readString(lastMessage.text)
      : null;

  const isHub =
    record.isChannel === true ||
    record.isHub === true ||
    type.includes('HUB') ||
    type.includes('CHANNEL');

  return {
    id: readString(record.id) ?? readString(record.conversationId) ?? `chat-${index}`,
    title,
    subtitle: decoratePreviewText(
      readString(record.preview) ??
        readString(record.lastMessagePreview) ??
        previewFromLast ??
        readString(record.subtitle) ??
        readString(record.description) ??
        '',
    ),
    description: readString(record.description) ?? undefined,
    membersCount: members.length > 0 ? members.length : undefined,
    kind: isHub ? 'hub' : 'direct',
  };
}

function normalizeGlobalSearchMessage(
  record: Record<string, unknown>,
  index: number,
  conversationTitleById: Map<string, string>,
): GlobalSearchMessageHit {
  const sender = asRecord(record.sender) ?? asRecord(record.user);
  const conversationId =
    readString(record.conversationId) ??
    readString(asRecord(record.conversation)?.id) ??
    '';

  const content =
    readString(record.content) ??
    readString(record.text) ??
    readString(record.body) ??
    '';

  return {
    messageId: readString(record.id) ?? readString(record.messageId) ?? `hit-${index}`,
    conversationId,
    content,
    senderName:
      readString(record.senderName) ??
      readString(sender?.username) ??
      readString(sender?.name) ??
      readString(sender?.displayName) ??
      'Unknown',
    createdAt: readString(record.createdAt) ?? readString(record.timestamp) ?? '',
    type: readString(record.type) ?? 'TEXT',
    fileName: readString(record.fileName),
    fileUrl: readString(record.fileUrl),
    conversationTitle:
      conversationTitleById.get(conversationId) ??
      readString(asRecord(record.conversation)?.name) ??
      'Chat',
  };
}

export function isGlobalSearchFileHit(message: GlobalSearchMessageHit): boolean {
  const type = message.type.toUpperCase();
  if (type === 'FILE' || type === 'DOCUMENT' || type === 'IMAGE' || type === 'GIF' || type === 'VOICE') {
    return true;
  }
  return Boolean(message.fileName?.trim() || message.fileUrl?.trim());
}

export function messageSearchPreview(message: GlobalSearchMessageHit): string {
  if (message.content.trim() && message.type.toUpperCase() === 'TEXT') {
    return message.content.trim();
  }
  if (message.fileName?.trim()) {
    return message.fileName.trim();
  }
  if (message.content.trim()) {
    return message.content.trim();
  }
  return message.type;
}

export function normalizeGlobalSearch(payload: unknown): GlobalSearchResult {
  const record = asRecord(payload);

  const people = extractArray(payload, ['people', 'users', 'members']).length
    ? extractArray(payload, ['people', 'users', 'members'])
    : extractArray(record?.people, ['items', 'data']);

  const chats = extractArray(payload, ['chats', 'conversations', 'channels']).length
    ? extractArray(payload, ['chats', 'conversations', 'channels'])
    : extractArray(record?.conversations, ['items', 'data']);

  const normalizedChats = chats
    .map(asRecord)
    .filter((item): item is Record<string, unknown> => item !== null)
    .map(normalizeSearchChat);

  const conversationTitleById = new Map(
    normalizedChats.map((chat) => [chat.id, chat.title] as const),
  );

  const messages = extractArray(payload, ['messages']).length
    ? extractArray(payload, ['messages'])
    : extractArray(record?.messages, ['items', 'data']);

  return {
    people: people
      .map(asRecord)
      .filter((item): item is Record<string, unknown> => item !== null)
      .map(normalizePerson),
    chats: normalizedChats,
    messages: messages
      .map(asRecord)
      .filter((item): item is Record<string, unknown> => item !== null)
      .map((item, index) => normalizeGlobalSearchMessage(item, index, conversationTitleById)),
  };
}

export function normalizeUserSearch(payload: unknown): SearchPerson[] {
  return extractArray(payload, ['users', 'people', 'results', 'data', 'items'])
    .map(asRecord)
    .filter((item): item is Record<string, unknown> => item !== null)
    .map(normalizePerson);
}

export function normalizeMessageSearch(payload: unknown): MessageSearchResult {
  const record = asRecord(payload);
  const items = extractArray(payload, ['messages', 'results', 'hits', 'items', 'data']);

  const hits = items
    .map(asRecord)
    .filter((item): item is Record<string, unknown> => item !== null)
    .map((item, index) => {
      const content =
        readString(item.content) ??
        readString(item.text) ??
        readString(item.body) ??
        '';

      const sender = asRecord(item.sender) ?? asRecord(item.user);

      return {
        messageId: readString(item.id) ?? readString(item.messageId) ?? `hit-${index}`,
        content,
        highlight: readString(item.highlight) ?? readString(item.snippet) ?? content,
        senderName:
          readString(item.senderName) ??
          (sender ? readString(sender.name) ?? readString(sender.displayName) : null) ??
          'Unknown',
        createdAt: readString(item.createdAt) ?? readString(item.timestamp) ?? '',
      };
    });

  const count =
    typeof record?.count === 'number'
      ? record.count
      : typeof record?.total === 'number'
        ? record.total
        : hits.length;

  return { hits, count };
}

export function validateSearchInput(query: string): { ok: true; value: string } | { ok: false; error: string } {
  const base = validateSearchQuery(query);

  if (!base.ok) {
    return base;
  }

  if (base.value.length > 0 && base.value.length < 2) {
    return { ok: false, error: 'Enter at least 2 characters to search.' };
  }

  return base;
}
