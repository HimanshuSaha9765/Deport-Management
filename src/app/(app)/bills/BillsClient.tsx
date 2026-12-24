"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Printer, Search } from "lucide-react";
import { Empty, PageHeader, btnGhostCls, inputCls } from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";
import { DateRange, KpiRow, inRange } from "@/components/DateRange";
import PrintHeader from "@/components/PrintHeader";

type Row = {
  id: number;
  billNo: string;
  billDate: string;
  customerId: number;
  customer: string;
  gross: number;
  net: number;
  discountPct: number;
  returned: number;
  adjusted: number;
  paid: number;
  due: number;
  settledOn: string | null;
  creditDays: number;
  dueOn: string | null;
  status: "cleared" | "overdue" | "pending";
  ageDays: number;
  daysToClear: number | null;
};

type Sort = "latest" | "oldest" | "highDue" | "longestOverdue" | "slowestToClear";

const SORTS: { id: Sort; label: string }[] = [
  { id: "latest", label: "Latest" },
  { id: "oldest", label: "Oldest" },
  { id: "highDue", label: "Highest due" },
  { id: "longestOverdue", label: "Longest overdue" },
  { id: "slowestToClear", label: "Slowest to clear" },
];

export default function BillsClient({
  rows,
  customers,
  company,
  fyLabel,
  allYears,
}: {
  rows: Row[];
  customers: string[];
  company: { name: string; address: string ; show?: boolean };
  fyLabel: string;
  allYears: boolean;
}) {
  const [q, setQ] = useState("");
  const [party, setParty] = useState("");
  const [status, setStatus] = useState<"" | "cleared" | "pending" | "overdue">("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<Sort>("latest");

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (party && r.customer !== party) return false;
      if (status && r.status !== status) return false;
      if (!inRange(r.billDate, from, to)) return false;
      if (!needle) return true;
      return (
        r.customer.toLowerCase().includes(needle) || r.billNo.toLowerCase().includes(needle)
      );
    });

    const out = [...list];
    switch (sort) {
      case "oldest":
        out.sort((a, b) => a.billDate.localeCompare(b.billDate) || a.id - b.id);
        break;
      case "highDue":
        out.sort((a, b) => b.due - a.due);
        break;
      case "longestOverdue":
        out.sort(
          (a, b) =>
            (b.status === "overdue" ? b.ageDays : -1) -
            (a.status === "overdue" ? a.ageDays : -1),
        );
        break;
      case "slowestToClear":
        out.sort((a, b) => (b.daysToClear ?? -1) - (a.daysToClear ?? -1));
        break;
      default:
        out.sort((a, b) => b.billDate.localeCompare(a.billDate) || b.id - a.id);
    }
    return out;
  }, [rows, q, party, status, from, to, sort]);

  const totalGross = shown.reduce((s, r) => s + r.net, 0);
  const totalDue = shown.reduce((s, r) => s + r.due, 0);
  const overdue = shown.filter((r) => r.status === "overdue");
  const cleared = shown.filter((r) => r.status === "cleared");
  const avgClear = cleared.length
    ? Math.round(
        cleared.reduce((s, r) => s + (r.daysToClear ?? 0), 0) / cleared.length,
      )
    : 0;

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <PageHeader
          title="Bill list"
          subtitle={`Cleared, pending and overdue · ${allYears ? "all years" : fyLabel}`}
        >
          <Link href={allYears ? "/bills" : "/bills?years=all"} className={btnGhostCls}>
            {allYears ? `Only ${fyLabel}` : "All years"}
          </Link>
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Save as PDF
            </span>
          </button>
        </PageHeader>

        <KpiRow
          items={[
            { label: "Bills", value: String(shown.length) },
            { label: "Billed", value: formatPaise(totalGross) },
            { label: "Still due", value: formatPaise(totalDue), tone: "text-neg" },
            {
              label: "Overdue",
              value: `${overdue.length} · ${formatPaise(
                overdue.reduce((s, r) => s + r.due, 0),
              )}`,
              tone: overdue.length ? "text-neg" : "",
            },
            { label: "Avg days to clear", value: avgClear ? `${avgClear}` : "—" },
          ]}
        />

        <div className="flex flex-wrap items-end gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle"
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search customer or bill no."
              className={`${inputCls} pl-8`}
            />
          </div>

          <select value={party} onChange={(e) => setParty(e.target.value)} className={inputCls}>
            <option value="">All customers</option>
            {customers.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className={inputCls}
          >
            <option value="">Any status</option>
            <option value="pending">Pending</option>
            <option value="overdue">Overdue</option>
            <option value="cleared">Cleared</option>
          </select>

          <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SORTS.map((o) => (
            <button
              key={o.id}
              onClick={() => setSort(o.id)}
              className={
                sort === o.id
                  ? "rounded-md border border-brand bg-brand px-2.5 py-1 text-[12px] font-medium text-white"
                  : "rounded-md border border-border bg-surface px-2.5 py-1 text-[12px] text-ink-muted hover:border-brand"
              }
            >
              {o.label}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <Empty title="No bills match" hint="Loosen the filters above." />
        ) : (
          <>
          <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
            <table className="w-full min-w-[1080px] text-[13px]">
              <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Bill no.</th>
                  <th className="px-3 py-2 font-medium">Customer</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 text-center font-medium">Disc</th>
                  <th className="px-3 py-2 text-right font-medium">Returned</th>
                  <th className="px-3 py-2 text-right font-medium">Adjusted</th>
                  <th className="px-3 py-2 text-right font-medium">Paid</th>
                  <th className="px-3 py-2 text-right font-medium">Due</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 text-right font-medium">Due days</th>
                  <th className="px-3 py-2 font-medium">Cleared on</th>
                  <th className="px-3 py-2 text-right font-medium">Days to clear</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((r) => (
                  <tr
                    key={r.id}
                    className={
                      r.status === "overdue" ? "bg-neg-soft/30 hover:bg-neg-soft/50" : "hover:bg-surface-2"
                    }
                  >
                    <td className="tabular whitespace-nowrap px-3 py-2">{r.billDate}</td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/outgoing/${recordSlug(r.id, r.customer, r.billDate)}`}
                        className="font-medium text-brand hover:underline"
                      >
                        {r.billNo || r.id}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{r.customer}</td>
                    <td className="tabular px-3 py-2 text-right">{formatPaise(r.net)}</td>
                    <td className="px-3 py-2 text-center">
                      {r.discountPct > 0 ? (
                        <span className="rounded bg-warn-soft px-1.5 py-0.5 text-[11px] font-medium text-warn">
                          {r.discountPct}%
                        </span>
                      ) : (
                        <span className="text-ink-subtle">—</span>
                      )}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-warn">
                      {r.returned ? formatPaise(r.returned) : "—"}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-warn">
                      {r.adjusted ? formatPaise(r.adjusted) : "—"}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-pos">
                      {r.paid ? formatPaise(r.paid) : "—"}
                    </td>
                    <td
                      className={`tabular px-3 py-2 text-right font-medium ${
                        r.due > 0 ? "text-neg" : "text-ink-subtle"
                      }`}
                    >
                      {r.due ? formatPaise(r.due) : "—"}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          r.status === "cleared"
                            ? "bg-pos-soft text-pos"
                            : r.status === "overdue"
                              ? "bg-neg-soft text-neg"
                              : "bg-warn-soft text-warn"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="tabular px-3 py-2 text-right">
                      {r.status === "cleared" ? "—" : r.ageDays}
                    </td>
                    <td className="tabular px-3 py-2">{r.settledOn ?? "—"}</td>
                    <td className="tabular px-3 py-2 text-right">{r.daysToClear ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-border bg-surface-2 text-[12px] font-medium">
                <tr>
                  <td colSpan={3} className="px-3 py-2">
                    {shown.length} bill{shown.length === 1 ? "" : "s"}
                  </td>
                  <td className="tabular px-3 py-2 text-right">{formatPaise(totalGross)}</td>
                  <td />
                  <td colSpan={3} />
                  <td className="tabular px-3 py-2 text-right text-neg">
                    {formatPaise(totalDue)}
                  </td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            </table>
          </div>
          <CardList>

            {shown.map((r) => (
              <Card
                key={r.id}
                title={
                  <Link href={`/outgoing/${recordSlug(r.id, r.customer, r.billDate)}`} className="font-medium text-brand hover:underline">
                    {r.billNo || r.id}
                  </Link>
                }
                subtitle={`${r.billDate} · ${r.customer}`}
                right={r.due ? formatPaise(r.due) : "—"}
                rightTone={r.due > 0 ? "text-neg" : "text-ink-subtle"}
                rightSub={
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                      r.status === "cleared"
                        ? "bg-pos-soft text-pos"
                        : r.status === "overdue"
                          ? "bg-neg-soft text-neg"
                          : "bg-warn-soft text-warn"
                    }`}
                  >
                    {r.status}
                  </span>
                }
                lines={
                  <>
                    <span>amount {formatPaise(r.net)}</span>
                    {r.discountPct > 0 ? (
                      <span className="text-warn">discount {r.discountPct}%</span>
                    ) : null}
                    <span className="text-pos">paid {r.paid ? formatPaise(r.paid) : "—"}</span>
                    {r.returned ? <span className="text-warn">returned {formatPaise(r.returned)}</span> : null}
                    {r.adjusted ? <span className="text-warn">adjusted {formatPaise(r.adjusted)}</span> : null}
                    {r.status !== "cleared" ? <span>{r.ageDays}d old</span> : null}
                    {r.settledOn ? <span>cleared {r.settledOn}</span> : null}
                  </>
                }
              />
            ))}
          </CardList>
          </>
        )}
      </div>

      {/* ── PDF ──────────────────────────────────────────────────────── */}
      <div className="print-area hidden">
        <PrintHeader company={{ ...company, show: company.show !== false }} />
        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>Bill list</strong>
            {party ? ` · ${party}` : ""}
            {status ? ` · ${status}` : ""} · {allYears ? "all years" : fyLabel}
          </div>
          <div>
            Due: <strong>{formatPaise(totalDue)}</strong>
          </div>
        </div>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {["Date", "Bill no.", "Customer", "Gross", "Paid", "Due", "Status", "Days"].map(
                (h) => (
                  <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={`p${r.id}`}>
                <td className="border border-black px-1.5 py-1">{r.billDate}</td>
                <td className="border border-black px-1.5 py-1">{r.billNo}</td>
                <td className="border border-black px-1.5 py-1">{r.customer}</td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(r.gross)}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(r.paid)}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(r.due)}
                </td>
                <td className="border border-black px-1.5 py-1">{r.status}</td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {r.status === "cleared" ? (r.daysToClear ?? "") : r.ageDays}
                </td>
              </tr>
            ))}
            <tr>
              <td colSpan={5} className="border border-black px-1.5 py-1 text-right font-bold">
                Total
              </td>
              <td className="border border-black px-1.5 py-1 text-right font-bold">
                {formatPaise(totalDue)}
              </td>
              <td colSpan={2} className="border border-black" />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
