import {
  formatMessagePreview,
  isDeletedMessage,
  type MessageItem,
} from '../../shared/messages';

export function messageTextForSuggest(message: MessageItem): string {
  if (isDeletedMessage(message)) {
    return '';
  }

  const preview = formatMessagePreview(message).trim();
  if (preview) {
    return preview;
  }

  const primary = message.media[0];
  if (primary?.kind === 'gif') {
    return 'Sent a GIF';
  }
  if (primary?.kind === 'image' || primary?.kind === 'sticker') {
    return 'Sent an image';
  }
  if (primary?.kind === 'video') {
    return 'Sent a video';
  }
  if (primary?.name) {
    return `Sent a file: ${primary.name}`;
  }
  if (message.messageType?.toUpperCase() === 'VOICE' || message.messageType?.toUpperCase() === 'AUDIO') {
    return 'Sent a voice message';
  }

  return message.content.trim() || 'Sent a message';
}

export function findLastIncomingMessage(messages: MessageItem[]): MessageItem | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (isDeletedMessage(message)) {
      continue;
    }
    if (!message.isOwn) {
      return message;
    }
  }
  return null;
}

export function isLatestMessageFromSelf(messages: MessageItem[]): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (isDeletedMessage(message)) {
      continue;
    }
    return message.isOwn;
  }
  return false;
}

export function buildSuggestRepliesRecentContext(messages: MessageItem[], limit = 8): string {
  return messages
    .filter((message) => !isDeletedMessage(message))
    .slice(-limit)
    .map((message) => {
      const who = message.isOwn ? 'You' : message.senderName || 'User';
      return `${who}: ${messageTextForSuggest(message)}`;
    })
    .join('\n');
}