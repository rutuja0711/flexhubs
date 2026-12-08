import { FiRefreshCw } from 'react-icons/fi';
import { EnhanceSparkleIcon } from './ChatIcons';

type QuickReplySuggestionsProps = {
  suggestions: string[];
  onSelect: (text: string) => void;
  className?: string;
  loading?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  sendingText?: string | null;
  sendDisabled?: boolean;
};

export function QuickReplySuggestions({
  suggestions,
  onSelect,
  className = '',
  loading = false,
  refreshing = false,
  onRefresh,
  sendingText = null,
  sendDisabled = false,
}: QuickReplySuggestionsProps) {
  const showBar = loading || suggestions.length > 0 || onRefresh;
  if (!showBar) {
    return null;
  }

  const slots =
    loading && suggestions.length === 0
      ? (['', '', ''] as const)
      : suggestions;

  return (
    <div
      className={`message-ai-reply-suggestions flex max-w-full flex-nowrap items-center justify-end gap-2 overflow-x-auto pb-0.5 [scrollbar-width:thin] ${className}`}
      role="group"
      aria-label="Suggested replies"
    >
      {slots.map((text, index) => {
        const isSending = Boolean(text && sendingText && sendingText === text);
        const isSkeleton = loading && !text;

        return (
          <button
            key={`${index}-${text || 'slot'}`}
            type="button"
            disabled={!text || sendDisabled || isSkeleton || Boolean(sendingText)}
            title={text || undefined}
            onClick={() => text && onSelect(text)}
            className={`message-ai-reply-chip inline-flex max-w-[min(11rem,34vw)] shrink-0 items-center rounded-full border border-accent/35 bg-app-surface px-3.5 py-1.5 text-[13px] font-medium text-accent transition-colors hover:border-accent/55 hover:bg-accent/10 disabled:cursor-wait disabled:opacity-55 dark:border-accent-soft/40 dark:text-accent-soft dark:hover:bg-accent/15 ${
              isSending ? 'message-ai-reply-chip--active' : ''
            }`}
          >
            {isSkeleton ? (
              <span
                className="message-ai-reply-chip__skeleton block h-3 w-14 rounded-full bg-app-inset"
                aria-hidden
              />
            ) : isSending ? (
              <FiRefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
            ) : (
              <span className="truncate">{text}</span>
            )}
          </button>
        );
      })}

      {onRefresh ? (
        <button
          type="button"
          className="message-ai-reply-spark inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-accent/35 bg-app-surface text-accent transition-colors hover:border-accent/55 hover:bg-accent/10 disabled:cursor-wait disabled:opacity-55 dark:border-accent-soft/40 dark:text-accent-soft dark:hover:bg-accent/15"
          aria-label="Refresh suggestions"
          disabled={loading || refreshing || sendDisabled || Boolean(sendingText)}
          onClick={onRefresh}
        >
          {refreshing ? (
            <FiRefreshCw className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <EnhanceSparkleIcon className="h-4 w-4" />
          )}
        </button>
      ) : null}
    </div>
  );
}