"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Card,
  PageHeader,
  Pill,
  btnCls,
  btnGhostCls,
  inputCls,
  Empty,
} from "@/components/ui";
import { KpiRow } from "@/components/DateRange";
import { formatPaise } from "@/lib/money";
import { loadProfitRowsAction, type ProfitRow } from "./actions";

export type MonthPoint = {
  ym: string;
  net: number;
  cogs: number;
  damage: number;
  expenses: number;
  profit: number;
};

type Summary = {
  gross: number;
  returns: number;
  net: number;
  cogs: number;
  damage: number;
  expenses: number;
  expensesDepot: number;
  expensesOwner: number;
  drawings: number;
  profit: number;
};

type BreakRow = { type: string; total: number; depot: number; owner: number };

const TYPE_LABEL: Record<string, string> = {
  rent: "Rent",
  transport: "Transport",
  salary: "Salary & wages",
  electricity: "Electricity & fuel",
  misc: "Miscellaneous",
  other: "Other",
};

const SORTS = [
  { v: "margin", label: "Top margin first" },
  { v: "revenue", label: "Top sales first" },
  { v: "pct", label: "Best margin % first" },
  { v: "name", label: "A → Z" },
] as const;

export default function ProfitClient({
  fyLabel,
  all,
  summary,
  breakdown,
  months,
  customersInit,
  customersMore,
  productsInit,
  productsMore,
}: {
  fyLabel: string;
  all: boolean;
  summary: Summary;
  breakdown: BreakRow[];
  months: MonthPoint[];
  customersInit: ProfitRow[];
  customersMore: boolean;
  productsInit: ProfitRow[];
  productsMore: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<"customers" | "products">("customers");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<string>("margin");
  const [custRows, setCustRows] = useState<ProfitRow[]>(customersInit);
  const [prodRows, setProdRows] = useState<ProfitRow[]>(productsInit);
  const [custHasMore, setCustHasMore] = useState(customersMore);
  const [prodHasMore, setProdHasMore] = useState(productsMore);
  const [error, setError] = useState<string | null>(null);

  function reload(
    nextTab: "customers" | "products",
    nextQ: string,
    nextSort: string,
  ) {
    setError(null);
    start(async () => {
      const res = await loadProfitRowsAction({
        tab: nextTab,
        q: nextQ,
        sort: nextSort,
        offset: 0,
        all,
      });
      if (!res.ok) {
        setError(res.message ?? "Could not load.");
        return;
      }
      if (nextTab === "customers") {
        setCustRows(res.rows);
        setCustHasMore(res.hasMore);
      } else {
        setProdRows(res.rows);
        setProdHasMore(res.hasMore);
      }
    });
  }

  function loadMore() {
    const offset = tab === "customers" ? custRows.length : prodRows.length;
    start(async () => {
      const res = await loadProfitRowsAction({ tab, q, sort, offset, all });
      if (!res.ok) {
        setError(res.message ?? "Could not load.");
        return;
      }
      if (tab === "customers") {
        setCustRows((r) => [...r, ...res.rows]);
        setCustHasMore(res.hasMore);
      } else {
        setProdRows((r) => [...r, ...res.rows]);
        setProdHasMore(res.hasMore);
      }
    });
  }

  const maxAbs = Math.max(1, ...months.map((m) => Math.abs(m.profit)));

  const rows = tab === "customers" ? custRows : prodRows;
  const hasMore = tab === "customers" ? custHasMore : prodHasMore;

  return (
    <div className="space-y-4">
      <PageHeader
        title="True Profit"
        subtitle={`sales − cost of goods − damage − every expense · ${all ? "all years" : fyLabel}`}
      >
        {!all ? (
          <Link href="/profit?all=1" className={btnGhostCls} prefetch={false}>
            All years
          </Link>
        ) : (
          <Link href="/profit" className={btnGhostCls} prefetch={false}>
            This year ({fyLabel})
          </Link>
        )}
        <button
          onClick={() => router.refresh()}
          className={btnCls}
          disabled={pending}
        >
          Refresh
        </button>
      </PageHeader>

      {/* ── headline ─────────────────────────────────────────────────────── */}
      <KpiRow
        items={[
          { label: "Sales", value: formatPaise(summary.gross), tone: "" },
          {
            label: "Returns",
            value: "− " + formatPaise(summary.returns),
            tone: "text-neg",
          },
          {
            label: "Cost of goods",
            value: "− " + formatPaise(summary.cogs),
            tone: "text-neg",
          },
          {
            label: "Damage",
            value: "− " + formatPaise(summary.damage),
            tone: "text-neg",
          },
          {
            label: "Expenses",
            value: "− " + formatPaise(summary.expenses),
            tone: "text-neg",
          },
        ]}
      />

      <div
        className={`rounded-lg border px-4 py-3 ${summary.profit < 0 ? "border-neg bg-neg-soft" : "border-pos bg-pos-soft"}`}
      >
        <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          True profit {all ? "(all years)" : `(${fyLabel})`}
        </div>
        <div
          className={`text-2xl font-bold tabular ${summary.profit < 0 ? "text-neg" : "text-pos"}`}
        >
          {formatPaise(summary.profit)}
        </div>
        <div className="mt-0.5 text-[11px] text-ink-muted">
          {formatPaise(summary.net)} sales − {formatPaise(summary.cogs)} goods −{" "}
          {formatPaise(summary.damage)} damage − {formatPaise(summary.expenses)}{" "}
          expenses
        </div>
        {summary.drawings > 0 && (
          <div className="mt-1 text-[11px] text-ink-muted">
            Money given to owner:{" "}
            <span className="font-medium">{formatPaise(summary.drawings)}</span>{" "}
            — recorded and out of the till, but not a business cost, so not
            subtracted here.
          </div>
        )}
      </div>

      {/* ── expense split ────────────────────────────────────────────────── */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card title="Where expenses went">
          {breakdown.length === 0 ? (
            <Empty text="No expenses in this period." />
          ) : (
            <ul className="space-y-1.5">
              {breakdown.map((b) => (
                <li
                  key={b.type}
                  className="flex items-center justify-between text-[13px]"
                >
                  <span className="text-ink">
                    {TYPE_LABEL[b.type] ?? b.type}
                  </span>
                  <span className="tabular font-medium">
                    {formatPaise(b.total)}
                  </span>
                </li>
              ))}
              <li className="border-t border-border pt-1.5 text-[11px] text-ink-subtle">
                Paid from till {formatPaise(summary.expensesDepot)} · paid by
                owner from own pocket {formatPaise(summary.expensesOwner)} —
                both count as cost.
              </li>
            </ul>
          )}
          <p className="mt-2 text-[11px] text-ink-subtle">
            Group each expense category (rent, transport…) in Settings → Expense
            categories.
          </p>
        </Card>

        <Card title="Month by month">
          {months.length === 0 ? (
            <Empty text="Nothing in this period." />
          ) : (
            <div>
              <div className="flex h-24 items-end gap-1">
                {months.map((m) => (
                  <div
                    key={m.ym}
                    className="group relative flex-1"
                    title={`${m.ym}: ${formatPaise(m.profit)}`}
                  >
                    <div
                      className={`w-full rounded-t ${m.profit < 0 ? "bg-neg" : "bg-pos"}`}
                      style={{
                        height: `${Math.max(2, (Math.abs(m.profit) / maxAbs) * 92)}px`,
                      }}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-1 flex justify-between text-[9px] text-ink-subtle">
                <span>{months[0]?.ym}</span>
                <span>{months[months.length - 1]?.ym}</span>
              </div>
              <table className="mt-2 w-full text-[11px]">
                <tbody className="tabular">
                  {months
                    .filter(
                      (m) => m.net !== 0 || m.expenses !== 0 || m.damage !== 0,
                    )
                    .slice()
                    .reverse()
                    .slice(0, 6)
                    .map((m) => (
                      <tr key={m.ym} className="border-t border-border">
                        <td className="py-1 text-ink-muted">{m.ym}</td>
                        <td className="py-1 text-right">
                          {formatPaise(m.net)}
                        </td>
                        <td
                          className={`py-1 text-right font-medium ${m.profit < 0 ? "text-neg" : "text-pos"}`}
                        >
                          {formatPaise(m.profit)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* ── customer / product tables ────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        {(["customers", "products"] as const).map((t) => (
          <button
            key={t}
            onClick={() => {
              setTab(t);
              setQ("");
              setSort("margin");
              reload(t, "", "margin");
            }}
            className={`rounded-md px-3 py-1.5 text-[13px] ${
              tab === t
                ? "bg-brand font-medium text-white"
                : "border border-border text-ink-muted hover:bg-bg"
            }`}
          >
            {t === "customers" ? "By customer" : "By product"}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            reload(tab, q, sort);
          }}
          className="flex flex-1 items-center gap-2"
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={
              tab === "customers" ? "Search customer…" : "Search product…"
            }
            className={inputCls}
          />
          <button className={btnGhostCls} disabled={pending}>
            Search
          </button>
        </form>
        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            reload(tab, q, e.target.value);
          }}
          className={inputCls + " max-w-44"}
        >
          {SORTS.map((s) => (
            <option key={s.v} value={s.v}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[12px] text-neg">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full text-[13px]">
          <thead className="bg-surface-2 text-left text-[11px] uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-3 py-2 font-medium">
                {tab === "customers" ? "Customer" : "Product"}
              </th>
              {tab === "products" && (
                <th className="px-3 py-2 font-medium">Category</th>
              )}
              <th className="px-3 py-2 text-right font-medium">Sales</th>
              <th className="px-3 py-2 text-right font-medium">Returns</th>
              <th className="px-3 py-2 text-right font-medium">Cost</th>
              <th className="px-3 py-2 text-right font-medium">Margin</th>
              <th className="px-3 py-2 text-right font-medium">%</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-border">
                <td className="max-w-52 truncate px-3 py-2 font-medium text-ink">
                  {r.name}
                </td>
                {tab === "products" && (
                  <td className="px-3 py-2 text-ink-muted">
                    {r.extra ? <Pill tone="muted">{r.extra}</Pill> : "—"}
                  </td>
                )}
                <td className="tabular px-3 py-2 text-right">
                  {formatPaise(r.gross)}
                </td>
                <td className="tabular px-3 py-2 text-right text-ink-muted">
                  {r.returns ? "− " + formatPaise(r.returns) : "—"}
                </td>
                <td className="tabular px-3 py-2 text-right text-ink-muted">
                  {formatPaise(r.cogs)}
                </td>
                <td
                  className={`tabular px-3 py-2 text-right font-medium ${r.margin < 0 ? "text-neg" : "text-pos"}`}
                >
                  {formatPaise(r.margin)}
                </td>
                <td className="tabular px-3 py-2 text-right text-ink-muted">
                  {r.pct === "—" ? "—" : `${r.pct}%`}
                </td>
              </tr>
            ))}
            {rows.length === 0 && !pending && (
              <tr>
                <td
                  colSpan={tab === "products" ? 7 : 6}
                  className="px-3 py-6 text-center text-ink-subtle"
                >
                  Nothing matches.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {hasMore && (
        <button onClick={loadMore} className={btnGhostCls} disabled={pending}>
          {pending ? "Loading…" : "Load 25 more"}
        </button>
      )}

      <p className="text-[11px] text-ink-subtle">
        Cost of goods = pieces sold (net of returns) × each product&apos;s
        average purchase rate — the same rate damage entries are valued at.
        Every expense counts, including money the owner paid from his own
        pocket.
      </p>
    </div>
  );
}
