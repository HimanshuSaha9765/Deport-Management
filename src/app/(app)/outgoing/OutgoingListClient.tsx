"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Eye, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import {
  Banner,
  Empty,
  PageHeader,
  btnCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";
import { DateRange, KpiRow, inRange } from "@/components/DateRange";
import { deleteSalesBillAction } from "./actions";

type Bill = {
  id: number;
  billNo: string;
  billDate: string;
  customer: string;
  products: number;
  cartons: number;
  gross: number;
  discountPct: number;
  /** what the bill is really worth: gross − discount − returns − adjustments */
  net: number;
  paid: number;
  due: number;
  status: "cleared" | "pending" | "overdue";
  dueOn: string;
  ageDays: number | null;
  daysToClear: number | null;
  settledOn: string | null;
  returned: number;
};

type Filter = "all" | "pending" | "overdue" | "cleared";
type Sort = "latest" | "oldest" | "highValue" | "lowValue";

const SORTS: { id: Sort; label: string }[] = [
  { id: "latest", label: "Latest" },
  { id: "oldest", label: "Oldest" },
  { id: "highValue", label: "High value" },
  { id: "lowValue", label: "Low value" },
];

export default function OutgoingListClient({
  role,
  depotName,
  fyLabel,
  bills,
  allYearsDue,
  allYearsOverdue,
}: {
  role: "admin" | "manager";
  depotName: string;
  fyLabel: string;
  bills: Bill[];
  allYearsDue: number;
  allYearsOverdue: number;
}) {
  const isAdmin = role === "admin";
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // discount filter (Request 20): tick a % to see only bills carrying it
  const [disc, setDisc] = useState<number | null>(null);
  const discountPcts = useMemo(
    () => Array.from(new Set(bills.map((b) => b.discountPct).filter((p) => p > 0))).sort((a, b) => a - b),
    [bills],
  );
  const [sort, setSort] = useState<Sort>("latest");
  const [party, setParty] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();

  const parties = useMemo(
    () => [...new Set(bills.map((b) => b.customer))].sort(),
    [bills],
  );

  // customer filter, status filter and search all narrow first; sort last
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = bills.filter((b) => {
      if (!inRange(b.billDate, from, to)) return false;
      if (filter !== "all" && b.status !== filter) return false;
      if (party && b.customer !== party) return false;
      if (disc !== null && b.discountPct !== disc) return false;
      return q ? `${b.customer} ${b.billNo}`.toLowerCase().includes(q) : true;
    });
    const byDate = (a: Bill, b: Bill) =>
      a.billDate === b.billDate ? a.id - b.id : a.billDate < b.billDate ? -1 : 1;
    switch (sort) {
      case "oldest":
        return list.sort(byDate);
      case "highValue":
        return list.sort((a, b) => b.gross - a.gross);
      case "lowValue":
        return list.sort((a, b) => a.gross - b.gross);
      default:
        return list.sort((a, b) => byDate(b, a));
    }
  }, [bills, search, filter, party, sort, from, to]);

  const printIds = (picked.size ? shown.filter((b) => picked.has(b.id)) : shown).map((b) => b.id);
  const printHref = `/outgoing/print?ids=${printIds.join(",")}`;

  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const allPicked = shown.length > 0 && shown.every((b) => picked.has(b.id));

  const totalGross = shown.reduce((s, b) => s + b.gross, 0);
  const totalDue = shown.reduce((s, b) => s + b.due, 0);
  // Due and overdue are deliberately ALL-YEARS figures: money owed does not
  // stop being owed because the financial year rolled over.
  const dueAllYears = allYearsDue;
  const overdueAllYears = allYearsOverdue;
  const latestBillNo = (() => {
    if (!shown.length) return "—";
    const newest = shown.reduce((a, b) =>
      b.billDate > a.billDate || (b.billDate === a.billDate && b.id > a.id) ? b : a,
    );
    return newest.billNo;
  })();
  const counts = {
    all: bills.length,
    pending: bills.filter((b) => b.status === "pending").length,
    overdue: bills.filter((b) => b.status === "overdue").length,
    cleared: bills.filter((b) => b.status === "cleared").length,
  };

  function remove(b: Bill) {
    if (!confirm(`Delete bill ${b.billNo} for ${b.customer}? Stock will be restored.`)) return;
    start(async () => setResult(await deleteSalesBillAction(b.id)));
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Outgoing" subtitle={`${depotName} · sales bills for ${fyLabel}`}>
        <Link
          href={printHref}
          target="_blank"
          className={btnGhostCls}
          title="Opens the print sheet for the bills shown, or just the ticked ones"
        >
          <span className="inline-flex items-center gap-1.5">
            <Printer size={14} /> Print {picked.size ? `(${picked.size})` : `all ${shown.length}`}
          </span>
        </Link>
        <Link href="/outgoing/new" className={btnCls}>
          <span className="inline-flex items-center gap-1.5">
            <Plus size={14} /> New outgoing
          </span>
        </Link>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <KpiRow
        items={[
          { label: "Latest bill no.", value: latestBillNo },
          { label: "Total amount", value: formatPaise(totalGross) },
          { label: "Total due (all years)", value: formatPaise(dueAllYears), tone: "text-neg" },
          {
            label: "Total overdue (all years)",
            value: formatPaise(overdueAllYears),
            tone: "text-neg",
          },
        ]}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Customer or bill no…"
            className={inputCls + " pl-8"}
          />
        </div>
        <select
          value={party}
          onChange={(e) => setParty(e.target.value)}
          className={inputCls + " w-auto"}
        >
          <option value="">All customers</option>
          {parties.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        {SORTS.map((o) => (
          <button
            key={o.id}
            onClick={() => setSort(o.id)}
            className={`rounded-md border px-2.5 py-1 text-[12px] ${
              sort === o.id
                ? "border-brand bg-brand-soft text-brand"
                : "border-border text-ink-muted hover:bg-bg"
            }`}
          >
            {o.label}
          </button>
        ))}
        <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} inputCls={inputCls} />
        {discountPcts.length > 0 && (
          <>
            <span className="text-[11px] uppercase tracking-wide text-ink-subtle">Discount</span>
            {discountPcts.map((p) => (
              <button
                key={p}
                onClick={() => setDisc(disc === p ? null : p)}
                className={`rounded-md border px-2.5 py-1 text-[12px] ${
                  disc === p
                    ? "border-brand bg-brand-soft text-brand"
                    : "border-border text-ink-muted hover:bg-bg"
                }`}
              >
                {p}%
              </button>
            ))}
          </>
        )}
        {(["all", "pending", "overdue", "cleared"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-md border px-2.5 py-1 text-[12px] capitalize ${
              filter === f
                ? "border-brand bg-brand-soft text-brand"
                : "border-border text-ink-muted hover:bg-bg"
            }`}
          >
            {f} ({counts[f]})
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Empty title="No bills" hint="Create one with New outgoing, or change the filter." />
      ) : (
        <>
        <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
          <table className="w-full min-w-[1100px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                <th className="w-8 px-3 py-2">
                  <input
                    type="checkbox"
                    checked={allPicked}
                    onChange={() =>
                      setPicked(allPicked ? new Set() : new Set(shown.map((b) => b.id)))
                    }
                    title="Select all shown"
                    className="h-3.5 w-3.5"
                  />
                </th>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Bill no.</th>
                <th className="px-3 py-2 font-medium">Customer</th>
                <th className="px-3 py-2 text-right font-medium">Products</th>
                <th className="px-3 py-2 text-right font-medium">Cartons</th>
                <th className="px-3 py-2 text-right font-medium">Amount</th>
                <th className="px-3 py-2 text-center font-medium">Disc</th>
                <th className="px-3 py-2 text-right font-medium">Returned</th>
                <th className="px-3 py-2 text-right font-medium">Due</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((b) => (
                <tr key={b.id} className="border-b border-border last:border-0 hover:bg-bg/60">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={picked.has(b.id)}
                      onChange={() => toggle(b.id)}
                      className="h-3.5 w-3.5"
                    />
                  </td>
                  <td className="tabular px-3 py-2">{b.billDate}</td>
                  <td className="px-3 py-2 font-medium">{b.billNo}</td>
                  <td className="px-3 py-2">{b.customer}</td>
                  <td className="tabular px-3 py-2 text-right">{b.products}</td>
                  <td className="tabular px-3 py-2 text-right">{b.cartons || "—"}</td>
                  <td className="tabular px-3 py-2 text-right font-medium">
                    {formatPaise(b.net)}
                  </td>
                  <td className="px-3 py-2 text-center">
                    {b.discountPct > 0 ? (
                      <span className="rounded bg-warn-soft px-1.5 py-0.5 text-[11px] font-medium text-warn">
                        {b.discountPct}%
                      </span>
                    ) : (
                      <span className="text-ink-subtle">—</span>
                    )}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-ink-muted">
                    {b.returned ? formatPaise(b.returned) : "—"}
                  </td>
                  <td
                    className={`tabular px-3 py-2 text-right font-medium ${
                      b.due > 0 ? "text-neg" : "text-ink-subtle"
                    }`}
                  >
                    {b.due > 0 ? formatPaise(b.due) : "—"}
                  </td>
                  <td className="px-3 py-2">
                    {b.status === "cleared" ? (
                      <span className="rounded bg-pos-soft px-1.5 py-0.5 text-[11px] font-medium text-pos">
                        cleared in {b.daysToClear}d
                      </span>
                    ) : b.status === "overdue" ? (
                      <span className="rounded bg-neg-soft px-1.5 py-0.5 text-[11px] font-medium text-neg">
                        overdue · {b.ageDays}d old
                      </span>
                    ) : (
                      <span className="rounded bg-warn-soft px-1.5 py-0.5 text-[11px] font-medium text-warn">
                        due {b.dueOn}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1.5">
                      <Link
                        href={`/outgoing/print?ids=${b.id}`}
                        target="_blank"
                        className={btnGhostCls}
                        title="Print this bill"
                      >
                        <Printer size={13} />
                      </Link>
                      <Link
                        href={`/outgoing/${recordSlug(b.id, b.customer, b.billDate)}`}
                        className={btnGhostCls}
                        title="View & print"
                      >
                        <Eye size={13} />
                      </Link>
                      {isAdmin && (
                        <>
                          <Link href={`/outgoing/new?edit=${b.id}`} className={btnGhostCls}>
                            <Pencil size={13} />
                          </Link>
                          <button
                            onClick={() => remove(b)}
                            disabled={pending}
                            className={btnGhostCls}
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-bg font-medium">
                <td colSpan={6} className="px-3 py-2 text-right text-[12px] text-ink-muted">
                  {shown.length} bill{shown.length === 1 ? "" : "s"}
                </td>
                <td className="tabular px-3 py-2 text-right">{formatPaise(totalGross)}</td>
                <td></td>
                <td className="tabular px-3 py-2 text-right text-neg">{formatPaise(totalDue)}</td>
                <td colSpan={2}></td>
              </tr>
            </tfoot>
          </table>
        </div>
        <CardList>

            {shown.map((b) => (
              <Card
                key={b.id}
                title={
                  <>
                    Bill {b.billNo}
                    {b.status === "cleared" ? (
                      <span className="ml-2 rounded bg-pos-soft px-1.5 py-0.5 text-[11px] font-medium text-pos">
                        cleared in {b.daysToClear}d
                      </span>
                    ) : b.status === "overdue" ? (
                      <span className="ml-2 rounded bg-neg-soft px-1.5 py-0.5 text-[11px] font-medium text-neg">
                        overdue · {b.ageDays}d old
                      </span>
                    ) : (
                      <span className="ml-2 rounded bg-warn-soft px-1.5 py-0.5 text-[11px] font-medium text-warn">
                        due {b.dueOn}
                      </span>
                    )}
                  </>
                }
                subtitle={`${b.billDate} · ${b.customer}`}
                right={formatPaise(b.net)}
                rightSub={b.due > 0 ? `due ${formatPaise(b.due)}` : "settled"}
                lines={
                  <>
                    <span>
                      {b.products} product{b.products === 1 ? "" : "s"}
                    </span>
                    <span>{b.cartons || "—"} cartons</span>
                    {b.discountPct > 0 ? (
                      <span className="text-warn">discount {b.discountPct}%</span>
                    ) : null}
                    {b.returned ? <span>returned {formatPaise(b.returned)}</span> : null}
                  </>
                }
                actions={
                  <>
                    <input
                      type="checkbox"
                      checked={picked.has(b.id)}
                      onChange={() => toggle(b.id)}
                      className="h-3.5 w-3.5"
                      aria-label={`Select bill ${b.billNo}`}
                    />
                    <div className="ml-auto flex gap-1.5">
                      <Link href={`/outgoing/print?ids=${b.id}`} target="_blank" className={btnGhostCls} title="Print this bill">
                        <Printer size={13} />
                      </Link>
                      <Link href={`/outgoing/${recordSlug(b.id, b.customer, b.billDate)}`} className={btnGhostCls} title="View & print">
                        <Eye size={13} />
                      </Link>
                      {isAdmin && (
                        <>
                          <Link href={`/outgoing/new?edit=${b.id}`} className={btnGhostCls}>
                            <Pencil size={13} />
                          </Link>
                          <button onClick={() => remove(b)} disabled={pending} className={btnGhostCls}>
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </>
                }
              />
            ))}
        </CardList>
        </>
      )}
    </div>
  );
}
