import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  FiClock,
  FiCode,
  FiFileText,
  FiMessageCircle,
  FiSearch,
  FiUsers,
  FiX,
} from 'react-icons/fi';
import { validateSearchQuery } from '../../shared/chat';
import type { GlobalSearchResult, SearchPerson } from '../../shared/search';
import {
  isGlobalSearchFileHit,
  messageSearchPreview,
} from '../../shared/search';
import { loadGlobalSearch } from '../chatApi';
import { Avatar } from './ChatIcons';
import {
  pushUniversalSearchRecent,
  readUniversalSearchRecents,
  writeUniversalSearchRecents,
} from './universalSearchRecents';

type SearchFilter = 'All' | 'Messages' | 'People' | 'Hubs' | 'Files';

const FILTER_TABS: SearchFilter[] = ['All', 'Messages', 'People', 'Hubs', 'Files'];

type UniversalSearchPanelProps = {
  onClose: () => void;
  onSelectPerson: (person: SearchPerson) => void;
  onSelectChat: (chatId: string) => void;
  onSelectMessage: (conversationId: string, messageId: string) => void;
  onOpenFlexAi: () => void;
};

function HighlightText({ text, highlight }: { text: string; highlight: string }) {
  if (!highlight.trim()) {
    return <span>{text}</span>;
  }

  const trimmed = highlight.trim();
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let parts: string[];

  try {
    parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  } catch {
    return <span>{text}</span>;
  }

  return (
    <span>
      {parts.map((part, index) =>
        part.toLowerCase() === trimmed.toLowerCase() ? (
          <mark key={index} className="rounded bg-accent/15 font-semibold text-accent-soft">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </span>
  );
}

function formatSearchTime(iso: string): string {
  if (!iso) {
    return '';
  }

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function presenceLabel(status: string | null | undefined): string {
  const normalized = String(status ?? '').toUpperCase();
  if (normalized === 'ONLINE') {
    return 'online';
  }
  if (normalized === 'AWAY' || normalized === 'IDLE') {
    return 'away';
  }
  return 'offline';
}

function presenceDotClass(status: string | null | undefined): string {
  const normalized = String(status ?? '').toUpperCase();
  if (normalized === 'ONLINE') {
    return 'bg-emerald-500';
  }
  if (normalized === 'AWAY' || normalized === 'IDLE') {
    return 'bg-amber-400';
  }
  return 'bg-app-muted';
}

export function UniversalSearchPanel({
  onClose,
  onSelectPerson,
  onSelectChat,
  onSelectMessage,
  onOpenFlexAi,
}: UniversalSearchPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [error, setError] = useState('');
  const [activeFilter, setActiveFilter] = useState<SearchFilter>('All');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => readUniversalSearchRecents());
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [results, setResults] = useState<GlobalSearchResult | null>(null);

  useEffect(() => {
    setRecentSearches(readUniversalSearchRecents());
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const q = debouncedQuery.trim();
    if (!q) {
      setResults(null);
      setSearchError('');
      setLoading(false);
      return;
    }

    const validation = validateSearchQuery(q);
    if (!validation.ok) {
      setSearchError(validation.error);
      setResults(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setSearchError('');

    const timer = window.setTimeout(() => {
      void loadGlobalSearch(validation.value).then((response) => {
        setLoading(false);
        if (!response.ok) {
          setSearchError(response.error);
          setResults(null);
          return;
        }
        setResults(response.data);
      });
    }, 120);

    return () => window.clearTimeout(timer);
  }, [debouncedQuery]);

  const addRecent = useCallback((term: string) => {
    setRecentSearches((prev) => pushUniversalSearchRecent(term, prev));
  }, []);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    const validation = validateSearchQuery(value);
    setError(validation.ok ? '' : validation.error);
  };

  const resultMessages = results?.messages ?? [];
  const resultChats = results?.chats ?? [];
  const resultPeople = results?.people ?? [];

  const hubChats = useMemo(
    () => resultChats.filter((chat) => chat.kind === 'hub'),
    [resultChats],
  );
  const fileHits = useMemo(
    () => resultMessages.filter(isGlobalSearchFileHit),
    [resultMessages],
  );

  const hasQuery = Boolean(debouncedQuery.trim());
  const showEmpty =
    hasQuery &&
    !loading &&
    !searchError &&
    results &&
    resultMessages.length === 0 &&
    resultPeople.length === 0 &&
    resultChats.length === 0;

  const finishAndClose = useCallback(
    (term?: string) => {
      if (term?.trim()) {
        addRecent(term);
      }
      onClose();
    },
    [addRecent, onClose],
  );

  return (
    <div
      className="flex h-full min-h-0 w-full flex-col bg-app-chat-bg"
      role="search"
      aria-label="Universal search"
    >
      <div className="shrink-0 border-b border-app-border px-4 py-3">
        <div className="flex items-center gap-3">
          <h2 className="shrink-0 text-base font-semibold tracking-tight text-app-text">Search</h2>
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-app-surface-input/80 px-3.5 py-2.5 ring-1 ring-app-border/60">
            <FiSearch className="h-[18px] w-[18px] shrink-0 text-app-muted" strokeWidth={1.75} />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => handleQueryChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && query.trim()) {
                  addRecent(query);
                }
              }}
              placeholder="Search messages, people, hubs, files..."
              className="min-w-0 flex-1 bg-transparent text-sm text-app-text outline-none placeholder:text-app-muted"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                className="text-app-muted transition-colors hover:text-app-text"
                onClick={() => {
                  setQuery('');
                  setDebouncedQuery('');
                  setError('');
                  inputRef.current?.focus();
                }}
              >
                <FiX className="h-[18px] w-[18px]" strokeWidth={1.75} />
              </button>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Close search"
            className="flex h-9 shrink-0 items-center justify-center rounded-xl px-3 text-sm font-medium text-app-muted transition-colors hover:bg-app-chat-hover hover:text-app-text"
            onClick={onClose}
          >
            Close
          </button>
        </div>
        {error ? (
          <p className="mt-2 text-xs text-accent-soft" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-4">
        <div className="mx-auto w-full max-w-3xl">
          {recentSearches.length > 0 && !hasQuery ? (
            <section className="mb-4">
              <div className="mb-2.5 flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-app-muted">
                  Recent searches
                </p>
                <button
                  type="button"
                  className="text-xs font-semibold text-accent-soft hover:text-accent"
                  onClick={() => {
                    setRecentSearches([]);
                    writeUniversalSearchRecents([]);
                  }}
                >
                  Clear all
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recentSearches.map((term) => (
                  <button
                    key={term}
                    type="button"
                    className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-app-chat-hover px-3 py-2 text-left text-[13px] font-medium text-app-text"
                    onClick={() => {
                      setQuery(term);
                      addRecent(term);
                    }}
                  >
                    <FiClock className="h-3.5 w-3.5 shrink-0 text-app-muted" />
                    <span className="truncate">{term}</span>
                    <span
                      role="button"
                      tabIndex={0}
                      className="ml-1 shrink-0 text-app-muted hover:text-app-text"
                      onClick={(event) => {
                        event.stopPropagation();
                        setRecentSearches((prev) => {
                          const next = prev.filter((item) => item !== term);
                          writeUniversalSearchRecents(next);
                          return next;
                        });
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          event.stopPropagation();
                        }
                      }}
                    >
                      <FiX className="h-3.5 w-3.5" />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <div className="mb-4 flex flex-wrap gap-2">
            {FILTER_TABS.map((tab) => {
              const active = activeFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  className={`rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-colors ${
                    active
                      ? 'bg-accent text-white shadow-sm'
                      : 'bg-app-chat-hover text-app-muted hover:text-app-text'
                  }`}
                  onClick={() => setActiveFilter(tab)}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="mb-3 flex w-full items-center gap-3 rounded-xl bg-app-chat-hover/80 p-3 text-left transition-colors hover:bg-app-card"
            onClick={() => {
              if (query.trim()) {
                addRecent(query);
              }
              finishAndClose();
              onOpenFlexAi();
            }}
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-white shadow-sm">
              ✦
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-[15px] font-bold text-accent-soft">
                Ask Flex instead
                <span className="rounded bg-app-surface px-1.5 py-0.5 text-[10px] font-bold text-accent">AI</span>
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-app-muted">
                {query.trim()
                  ? `Find everything about "${query.trim()}" across your workspace.`
                  : 'Find messages, files, and context across your chats.'}
              </span>
            </span>
          </button>

          {!hasQuery ? (
            <p className="py-10 text-center text-sm text-app-muted">
              Search your chats, messages, people, and hubs
            </p>
          ) : null}

          {loading ? (
            <p className="py-10 text-center text-sm text-app-muted" role="status">
              Searching...
            </p>
          ) : null}

          {searchError ? (
            <p className="py-6 text-center text-sm text-accent-soft" role="alert">
              {searchError}
            </p>
          ) : null}

          {showEmpty ? (
            <div className="flex flex-col items-center py-14 text-center">
              <span className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-app-chat-hover text-accent-soft">
                <FiSearch className="h-7 w-7" strokeWidth={1.5} />
              </span>
              <p className="text-base font-bold text-app-text">No results found</p>
              <p className="mt-1 max-w-sm text-sm text-app-muted">
                We couldn&apos;t find anything matching &quot;{debouncedQuery}&quot;. Try another query or ask Flex AI.
              </p>
            </div>
          ) : null}

          {results && !loading && !searchError ? (
            <>
              {(activeFilter === 'All' || activeFilter === 'Messages') && resultMessages.length > 0 ? (
                <SearchSection title="Messages" onViewAll={() => setActiveFilter('Messages')}>
                  {resultMessages
                    .filter((item) => item.conversationId)
                    .map((message) => (
                      <button
                        key={message.messageId}
                        type="button"
                        className="flex w-full items-start gap-3 border-b border-app-border/60 px-3.5 py-3.5 text-left transition-colors last:border-b-0 hover:bg-app-chat-hover/60"
                        onClick={() => {
                          finishAndClose(message.content.slice(0, 40) || debouncedQuery);
                          onSelectMessage(message.conversationId, message.messageId);
                        }}
                      >
                        <FiMessageCircle className="mt-1 h-5 w-5 shrink-0 text-accent-soft" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold text-app-text">{message.senderName}</span>
                          <span className="mt-0.5 block text-sm text-app-muted">
                            <HighlightText text={messageSearchPreview(message)} highlight={debouncedQuery} />
                          </span>
                          <span className="mt-1 block text-xs text-app-muted">
                            {message.conversationTitle}
                            {formatSearchTime(message.createdAt) ? ` · ${formatSearchTime(message.createdAt)}` : ''}
                          </span>
                        </span>
                      </button>
                    ))}
                </SearchSection>
              ) : null}

              {(activeFilter === 'All' || activeFilter === 'People') && resultPeople.length > 0 ? (
                <SearchSection title="People" onViewAll={() => setActiveFilter('People')}>
                  {resultPeople.map((person) => (
                    <button
                      key={person.id}
                      type="button"
                      className="flex w-full items-center gap-3 border-b border-app-border/60 px-3.5 py-3.5 text-left transition-colors last:border-b-0 hover:bg-app-chat-hover/60"
                      onClick={() => {
                        finishAndClose(person.name);
                        onSelectPerson(person);
                      }}
                    >
                      <Avatar imageUrl={person.avatarUrl} initials={person.initials} size="md" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-app-text">{person.name}</span>
                        {(person.role || person.organizationName) && (
                          <span className="mt-0.5 block text-xs text-app-muted">
                            {[person.role, person.organizationName].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-app-chat-hover px-2.5 py-1 text-xs font-medium capitalize text-app-muted">
                        <span className={`h-2 w-2 rounded-full ${presenceDotClass(person.status)}`} />
                        {presenceLabel(person.status)}
                      </span>
                    </button>
                  ))}
                </SearchSection>
              ) : null}

              {(activeFilter === 'All' || activeFilter === 'Hubs') && hubChats.length > 0 ? (
                <SearchSection title="Hubs" onViewAll={() => setActiveFilter('Hubs')}>
                  {hubChats.map((hub) => (
                    <button
                      key={hub.id}
                      type="button"
                      className="flex w-full items-center gap-3 border-b border-app-border/60 px-3.5 py-3.5 text-left transition-colors last:border-b-0 hover:bg-app-chat-hover/60"
                      onClick={() => {
                        finishAndClose(hub.title);
                        onSelectChat(hub.id);
                      }}
                    >
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-app-chat-hover text-accent-soft">
                        <FiCode className="h-5 w-5" strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-app-text">{hub.title}</span>
                        {hub.description || hub.subtitle ? (
                          <span className="mt-0.5 block truncate text-xs text-app-muted">
                            {hub.description || hub.subtitle}
                          </span>
                        ) : null}
                        {typeof hub.membersCount === 'number' ? (
                          <span className="mt-1 flex items-center gap-1 text-xs text-app-muted">
                            <FiUsers className="h-3.5 w-3.5" />
                            {hub.membersCount} members
                          </span>
                        ) : null}
                      </span>
                    </button>
                  ))}
                </SearchSection>
              ) : null}

              {activeFilter === 'All' && resultChats.filter((c) => c.kind === 'direct').length > 0 ? (
                <SearchSection title="Chats">
                  {resultChats
                    .filter((chat) => chat.kind === 'direct')
                    .map((chat) => (
                      <button
                        key={chat.id}
                        type="button"
                        className="flex w-full items-center gap-3 border-b border-app-border/60 px-3.5 py-3.5 text-left transition-colors last:border-b-0 hover:bg-app-chat-hover/60"
                        onClick={() => {
                          finishAndClose(chat.title);
                          onSelectChat(chat.id);
                        }}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold text-app-text">{chat.title}</span>
                          {chat.subtitle ? (
                            <span className="mt-0.5 block truncate text-xs text-app-muted">{chat.subtitle}</span>
                          ) : null}
                        </span>
                      </button>
                    ))}
                </SearchSection>
              ) : null}

              {(activeFilter === 'All' || activeFilter === 'Files') && fileHits.length > 0 ? (
                <SearchSection title="Files" onViewAll={() => setActiveFilter('Files')}>
                  {fileHits.map((file) => (
                    <button
                      key={file.messageId}
                      type="button"
                      className="flex w-full items-center gap-3 border-b border-app-border/60 px-3.5 py-3.5 text-left transition-colors last:border-b-0 hover:bg-app-chat-hover/60"
                      onClick={() => {
                        finishAndClose(
                          file.fileName ?? (file.content.slice(0, 40) || debouncedQuery),
                        );
                        onSelectMessage(file.conversationId, file.messageId);
                      }}
                    >
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-app-chat-hover text-red-500">
                        <FiFileText className="h-6 w-6" strokeWidth={1.75} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-app-text">
                          {file.fileName ?? messageSearchPreview(file)}
                        </span>
                        <span className="mt-0.5 block text-xs text-app-muted">
                          {file.conversationTitle} · {file.senderName}
                        </span>
                      </span>
                    </button>
                  ))}
                </SearchSection>
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SearchSection({
  title,
  children,
  onViewAll,
}: {
  title: string;
  children: ReactNode;
  onViewAll?: () => void;
}) {
  return (
    <section className="mb-4">
      <div className="mb-2 flex items-center justify-between px-0.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-app-muted">{title}</p>
        {onViewAll ? (
          <button
            type="button"
            className="text-xs font-semibold text-accent-soft hover:text-accent"
            onClick={onViewAll}
          >
            View all
          </button>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-2xl border border-app-border/70 bg-app-surface/40">
        {children}
      </div>
    </section>
  );
}