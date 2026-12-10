import { MessageReplyPreview } from '../MessageContent';
import type { ActivityReplyParentContext } from './useActivityReplyContext';

type Props = {
  parent: ActivityReplyParentContext;
};

export function ActivityReplyContextBlock({ parent }: Props) {
  const sender =
    parent.message.senderName?.trim() || 'Previous message';

  return (
    <div className="mt-4">
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-app-muted">
        {parent.label}
      </p>
      <div className="rounded-xl border border-app-border/55 border-l-[3px] border-l-accent bg-app-inset/45 px-3 py-2.5">
        <p className="mb-1 text-[12px] font-semibold text-app-text">{sender}</p>
        <MessageReplyPreview message={parent.message} variant="composer" />
      </div>
    </div>
  );
}
