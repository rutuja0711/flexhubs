import { useCallback, useEffect, useRef, useState } from 'react';
import type { MessageItem } from '../../shared/messages';
import { suggestReplies } from '../extrasApi';
import {
  buildSuggestRepliesRecentContext,
  findLastIncomingMessage,
  isLatestMessageFromSelf,
  messageTextForSuggest,
} from '../chat/flexAiSuggest';

type Options = {
  conversationId: string | null | undefined;
  messages: MessageItem[];
  enabled: boolean;
};

export function useFlexAiSuggestedReplies({
  conversationId,
  messages,
  enabled,
}: Options) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const fetchKeyRef = useRef('');
  const requestGenRef = useRef(0);

  const lastIncoming = findLastIncomingMessage(messages);
  const latestIsSelf = isLatestMessageFromSelf(messages);
  const recentContext = buildSuggestRepliesRecentContext(messages);

  const load = useCallback(
    async (force: boolean, gen: number) => {
      if (!enabled || !conversationId || !lastIncoming || latestIsSelf) {
        if (gen === requestGenRef.current) {
          setSuggestions([]);
        }
        return;
      }

      const messageContent = messageTextForSuggest(lastIncoming);
      if (!messageContent) {
        if (gen === requestGenRef.current) {
          setSuggestions([]);
        }
        return;
      }

      const senderName = lastIncoming.senderName || 'Them';
      const fetchKey = `${conversationId}:${lastIncoming.id}:${messageContent}`;
      if (!force && fetchKey === fetchKeyRef.current) {
        return;
      }

      if (force) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const result = await suggestReplies({
          messageContent,
          senderName,
          context: recentContext.trim() || undefined,
        });
        if (gen !== requestGenRef.current) {
          return;
        }
        if (!result.ok) {
          setSuggestions([]);
          if (result.status !== 503) {
            console.warn('[useFlexAiSuggestedReplies]', result.error);
          }
          return;
        }
        const list = (result.data.suggestions ?? [])
          .filter((item) => item.trim())
          .slice(0, 3);
        setSuggestions(list);
        fetchKeyRef.current = fetchKey;
      } catch {
        if (gen === requestGenRef.current) {
          setSuggestions([]);
        }
      } finally {
        if (gen === requestGenRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [conversationId, enabled, lastIncoming, latestIsSelf, recentContext],
  );

  useEffect(() => {
    if (!enabled || !conversationId || latestIsSelf) {
      requestGenRef.current += 1;
      setSuggestions([]);
      fetchKeyRef.current = '';
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const gen = ++requestGenRef.current;
    const timer = window.setTimeout(() => {
      void load(false, gen);
    }, 400);

    return () => {
      window.clearTimeout(timer);
    };
  }, [conversationId, enabled, lastIncoming?.id, latestIsSelf, load]);

  const refresh = useCallback(() => {
    if (loading || refreshing) {
      return;
    }
    fetchKeyRef.current = '';
    const gen = requestGenRef.current;
    void load(true, gen);
  }, [load, loading, refreshing]);

  return {
    suggestions,
    loading,
    refreshing,
    refresh,
    hasTarget: Boolean(lastIncoming) && !latestIsSelf,
    lastIncomingMessageId: lastIncoming?.id ?? null,
  };
}