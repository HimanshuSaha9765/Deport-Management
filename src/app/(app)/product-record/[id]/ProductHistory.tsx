"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import {
  Empty,
  PageHeader,
  btnCls,
  btnGhostCls,
  inputCls,
} from "@/components/ui";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";
import PrintHeader, { type Company } from "@/components/PrintHeader";

type Row = {
  id: number;
  date: string;
  source: string;
  direction: string;
  party: string;
  billNo: string;
  billId: number | null;
  boxes: number | null;
  piecesPerBox: number | null;
  loose: number | null;
  pieces: number;
  rate: number;
  running: number;
  note: string;
};

type Kpi = {
  opening: number;
  incoming: number;
  outgoing: number;
  returned: number;
  damaged: number;
  corrected: number;
  closing: number;
  inValue: number;
  outValue: number;
  avgBuy: number;
  avgSell: number;
};

/**
 * One row per source, named the way the rest of the app names it. The label
 * is never guessed from the sign of `pieces` — a correction can go either way
 * and a return always comes in, so the source has to be carried explicitly.
 */
const SOURCES: Record<string, { label: string; cls: string }> = {
  purchase: { label: "incoming", cls: "bg-pos-soft text-pos" },
  sale: { label: "outgoing", cls: "bg-brand-soft text-brand" },
  return: { label: "returned", cls: "bg-warn-soft text-warn" },
  damage: { label: "damage", cls: "bg-neg-soft text-neg" },
  adjustment: { label: "correction", cls: "bg-surface-2 text-ink-muted" },
  opening: { label: "opening", cls: "bg-surface-2 text-ink-subtle" },
};

const FILTERS = [
  ["all", "Everything"],
  ["purchase", "Incoming"],
  ["sale", "Outgoing"],
  ["return", "Returned"],
  ["damage", "Damage"],
  ["adjustment", "Corrections"],
] as const;

export default function ProductHistory({
  product,
  rows,
  kpi,
  from,
  to,
  fyLabel,
  company,
}: {
  product: { id: number; name: string; category: string };
  rows: Row[];
  kpi: Kpi;
  from: string;
  to: string;
  fyLabel: string;
  company: Company;
}) {
  const router = useRouter();
  const [dFrom, setDFrom] = useState(from);
  const [dTo, setDTo] = useState(to);
  const [source, setSource] = useState<string>("all");
  const [newestFirst, setNewestFirst] = useState(true);

  const shown = useMemo(() => {
    const list =
      source === "all" ? rows : rows.filter((r) => r.source === source);
    // the running stock is only meaningful oldest-first, so the server computes
    // it in entry order (date asc, then the order movements were entered).
    // Display is a separate question — but a day's entries must ALWAYS read in
    // entry order. `[...list].reverse()` used to flip within the day too, so
    // an incoming saved after an outgoing appeared ABOVE it with a running
    // stock figure that made the day read backwards (request 17, item 3).
    if (!newestFirst) return list; // already entry order from the server
    return [...list].sort((a, b) =>
      a.date === b.date ? a.id - b.id : a.date < b.date ? 1 : -1,
    );
  }, [rows, source, newestFirst]);

  function apply() {
    const q = new URLSearchParams();
    if (dFrom) q.set("from", dFrom);
    if (dTo) q.set("to", dTo);
    router.push(
      `/product-record/${recordSlug(product.id, product.name, "")}?${q}`,
    );
  }

  const tiles = [
    { label: "Opening", value: kpi.opening, tone: "text-ink-muted" },
    { label: "Incoming", value: kpi.incoming, tone: "text-pos" },
    { label: "Outgoing", value: kpi.outgoing, tone: "text-brand" },
    { label: "Returned", value: kpi.returned, tone: "text-warn" },
    { label: "Damage", value: kpi.damaged, tone: "text-neg" },
    { label: "Corrections", value: kpi.corrected, tone: "text-ink-muted" },
    { label: "Closing stock", value: kpi.closing, tone: "text-ink" },
  ];

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <Link href="/product-record" className={`${btnGhostCls} inline-flex`}>
          <span className="inline-flex items-center gap-1.5">
            <ArrowLeft size={14} /> Product record
          </span>
        </Link>

        <PageHeader
          title={product.name}
          subtitle={`${product.category || "Uncategorised"} · every movement, not just the latest`}
        >
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Save as PDF
            </span>
          </button>
        </PageHeader>

        {/* ── KPIs for the window actually shown ───────────────────── */}
        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4 lg:grid-cols-7">
          {tiles.map((t) => (
            <div key={t.label} className="bg-surface px-3 py-2.5">
              <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
                {t.label}
              </div>
              <div
                className={`tabular mt-1 text-[17px] font-semibold ${t.tone}`}
              >
                {t.value.toLocaleString("en-IN")}
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-4">
          <div className="bg-surface px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
              Bought in window
            </div>
            <div className="tabular mt-1 text-[15px] font-medium">
              {formatPaise(kpi.inValue)}
            </div>
          </div>
          <div className="bg-surface px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
              Sold in window
            </div>
            <div className="tabular mt-1 text-[15px] font-medium">
              {formatPaise(kpi.outValue)}
            </div>
          </div>
          <div className="bg-surface px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
              Avg purchase rate
            </div>
            <div className="tabular mt-1 text-[15px] font-medium">
              {formatPaise(kpi.avgBuy)}
            </div>
          </div>
          <div className="bg-surface px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
              Avg selling rate
            </div>
            <div className="tabular mt-1 text-[15px] font-medium">
              {formatPaise(kpi.avgSell)}
            </div>
          </div>
        </div>

        {/* ── filters ──────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-[11px] text-ink-muted">From</span>
            <input
              type="date"
              value={dFrom}
              onChange={(e) => setDFrom(e.target.value)}
              className={inputCls}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-[11px] text-ink-muted">To</span>
            <input
              type="date"
              value={dTo}
              onChange={(e) => setDTo(e.target.value)}
              className={inputCls}
            />
          </label>
          <button onClick={apply} className={btnCls}>
            Apply
          </button>
          {(dFrom || dTo) && (
            <button
              onClick={() => {
                setDFrom("");
                setDTo("");
                router.push(
                  `/product-record/${recordSlug(product.id, product.name, "")}`,
                );
              }}
              className={btnGhostCls}
            >
              All time
            </button>
          )}
          <button
            onClick={() => setNewestFirst((v) => !v)}
            className={btnGhostCls}
          >
            {newestFirst ? "Newest first" : "Oldest first"}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSource(id)}
              className={
                source === id
                  ? "rounded-md border border-brand bg-brand px-2.5 py-1 text-[12px] font-medium text-white"
                  : "rounded-md border border-border bg-surface px-2.5 py-1 text-[12px] text-ink-muted hover:border-brand"
              }
            >
              {label}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <Empty
            title="Nothing moved"
            hint="This product has no movements in the window you picked."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full min-w-[920px] text-[13px]">
              <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">What</th>
                  <th className="px-3 py-2 font-medium">Party</th>
                  <th className="px-3 py-2 font-medium">Bill</th>
                  <th className="px-3 py-2 text-right font-medium">In</th>
                  <th className="px-3 py-2 text-right font-medium">Out</th>
                  <th className="px-3 py-2 text-right font-medium">Rate</th>
                  <th className="px-3 py-2 text-right font-medium">
                    Stock after
                  </th>
                  <th className="px-3 py-2 font-medium">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((r) => {
                  const kind = SOURCES[r.source] ?? {
                    label: r.source,
                    cls: "bg-surface-2 text-ink-muted",
                  };
                  return (
                    <tr
                      key={`${r.source}-${r.id}`}
                      className="hover:bg-surface-2"
                    >
                      <td className="tabular whitespace-nowrap px-3 py-2">
                        {r.date}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${kind.cls}`}
                        >
                          {kind.label}
                        </span>
                      </td>
                      <td className="max-w-[200px] truncate px-3 py-2">
                        {r.party}
                      </td>
                      <td className="px-3 py-2 text-ink-muted">
                        {r.billNo || "—"}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-pos">
                        {r.pieces > 0 ? r.pieces.toLocaleString("en-IN") : ""}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-neg">
                        {r.pieces < 0
                          ? Math.abs(r.pieces).toLocaleString("en-IN")
                          : ""}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-ink-muted">
                        {r.rate ? formatPaise(r.rate) : "—"}
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium">
                        {r.running.toLocaleString("en-IN")}
                      </td>
                      <td className="max-w-[200px] truncate px-3 py-2 text-[11px] text-ink-subtle">
                        {r.note}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── print ────────────────────────────────────────────────────── */}
      <div className="print-area hidden">
        <PrintHeader company={company} />
        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>{product.name}</strong>
            {product.category ? ` · ${product.category}` : ""}
          </div>
          <div>
            {from || to
              ? `${from || "start"} to ${to || "today"}`
              : `All time · ${fyLabel}`}
          </div>
        </div>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {[
                "Sr",
                "Date",
                "What",
                "Party",
                "Bill",
                "In",
                "Out",
                "Rate",
                "Stock after",
              ].map((h) => (
                <th
                  key={h}
                  className="border border-black px-1.5 py-1 text-left font-semibold"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={`p-${r.source}-${r.id}`}>
                <td className="border border-black px-1.5 py-1">{i + 1}</td>
                <td className="border border-black px-1.5 py-1">{r.date}</td>
                <td className="border border-black px-1.5 py-1">
                  {(SOURCES[r.source] ?? { label: r.source }).label}
                </td>
                <td className="border border-black px-1.5 py-1">{r.party}</td>
                <td className="border border-black px-1.5 py-1">{r.billNo}</td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {r.pieces > 0 ? r.pieces : ""}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {r.pieces < 0 ? Math.abs(r.pieces) : ""}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {r.rate ? formatPaise(r.rate) : ""}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {r.running}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-2 text-[11px]">
          Opening {kpi.opening} · incoming {kpi.incoming} · outgoing{" "}
          {kpi.outgoing} · returned {kpi.returned} · damage {kpi.damaged} ·
          corrections {kpi.corrected} · <strong>closing {kpi.closing}</strong>
        </div>
      </div>
    </div>
  );
}
