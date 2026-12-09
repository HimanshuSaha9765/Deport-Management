"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { Empty, PageHeader, btnGhostCls, inputCls } from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";

export type LedgerRow = {
  move_id: number;
  move_date: string;
  kind: string;
  direction: "in" | "out";
  source: "purchase" | "sale" | "return" | "adjustment" | "damage" | "opening";
  note: string | null;
  party: string;
  bill_no: string | null;
  bill_id: number | null;
  boxes: number | null;
  pieces_per_box: number | null;
  loose_pieces: number | null;
  cartons: number | null;
  pieces: number;
  rate_paise: number;
  running_stock: number;
};

type Sort = "oldest" | "latest" | "highPieces" | "lowPieces";

const SORTS: { id: Sort; label: string }[] = [
  { id: "oldest", label: "Oldest first" },
  { id: "latest", label: "Latest first" },
  { id: "highPieces", label: "High pieces" },
  { id: "lowPieces", label: "Low pieces" },
];

export default function ProductLedger({
  productName,
  category,
  depotName,
  fyLabel,
  openingStock,
  rows,
}: {
  productName: string;
  category: string;
  depotName: string;
  fyLabel: string;
  openingStock: number;
  rows: LedgerRow[];
}) {
  const router = useRouter();
  const [dir, setDir] = useState<"all" | "in" | "out" | "return" | "adjustment" | "damage">("all");
  const [sort, setSort] = useState<Sort>("oldest");

  const shown = useMemo(() => {
    // "in"/"out" are plain purchases and sales; returns, adjustments and
    // damage are asked for by name, never lumped in with them
    const list =
      dir === "all"
        ? [...rows]
        : dir === "in"
          ? rows.filter((r) => r.source === "purchase")
          : dir === "out"
            ? rows.filter((r) => r.source === "sale")
            : rows.filter((r) => r.source === dir);
    // Same day: NEVER re-sort by entry id — the database already returns
    // incoming before outgoing within a day (migration 37). Sorting only by
    // date (a stable sort) preserves that order; comparing move_id here is
    // what brought outgoing-back-in-front after 37 shipped.
    const byDate = (a: LedgerRow, b: LedgerRow) =>
      a.move_date < b.move_date ? -1 : a.move_date > b.move_date ? 1 : 0;
    switch (sort) {
      case "latest":
        // days newest first, but WITHIN a day keep the database's order
        // (incoming before outgoing, migration 37)
        return list.sort((a, b) =>
          a.move_date < b.move_date ? 1 : a.move_date > b.move_date ? -1 : 0,
        );
      case "highPieces":
        return list.sort((a, b) => Math.abs(b.pieces) - Math.abs(a.pieces));
      case "lowPieces":
        return list.sort((a, b) => Math.abs(a.pieces) - Math.abs(b.pieces));
      default:
        return list.sort(byDate);
    }
  }, [rows, dir, sort]);

  const sum = (f: (r: LedgerRow) => boolean) =>
    rows.filter(f).reduce((s, r) => s + Math.abs(r.pieces), 0);

  const totalIn = sum((r) => r.source === "purchase");
  const totalOut = sum((r) => r.source === "sale");
  const totalReturned = sum((r) => r.source === "return");
  const totalDamaged = sum((r) => r.source === "damage");
  const closing = rows.length ? rows[rows.length - 1].running_stock : openingStock;
  // NB: `rows` arrives from fn_product_ledger already in date order, so the
  // last one is the true closing figure regardless of how the table is sorted.

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <PageHeader title={productName} subtitle={`${category} · ${depotName} · ${fyLabel}`}>
          <button onClick={() => router.push("/products")} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft size={14} /> All products
            </span>
          </button>
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Print
            </span>
          </button>
        </PageHeader>

        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Opening stock", value: openingStock, tone: "" },
            { label: "Purchased in", value: totalIn, tone: "text-pos" },
            { label: "Sold out", value: totalOut, tone: "text-neg" },
            { label: "Returned back", value: totalReturned, tone: "text-warn" },
            { label: "Damaged / lost", value: totalDamaged, tone: "text-neg" },
            { label: "Closing stock", value: closing, tone: "" },
          ].map((c) => (
            <div key={c.label} className="rounded-lg border border-border bg-surface p-3">
              <div className="text-[11px] uppercase tracking-wide text-ink-subtle">{c.label}</div>
              <div className={`tabular mt-1 text-lg font-medium ${c.tone}`}>{c.value}</div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(["all", "in", "out", "return", "adjustment", "damage"] as const).map((d) => (
            <button
              key={d}
              onClick={() => setDir(d)}
              className={`rounded-md border px-2.5 py-1 text-[12px] capitalize ${
                dir === d
                  ? "border-brand bg-brand-soft text-brand"
                  : "border-border text-ink-muted hover:bg-bg"
              }`}
            >
              {
                {
                  all: "All movements",
                  in: "Incoming",
                  out: "Outgoing",
                  return: "Returns",
                  adjustment: "Corrections",
                  damage: "Damage",
                }[d]
              }
            </button>
          ))}

          <span className="ml-3 text-[11px] uppercase tracking-wide text-ink-subtle">Sort</span>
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
        </div>

        {sort !== "oldest" && (
          <div className="rounded-lg border border-border bg-warn-soft/40 px-3 py-2 text-[12px] text-ink-muted">
            The Stock column is the running balance in date order. While another sort is
            applied it stays attached to its own movement, so it will not read top to bottom.
          </div>
        )}

        {shown.length === 0 ? (
          <Empty
            title={`No movement in ${fyLabel}`}
            hint="Opening stock is carried from earlier years — stock never resets."
          />
        ) : (
          <>
          <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
            <table className="w-full min-w-[1040px] text-[13px]">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Customer / Supplier</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 font-medium">Bill no.</th>
                  <th className="px-3 py-2 text-right font-medium">Boxes</th>
                  <th className="px-3 py-2 text-right font-medium">Pcs/box</th>
                  <th className="px-3 py-2 text-right font-medium">Loose</th>
                  <th className="px-3 py-2 text-right font-medium">Cartons</th>
                  <th className="px-3 py-2 text-right font-medium">Pieces</th>
                  <th className="px-3 py-2 text-right font-medium">Rate</th>
                  <th className="px-3 py-2 text-right font-medium">Stock</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-border bg-bg/60 text-ink-muted">
                  <td className="px-3 py-1.5 text-[12px]" colSpan={10}>
                    Opening stock carried into {fyLabel}
                  </td>
                  <td className="tabular px-3 py-1.5 text-right font-medium">{openingStock}</td>
                </tr>
                {shown.map((r) => (
                  <tr
                    key={r.move_id}
                    className={`border-b border-border last:border-0 ${
                      r.source === "return"
                        ? "bg-warn-soft/40"
                        : r.source === "damage"
                          ? "bg-neg-soft/60"
                          : r.direction === "in"
                            ? "bg-pos-soft/40"
                            : "bg-neg-soft/40"
                    }`}
                  >
                    <td className="tabular px-3 py-2">{r.move_date}</td>
                    <td className="px-3 py-2">{r.party}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          r.source === "return"
                            ? "bg-warn-soft text-warn"
                            : r.source === "adjustment"
                              ? "bg-brand-soft text-brand"
                              : r.source === "damage"
                                ? "bg-neg-soft text-neg"
                                : r.direction === "in"
                                  ? "bg-pos-soft text-pos"
                                  : "bg-neg-soft text-neg"
                        }`}
                      >
                        {
                          {
                            purchase: "Incoming",
                            sale: "Outgoing",
                            return: "Returned",
                            adjustment: "correction",
                            damage: "Damage",
                            opening: "Opening",
                          }[r.source]
                        }
                      </span>
                      {r.source === "damage" && r.note && (
                        <span className="ml-1.5 text-[11px] capitalize text-ink-subtle">
                          {r.note}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {r.bill_id && r.source === "purchase" ? (
                        <Link
                          href={`/incoming/${recordSlug(r.bill_id, r.party, r.move_date)}`}
                          className="text-brand hover:underline"
                        >
                          {r.bill_no ?? r.bill_id}
                        </Link>
                      ) : r.bill_id && (r.source === "sale" || r.source === "return") ? (
                        <Link
                          href={`/outgoing/${recordSlug(r.bill_id, r.party, r.move_date)}`}
                          className="text-brand hover:underline"
                        >
                          {r.bill_no ?? r.bill_id}
                        </Link>
                      ) : (
                        (r.bill_no ?? "—")
                      )}
                    </td>
                    <td className="tabular px-3 py-2 text-right">{r.boxes || "—"}</td>
                    <td className="tabular px-3 py-2 text-right">{r.pieces_per_box || "—"}</td>
                    <td className="tabular px-3 py-2 text-right">{r.loose_pieces || "—"}</td>
                    <td className="tabular px-3 py-2 text-right">{r.cartons || "—"}</td>
                    <td
                      className={`tabular px-3 py-2 text-right font-medium ${
                        r.direction === "in" ? "text-pos" : "text-neg"
                      }`}
                    >
                      {r.pieces > 0 ? `+${r.pieces}` : r.pieces}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-ink-muted">
                      {r.rate_paise ? formatPaise(r.rate_paise) : "—"}
                    </td>
                    <td className="tabular px-3 py-2 text-right font-medium">
                      {r.running_stock}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CardList>

                <div className="rounded-lg border border-border bg-bg/60 p-3 text-[12px] text-ink-muted">
                  Opening stock carried into {fyLabel} ·{" "}
                  <span className="tabular font-medium">{openingStock}</span>
                </div>
                {shown.map((r) => (
                  <Card
                    key={r.move_id}
                    title={r.party}
                    subtitle={r.move_date}
                    right={r.pieces > 0 ? `+${r.pieces}` : r.pieces}
                    rightTone={r.direction === "in" ? "text-pos" : "text-neg"}
                    rightSub={`stock ${r.running_stock}`}
                    className={
                      r.source === "return"
                        ? "bg-warn-soft/40"
                        : r.source === "damage"
                          ? "bg-neg-soft/60"
                          : r.direction === "in"
                            ? "bg-pos-soft/40"
                            : "bg-neg-soft/40"
                    }
                    lines={
                      <>
                        <span className="capitalize">{r.source}</span>
                        <span>
                          {r.boxes || "—"} box · {r.pieces_per_box || "—"} pcs/box ·{" "}
                          {r.loose_pieces || "—"} loose
                        </span>
                        <span>{r.cartons || "—"} cartons</span>
                        <span>{r.rate_paise ? formatPaise(r.rate_paise) : "no rate"}</span>
                        {r.bill_id && r.source === "purchase" ? (
                          <Link href={`/incoming/${recordSlug(r.bill_id, r.party, r.move_date)}`} className="text-brand hover:underline">
                            {r.bill_no ?? r.bill_id}
                          </Link>
                        ) : r.bill_id && (r.source === "sale" || r.source === "return") ? (
                          <Link href={`/outgoing/${recordSlug(r.bill_id, r.party, r.move_date)}`} className="text-brand hover:underline">
                            {r.bill_no ?? r.bill_id}
                          </Link>
                        ) : (
                          <span>{r.bill_no ?? "—"}</span>
                        )}
                      </>
                    }
                  />
                ))}
          </CardList>
          </>
        )}
      </div>

      {/* print sheet */}
      <div className="print-area hidden">
        <div className="mb-3 text-center">
          <div className="text-[15px] font-semibold">{productName}</div>
          <div className="text-[11px]">
            {depotName} · {fyLabel} · opening {openingStock} · closing {closing}
          </div>
        </div>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {["Date", "Party", "Type", "Bill no.", "Pieces", "Rate", "Stock"].map((h) => (
                <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.move_id}>
                <td className="border border-black px-1.5 py-1">{r.move_date}</td>
                <td className="border border-black px-1.5 py-1">{r.party}</td>
                <td className="border border-black px-1.5 py-1">
                  {
                    {
                      purchase: "In",
                      sale: "Out",
                      return: "Returned",
                      adjustment: "Correction",
                      damage: "Damage",
                      opening: "Opening",
                    }[r.source]
                  }
                </td>
                <td className="border border-black px-1.5 py-1">{r.bill_no ?? "—"}</td>
                <td className="border border-black px-1.5 py-1 text-right">{r.pieces}</td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {r.rate_paise ? formatPaise(r.rate_paise) : "—"}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">{r.running_stock}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
