"use client";

import { formatPaise } from "@/lib/money";
import Pie, { PieLegend, Bars } from "@/components/Pie";
import { Empty } from "@/components/ui";

export default function DashboardCharts({
  mom,
  expenses,
  fyLabel,
}: {
  mom: {
    ym: string;
    sales: number;
    returned: number;
    receipts: number;
    expenses: number;
    growth: number | null;
  }[];
  expenses: { label: string; value: number }[];
  fyLabel: string;
}) {
  const label = (ym: string) => `${ym.slice(5)}/${ym.slice(2, 4)}`;
  const lastWithData = [...mom].reverse().find((m) => m.sales > 0);

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="rounded-lg border border-border bg-surface p-3">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
            Sales by month
          </h2>
          {lastWithData?.growth !== null &&
            lastWithData?.growth !== undefined && (
              <span
                className={`text-[12px] font-medium ${
                  lastWithData.growth < 0 ? "text-neg" : "text-pos"
                }`}
              >
                {lastWithData.growth > 0 ? "+" : ""}
                {lastWithData.growth}% on the month before
              </span>
            )}
        </div>
        {mom.every((m) => m.sales === 0) ? (
          <Empty text={`No sales recorded in ${fyLabel} yet.`} />
        ) : (
          <Bars
            rows={mom.map((m) => ({ label: label(m.ym), value: m.sales }))}
            format={formatPaise}
          />
        )}
      </section>

      <section className="rounded-lg border border-border bg-surface p-3">
        <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
          Expenses by category
        </h2>
        <div className="flex flex-wrap items-center gap-4">
          <Pie slices={expenses} format={formatPaise} />
          {expenses.length > 0 && (
            <PieLegend slices={expenses} format={formatPaise} />
          )}
        </div>
      </section>
    </div>
  );
}
