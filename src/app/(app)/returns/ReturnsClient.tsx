"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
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
import { DateRange, KpiRow, inRange } from "@/components/DateRange";
import { deleteReturnAction } from "./actions";

type Row = {
  id: number;
  returnDate: string;
  customer: string;
  customerId: number;
  billNo: string;
  billDate: string;
  total: number;
  refund: number;
  credit: number;
  pieces: number;
  lineCount: number;
  note: string;
};

type Sort = "latest" | "oldest" | "highValue" | "lowValue";

const SORTS: { id: Sort; label: string }[] = [
  { id: "latest", label: "Latest" },
  { id: "oldest", label: "Oldest" },
  { id: "highValue", label: "Highest value" },
  { id: "lowValue", label: "Lowest value" },
];

export default function ReturnsClient({
  rows,
  customers,
  isAdmin,
  fyLabel,
}: {
  rows: Row[];
  customers: string[];
  isAdmin: boolean;
  fyLabel: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  const [q, setQ] = useState("");
  const [party, setParty] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<Sort>("latest");

  // filter first, sort last — so the sort always describes what you can see
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (party && r.customer !== party) return false;
      if (!inRange(r.returnDate, from, to)) return false;
      if (!needle) return true;
      return (
        r.customer.toLowerCase().includes(needle) ||
        r.billNo.toLowerCase().includes(needle) ||
        r.note.toLowerCase().includes(needle)
      );
    });

    const out = [...list];
    switch (sort) {
      case "oldest":
        out.sort((a, b) => a.returnDate.localeCompare(b.returnDate) || a.id - b.id);
        break;
      case "highValue":
        out.sort((a, b) => b.total - a.total);
        break;
      case "lowValue":
        out.sort((a, b) => a.total - b.total);
        break;
      default:
        out.sort((a, b) => b.returnDate.localeCompare(a.returnDate) || b.id - a.id);
    }
    return out;
  }, [rows, q, party, from, to, sort]);

  const totalValue = shown.reduce((s, r) => s + r.total, 0);
  const totalPieces = shown.reduce((s, r) => s + r.pieces, 0);
  const customersAffected = new Set(shown.map((r) => r.customerId)).size;

  function remove(r: Row) {
    if (
      !confirm(
        `Delete this return of ${formatPaise(r.total)} against bill ${r.billNo}?\n\n` +
          `The ${r.pieces} piece(s) will come back OUT of stock and the bill's due will go up again.`,
      )
    )
      return;
    start(async () => {
      const res = await deleteReturnAction(r.id);
      setResult(res);
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Returns"
        subtitle={`Goods sent back by customers · ${fyLabel}`}
      >
                    <Link href="/returns/new" className={btnCls}>
            <span className="inline-flex items-center gap-1.5">
              <Plus size={14} /> New return
            </span>
          </Link>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <KpiRow
        items={[
          { label: "Returns", value: String(shown.length) },
          { label: "Value returned", value: formatPaise(totalValue), tone: "text-warn" },
          { label: "Pieces back in stock", value: totalPieces.toLocaleString("en-IN") },
          { label: "Customers", value: String(customersAffected) },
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
            placeholder="Search customer, bill no. or note"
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
        <Empty
          title="No returns"
          hint="When a customer sends goods back, record it here so stock and their due both correct themselves."
        />
      ) : (
        <>
        <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
          <table className="w-full min-w-[760px] text-[13px]">
            <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Customer</th>
                <th className="px-3 py-2 font-medium">Against bill</th>
                <th className="px-3 py-2 text-right font-medium">Items</th>
                <th className="px-3 py-2 text-right font-medium">Pieces</th>
                <th className="px-3 py-2 text-right font-medium">Value</th>
                  <th className="px-3 py-2 text-right font-medium">Refunded</th>
                  <th className="px-3 py-2 text-right font-medium">On account</th>
                <th className="px-3 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((r) => (
                <tr key={r.id} className="hover:bg-surface-2">
                  <td className="tabular whitespace-nowrap px-3 py-2">{r.returnDate}</td>
                  <td className="px-3 py-2">{r.customer}</td>
                  <td className="px-3 py-2">
                    <span className="font-medium">{r.billNo || "—"}</span>
                    <span className="ml-1.5 text-[11px] text-ink-subtle">{r.billDate}</span>
                  </td>
                  <td className="tabular px-3 py-2 text-right">{r.lineCount}</td>
                  <td className="tabular px-3 py-2 text-right">{r.pieces}</td>
                  <td className="tabular px-3 py-2 text-right font-medium text-warn">
                    {formatPaise(r.total)}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-neg">
                    {r.refund ? formatPaise(r.refund) : "—"}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-warn">
                    {r.credit ? formatPaise(r.credit) : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {isAdmin && (
                        <>
                          <Link
                            href={`/returns/new?edit=${r.id}`}
                            className={btnGhostCls}
                            title="Edit return"
                          >
                            <Pencil size={14} />
                          </Link>
                          <button
                            onClick={() => remove(r)}
                            disabled={pending}
                            className={btnGhostCls}
                            title="Delete return"
                          >
                            <Trash2 size={14} className="text-neg" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border bg-surface-2 text-[12px] font-medium">
              <tr>
                <td colSpan={4} className="px-3 py-2">
                  {shown.length} return{shown.length === 1 ? "" : "s"}
                </td>
                <td className="tabular px-3 py-2 text-right">{totalPieces}</td>
                <td className="tabular px-3 py-2 text-right text-warn">
                  {formatPaise(totalValue)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <CardList>

            {shown.map((r) => (
              <Card
                key={r.id}
                title={r.customer}
                subtitle={`${r.returnDate} · against ${r.billNo || "—"} (${r.billDate})`}
                right={formatPaise(r.total)}
                rightTone="text-warn"
                rightSub={`${r.lineCount} item${r.lineCount === 1 ? "" : "s"} · ${r.pieces} pcs`}
                lines={
                  <>
                    {r.refund ? <span className="text-neg">refunded {formatPaise(r.refund)}</span> : null}
                    {r.credit ? <span className="text-warn">on account {formatPaise(r.credit)}</span> : null}
                  </>
                }
                actions={
                  isAdmin && (
                    <div className="ml-auto flex gap-1">
                      <Link href={`/returns/new?edit=${r.id}`} className={btnGhostCls} title="Edit return">
                        <Pencil size={14} />
                      </Link>
                      <button onClick={() => remove(r)} disabled={pending} className={btnGhostCls} title="Delete return">
                        <Trash2 size={14} className="text-neg" />
                      </button>
                    </div>
                  )
                }
              />
            ))}
        </CardList>
        </>
      )}

      <p className="flex items-start gap-1.5 text-[11px] text-ink-subtle">
        <RotateCcw size={12} className="mt-0.5 shrink-0" />
        A return puts goods back into sellable stock and lowers the bill&rsquo;s due. Stock
        written off is{" "}
        <Link href="/damage" className="underline">
          damage &amp; loss
        </Link>
        , and a wrong item handed over is a stock correction on the same page.
      </p>
    </div>
  );
}
