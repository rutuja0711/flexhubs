import { useEffect, useState } from 'react';
import type { MessageItem } from '../../../shared/messages';
import { loadMessageById } from '../../chatApi';
import type { ActivityListItem } from './inboxTypes';

export type ActivityReplyParentContext = {
  label: 'Replying to' | 'In thread';
  message: Pick<
    MessageItem,
    'id' | 'senderName' | 'content' | 'media' | 'messageType' | 'deletedForEveryone' | 'poll'
  >;
};

export type ActivityReplyContextState = {
  loading: boolean;
  replyMessage: MessageItem | null;
  parent: ActivityReplyParentContext | null;
  replyPreviewText: string | null;
};

function parentFromReplyMessage(message: MessageItem): ActivityReplyParentContext | null {
  if (message.replyToMessage) {
    return { label: 'Replying to', message: message.replyToMessage };
  }
  return null;
}

async function loadParentMessage(
  conversationId: string,
  message: MessageItem,
): Promise<ActivityReplyParentContext | null> {
  const stubParent = parentFromReplyMessage(message);
  if (stubParent) return stubParent;

  const parentId = message.replyToMessageId?.trim();
  if (parentId) {
    const result = await loadMessageById(conversationId, parentId);
    if (result.ok && result.data) {
      return { label: 'Replying to', message: result.data };
    }
  }

  const threadRootId = message.threadRootId?.trim();
  if (threadRootId && threadRootId !== message.id) {
    const result = await loadMessageById(conversationId, threadRootId);
    if (result.ok && result.data) {
      return { label: 'In thread', message: result.data };
    }
  }

  return null;
}

function shouldLoadReplyContext(item: ActivityListItem | null): boolean {
  const notification = item?.notification;
  if (!notification?.conversationId || !notification.messageId) return false;
  if (item!.kind === 'reply' || item!.kind === 'mention') return true;
  if (notification.type.toUpperCase() === 'REPLY') return true;
  const body = notification.body.toLowerCase();
  return body.includes('replied');
}

export function useActivityReplyContext(item: ActivityListItem | null): ActivityReplyContextState {
  const [loading, setLoading] = useState(false);
  const [replyMessage, setReplyMessage] = useState<MessageItem | null>(null);
  const [parent, setParent] = useState<ActivityReplyParentContext | null>(null);
  const [replyPreviewText, setReplyPreviewText] = useState<string | null>(null);

  useEffect(() => {
    if (!shouldLoadReplyContext(item)) {
      setLoading(false);
      setReplyMessage(null);
      setParent(null);
      setReplyPreviewText(null);
      return;
    }

    const notification = item!.notification!;
    const conversationId = notification.conversationId!;
    const messageId = notification.messageId!;

    let cancelled = false;
    setLoading(true);
    setReplyMessage(null);
    setParent(null);
    setReplyPreviewText(null);

    void (async () => {
      const messageResult = await loadMessageById(conversationId, messageId);
      if (cancelled) return;

      if (!messageResult.ok || !messageResult.data) {
        setLoading(false);
        return;
      }

      const message = messageResult.data;
      const parentContext = await loadParentMessage(conversationId, message);
      if (cancelled) return;

      const preview = message.content?.trim() || item!.body?.trim() || null;
      setReplyMessage(message);
      setParent(parentContext);
      setReplyPreviewText(preview);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [
    item?.id,
    item?.kind,
    item?.body,
    item?.notification?.conversationId,
    item?.notification?.messageId,
  ]);

  return { loading, replyMessage, parent, replyPreviewText };
}