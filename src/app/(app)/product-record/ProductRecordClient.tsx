"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Printer, Search } from "lucide-react";
import { Empty, PageHeader, btnCls, btnGhostCls, inputCls } from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";
import { KpiRow } from "@/components/DateRange";
import PrintHeader from "@/components/PrintHeader";

type Row = {
  id: number;
  name: string;
  category: string;
  active: boolean;
  pieces: number;
  band: string | null;
  avgBuy: number;
  avgSell: number;
  value: number;
  lastMove: string | null;
  idleDays: number | null;
};

type Sort = "name" | "stockHigh" | "stockLow" | "valueHigh" | "idle";

const SORTS: { id: Sort; label: string }[] = [
  { id: "name", label: "Name" },
  { id: "stockHigh", label: "Most stock" },
  { id: "stockLow", label: "Least stock" },
  { id: "valueHigh", label: "Highest value" },
  { id: "idle", label: "Longest idle" },
];

const BAND_TONE: Record<string, string> = {
  low: "bg-neg-soft text-neg",
  enough: "bg-warn-soft text-warn",
  good: "bg-pos-soft text-pos",
  bulk: "bg-brand-soft text-brand",
};

export default function ProductRecordClient({
  rows,
  categories,
  company,
  depotName,
  fyLabel,
}: {
  rows: Row[];
  categories: string[];
  company: { name: string; address: string ; show?: boolean };
  depotName: string;
  fyLabel: string;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  // a second dropdown that narrows to one product, and only ever offers the
  // products inside the category already chosen above
  const [prod, setProd] = useState("");
  const [band, setBand] = useState("");
  const [stocked, setStocked] = useState<"" | "yes" | "no">("");
  const [sort, setSort] = useState<Sort>("name");

  const productsInCat = useMemo(
    () =>
      Array.from(
        new Set(rows.filter((r) => !cat || r.category === cat).map((r) => r.name)),
      ).sort((a, b) => a.localeCompare(b)),
    [rows, cat],
  );

  // exactly one product behind the filters is the signal to offer the ledger
  const chosen = useMemo(() => {
    if (!prod) return null;
    return rows.find((r) => r.name === prod) ?? null;
  }, [rows, prod]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (cat && r.category !== cat) return false;
      if (prod && r.name !== prod) return false;
      if (band && r.band !== band) return false;
      if (stocked === "yes" && r.pieces <= 0) return false;
      if (stocked === "no" && r.pieces > 0) return false;
      if (!needle) return true;
      return r.name.toLowerCase().includes(needle) || r.category.toLowerCase().includes(needle);
    });

    const out = [...list];
    switch (sort) {
      case "stockHigh":
        out.sort((a, b) => b.pieces - a.pieces);
        break;
      case "stockLow":
        out.sort((a, b) => a.pieces - b.pieces);
        break;
      case "valueHigh":
        out.sort((a, b) => b.value - a.value);
        break;
      case "idle":
        out.sort((a, b) => (b.idleDays ?? 99999) - (a.idleDays ?? 99999));
        break;
      default:
        out.sort((a, b) => a.name.localeCompare(b.name));
    }
    return out;
  }, [rows, q, cat, prod, band, stocked, sort]);

  const totalValue = shown.reduce((s, r) => s + r.value, 0);
  const totalPieces = shown.reduce((s, r) => s + r.pieces, 0);
  const lowCount = shown.filter((r) => r.band === "low").length;
  const idleCount = shown.filter((r) => (r.idleDays ?? 0) >= 90 && r.pieces > 0).length;

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <PageHeader
          title="Product record"
          subtitle={`Stock, value and movement · ${depotName} · ${fyLabel}`}
        >
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Save as PDF
            </span>
          </button>
        </PageHeader>

        <KpiRow
          items={[
            { label: "Products", value: String(shown.length) },
            { label: "Pieces held", value: totalPieces.toLocaleString("en-IN") },
            { label: "Stock value at cost", value: formatPaise(totalValue) },
            { label: "Low stock", value: String(lowCount), tone: lowCount ? "text-neg" : "" },
            { label: "Idle 90+ days", value: String(idleCount), tone: idleCount ? "text-warn" : "" },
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
              placeholder="Search product or category"
              className={`${inputCls} pl-8`}
            />
          </div>

          <select
            value={cat}
            onChange={(e) => {
              setCat(e.target.value);
              setProd(""); // the old product may not live in the new category
            }}
            className={inputCls}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select value={prod} onChange={(e) => setProd(e.target.value)} className={inputCls}>
            <option value="">{cat ? `All in ${cat}` : "All products"}</option>
            {productsInCat.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>

          {/* one product chosen, so offer the thing the user actually wants:
              every movement for it, without walking through Products first */}
          {chosen && (
            <Link
              href={`/product-record/${recordSlug(chosen.id, chosen.name, "")}`}
              className={btnCls}
            >
              <span className="inline-flex items-center gap-1.5">
                <Search size={14} /> Open full record
              </span>
            </Link>
          )}

          <select value={band} onChange={(e) => setBand(e.target.value)} className={inputCls}>
            <option value="">Any band</option>
            <option value="low">Low</option>
            <option value="enough">Enough</option>
            <option value="good">Good</option>
            <option value="bulk">Bulk</option>
          </select>

          <select
            value={stocked}
            onChange={(e) => setStocked(e.target.value as typeof stocked)}
            className={inputCls}
          >
            <option value="">Stocked or not</option>
            <option value="yes">In stock</option>
            <option value="no">Nothing left</option>
          </select>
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
          <Empty title="Nothing matches" hint="Loosen the filters above." />
        ) : (
          <>
          <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
            <table className="w-full min-w-[940px] text-[13px]">
              <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 font-medium">Category</th>
                  <th className="px-3 py-2 text-right font-medium">Stock</th>
                  <th className="px-3 py-2 font-medium">Band</th>
                  <th className="px-3 py-2 text-right font-medium">Avg buy</th>
                  <th className="px-3 py-2 text-right font-medium">Avg sell</th>
                  <th className="px-3 py-2 text-right font-medium">Value at cost</th>
                  <th className="px-3 py-2 font-medium">Last movement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-2">
                    <td className="px-3 py-2">
                      <Link
                        href={`/products/${recordSlug(r.id, r.name, "")}`}
                        className="font-medium text-brand hover:underline"
                      >
                        {r.name}
                      </Link>
                      {!r.active && (
                        <span className="ml-1.5 text-[11px] text-ink-subtle">inactive</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-ink-muted">{r.category}</td>
                    <td
                      className={`tabular px-3 py-2 text-right font-medium ${
                        r.pieces < 0 ? "text-neg" : ""
                      }`}
                    >
                      {r.pieces}
                    </td>
                    <td className="px-3 py-2">
                      {r.band ? (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium capitalize ${
                            BAND_TONE[r.band] ?? ""
                          }`}
                        >
                          {r.band}
                        </span>
                      ) : (
                        <span className="text-[11px] text-ink-subtle">no band set</span>
                      )}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-ink-muted">
                      {r.avgBuy ? formatPaise(r.avgBuy) : "—"}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-ink-muted">
                      {r.avgSell ? formatPaise(r.avgSell) : "—"}
                    </td>
                    <td className="tabular px-3 py-2 text-right font-medium">
                      {formatPaise(r.value)}
                    </td>
                    <td className="px-3 py-2">
                      {r.lastMove ? (
                        <>
                          <span className="tabular">{r.lastMove}</span>
                          {r.idleDays !== null && r.idleDays >= 90 && r.pieces > 0 && (
                            <span className="ml-1.5 text-[11px] text-warn">
                              {r.idleDays}d idle
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-ink-subtle">never moved</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-border bg-surface-2 text-[12px] font-medium">
                <tr>
                  <td colSpan={2} className="px-3 py-2">
                    {shown.length} product{shown.length === 1 ? "" : "s"}
                  </td>
                  <td className="tabular px-3 py-2 text-right">{totalPieces}</td>
                  <td colSpan={3} />
                  <td className="tabular px-3 py-2 text-right">{formatPaise(totalValue)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <CardList>

                {shown.map((r) => (
                  <Card
                    key={r.id}
                    title={
                      <Link href={`/products/${recordSlug(r.id, r.name, "")}`} className="font-medium text-brand hover:underline">
                        {r.name}
                      </Link>
                    }
                    subtitle={r.category}
                    right={r.pieces}
                    rightTone={r.pieces < 0 ? "text-neg" : ""}
                    rightSub={
                      r.band ? (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium capitalize ${
                            BAND_TONE[r.band] ?? ""
                          }`}
                        >
                          {r.band}
                        </span>
                      ) : (
                        <span className="text-[11px] text-ink-subtle">no band set</span>
                      )
                    }
                    lines={
                      <>
                        <span>avg buy {r.avgBuy ? formatPaise(r.avgBuy) : "—"}</span>
                        <span>avg sell {r.avgSell ? formatPaise(r.avgSell) : "—"}</span>
                        <span className="font-medium text-ink">value {formatPaise(r.value)}</span>
                        {r.lastMove ? (
                          <span>
                            last move {r.lastMove}
                            {r.idleDays !== null && r.idleDays >= 90 && r.pieces > 0 ? (
                              <span className="text-warn"> · {r.idleDays}d idle</span>
                            ) : null}
                          </span>
                        ) : (
                          <span>never moved</span>
                        )}
                      </>
                    }
                  />
                ))}
          </CardList>
          </>
        )}
      </div>

      {/* ── PDF, exactly as filtered ─────────────────────────────────── */}
      <div className="print-area hidden">
        <PrintHeader company={{ ...company, show: company.show !== false }} />
        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>Product record</strong>
            {cat ? ` · ${cat}` : ""}
            {band ? ` · ${band} stock` : ""}
          </div>
          <div>
            Value: <strong>{formatPaise(totalValue)}</strong>
          </div>
        </div>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {["Sr", "Product", "Category", "Stock", "Band", "Value", "Last movement"].map(
                (h) => (
                  <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={`p${r.id}`}>
                <td className="border border-black px-1.5 py-1 text-right">{i + 1}</td>
                <td className="border border-black px-1.5 py-1">{r.name}</td>
                <td className="border border-black px-1.5 py-1">{r.category}</td>
                <td className="border border-black px-1.5 py-1 text-right">{r.pieces}</td>
                <td className="border border-black px-1.5 py-1">{r.band ?? ""}</td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(r.value)}
                </td>
                <td className="border border-black px-1.5 py-1">{r.lastMove ?? "never"}</td>
              </tr>
            ))}
            <tr>
              <td colSpan={5} className="border border-black px-1.5 py-1 text-right font-bold">
                Total
              </td>
              <td className="border border-black px-1.5 py-1 text-right font-bold">
                {formatPaise(totalValue)}
              </td>
              <td className="border border-black" />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
