import type { ChatTypingParticipant } from '../features/chat/lib/chatPageHelpers';
import { ChatTypingIndicator } from './ChatTypingIndicator';
import { QuickReplySuggestions } from './QuickReplySuggestions.tsx';

type ComposerSuggestionBarProps = {
  typingParticipants?: ChatTypingParticipant[];
  suggestions?: string[];
  onSelectSuggestion: (text: string) => void;
  loading?: boolean;
  refreshing?: boolean;
  onRefreshSuggestions?: () => void;
  sendingText?: string | null;
  sendDisabled?: boolean;
  className?: string;
};

export function ComposerSuggestionBar({
  typingParticipants = [],
  suggestions = [],
  onSelectSuggestion,
  loading = false,
  refreshing = false,
  onRefreshSuggestions,
  sendingText = null,
  sendDisabled = false,
  className = '',
}: ComposerSuggestionBarProps) {
  const showTyping = typingParticipants.length > 0;
  const showSuggestions = loading || suggestions.length > 0 || Boolean(onRefreshSuggestions);

  if (!showTyping && !showSuggestions) {
    return null;
  }

  return (
    <div
      className={`flex min-h-9 flex-col gap-1.5 px-6 pb-0.5 pt-1 sm:flex-row sm:items-center sm:gap-3 ${className}`.trim()}
    >
      <div className="min-w-0 flex-1 overflow-hidden">
        {showTyping ? <ChatTypingIndicator participants={typingParticipants} className="py-0" /> : null}
      </div>
      {showSuggestions ? (
        <QuickReplySuggestions
          suggestions={suggestions}
          onSelect={onSelectSuggestion}
          loading={loading}
          refreshing={refreshing}
          onRefresh={onRefreshSuggestions}
          sendingText={sendingText}
          sendDisabled={sendDisabled}
          className="w-full sm:max-w-[min(100%,560px)] sm:shrink-0 sm:justify-end"
        />
      ) : null}
    </div>
  );
}