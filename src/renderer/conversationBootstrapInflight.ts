import type { ApiResult } from '../shared/api';
import type { ConversationBootstrap } from '../shared/messages';

const inflight = new Map<string, Promise<ApiResult<ConversationBootstrap>>>();

export function dedupeConversationBootstrap(
  conversationId: string,
  loader: () => Promise<ApiResult<ConversationBootstrap>>,
): Promise<ApiResult<ConversationBootstrap>> {
  const existing = inflight.get(conversationId);
  if (existing) {
    return existing;
  }

  const pending = loader().finally(() => {
    if (inflight.get(conversationId) === pending) {
      inflight.delete(conversationId);
    }
  });

  inflight.set(conversationId, pending);
  return pending;
}