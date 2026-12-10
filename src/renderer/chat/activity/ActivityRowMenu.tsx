import { useEffect, useRef, useState } from 'react';
import { FiMoreHorizontal } from 'react-icons/fi';
import type { ActivityListItem } from './inboxTypes';

export function ActivityRowMenu({
  item,
  onOpen,
  onMarkRead,
}: {
  item: ActivityListItem;
  onOpen: () => void;
  onMarkRead?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  const canOpen =
    item.kind !== 'request' &&
    !(item.kind === 'hub-invite' && item.respondHubInviteId) &&
    Boolean(item.notification || item.kind === 'hub-invite');
  const canMarkRead = Boolean(item.notification && item.isUnread && onMarkRead);

  if (!canOpen && !canMarkRead) {
    return <span className="inline-block h-7 w-7 shrink-0" aria-hidden />;
  }

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-label="Activity options"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((c) => !c);
        }}
        className="flex h-7 w-7 items-center justify-center rounded-lg border border-transparent text-app-muted hover:border-app-border/60 hover:bg-app-inset hover:text-app-text"
        data-open={open}
      >
        <FiMoreHorizontal className="h-4 w-4" />
      </button>
      {open ? (
        <div className="absolute right-0 top-[calc(100%+2px)] z-50 min-w-[148px] rounded-lg border border-app-border bg-app-elevated p-1 shadow-lg">
          {canOpen ? (
            <button
              type="button"
              className="flex w-full rounded-md px-2.5 py-1.5 text-left text-[12px] font-medium text-app-text hover:bg-app-inset"
              onClick={(event) => {
                event.stopPropagation();
                setOpen(false);
                onOpen();
              }}
            >
              Open
            </button>
          ) : null}
          {canMarkRead ? (
            <button
              type="button"
              className="flex w-full rounded-md px-2.5 py-1.5 text-left text-[12px] font-medium text-app-text hover:bg-app-inset"
              onClick={(event) => {
                event.stopPropagation();
                setOpen(false);
                onMarkRead?.();
              }}
            >
              Mark as read
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}