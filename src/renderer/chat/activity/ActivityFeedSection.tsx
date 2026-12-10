import type { ReactNode } from 'react';

type Props = {
  label: string;
  sectionUnread: number;
  children: ReactNode;
};

/** Divided feed shell (Untitled-style) wrapping a connected timeline list. */
export function ActivityFeedSection({ label, sectionUnread, children }: Props) {
  return (
    <section className="min-w-0" aria-labelledby={`activity-section-${label.replace(/\s+/g, '-')}`}>
      <div className="mb-3 flex items-center justify-between gap-3 px-0.5">
        <h2
          id={`activity-section-${label.replace(/\s+/g, '-')}`}
          className="text-xs font-bold uppercase tracking-[0.08em] text-app-muted"
        >
          {label}
        </h2>
        {sectionUnread > 0 ? (
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
            {sectionUnread} new
          </span>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-2xl border border-app-border/80 bg-app-card/35 shadow-sm ring-1 ring-black/[0.02] dark:ring-white/[0.04]">
        <ul className="divide-y divide-app-border/55" role="list">
          {children}
        </ul>
      </div>
    </section>
  );
}