"use client";
import { inputCls as sharedInputCls } from "@/components/ui";

/**
 * Shared from/to date filter.
 *
 * Kept as a plain controlled pair rather than a router query so it narrows
 * the rows the page already holds — that way it stacks with the search box,
 * the party dropdown and the sort without a round trip, and the KPI cards
 * can be computed from the same filtered set.
 */
export function DateRange({
  from,
  to,
  onFrom,
  onTo,
  inputCls = sharedInputCls,
}: {
  from: string;
  to: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  /** Override the input styling. Defaults to the shared input class. */
  inputCls?: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="date"
        value={from}
        onChange={(e) => onFrom(e.target.value)}
        title="From date"
        className={inputCls + " w-auto"}
      />
      <span className="text-[12px] text-ink-subtle">to</span>
      <input
        type="date"
        value={to}
        onChange={(e) => onTo(e.target.value)}
        title="To date"
        className={inputCls + " w-auto"}
      />
      {(from || to) && (
        <button
          onClick={() => {
            onFrom("");
            onTo("");
          }}
          className="rounded-md border border-border px-2 py-1 text-[12px] text-ink-muted hover:bg-bg"
          title="Clear the date range"
        >
          Clear
        </button>
      )}
    </div>
  );
}

/** Inclusive range test that treats blank ends as "no limit". */
export function inRange(date: string, from: string, to: string) {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

export function KpiRow({
  items,
}: {
  items: { label: string; value: string; tone?: string }[];
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((c) => (
        <div
          key={c.label}
          className="rounded-lg border border-border bg-surface p-3"
        >
          <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
            {c.label}
          </div>
          <div className={`tabular mt-1 text-lg font-medium ${c.tone ?? ""}`}>
            {c.value}
          </div>
        </div>
      ))}
    </div>
  );
}
