import type { ReactNode } from "react";

/**
 * Mobile card list — the small-screen counterpart of a list table.
 *
 * Every list page keeps its desktop table EXACTLY as it was (the table's
 * wrapper becomes `hidden … md:block`, so ≥768px renders precisely the old
 * markup) and renders the SAME rows as compact cards below that. The cards
 * feed off the same filtered/sorted arrays the table uses, so filters,
 * searches and sorts behave identically — only the shape changes.
 *
 * Deliberately plain: flat bordered boxes, one bold line, a right-aligned
 * figure, muted meta row, optional action row. No gradients, no icons,
 * no decoration — it should read like the table, not like a marketing app.
 */

export function CardList({ children }: { children: ReactNode }) {
  return <div className="space-y-2 md:hidden">{children}</div>;
}

export function Card({
  title,
  subtitle,
  right,
  rightTone,
  rightSub,
  lines,
  actions,
  className,
  onClick,
}: {
  /** bold first line — usually the name / bill no (may carry a chip) */
  title: ReactNode;
  /** muted second line — usually date · counterpart */
  subtitle?: ReactNode;
  /** right-aligned headline figure */
  right?: ReactNode;
  rightTone?: string;
  /** small muted line under the figure (status, running balance…) */
  rightSub?: ReactNode;
  /** meta chips/row of small muted facts */
  lines?: ReactNode;
  /** action buttons row (same buttons the table row offers) */
  actions?: ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <div
      className={`rounded-lg border border-border bg-surface p-3 ${
        onClick ? "cursor-pointer" : ""
      } ${className ?? ""}`}
      onClick={onClick}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[13px] font-medium leading-snug">{title}</div>
          {subtitle != null && (
            <div className="mt-0.5 text-[12px] text-ink-muted">{subtitle}</div>
          )}
        </div>
        {right != null && (
          <div
            className={`tabular shrink-0 text-right text-[13px] font-medium ${
              rightTone ?? ""
            }`}
          >
            {right}
            {rightSub != null && (
              <div className="text-[11px] font-normal text-ink-muted">{rightSub}</div>
            )}
          </div>
        )}
      </div>
      {lines != null && (
        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-muted">
          {lines}
        </div>
      )}
      {actions != null && (
        <div className="mt-2 flex items-center gap-1.5 border-t border-border pt-2">
          {actions}
        </div>
      )}
    </div>
  );
}
