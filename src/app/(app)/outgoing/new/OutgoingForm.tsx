"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CornerDownRight, Package, Plus, Save, Trash2, TriangleAlert } from "lucide-react";
import {
  Banner,
  Field,
  PageHeader,
  btnCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import SearchableSelect from "@/components/SearchableSelect";
import { formatPaise, toPaise } from "@/lib/money";
import { todayIST } from "@/lib/date";
import {
  customerLastRatesAction,
  salesStockAsOfAction,
  saveSalesBillAction,
} from "../actions";

export type FormProduct = {
  id: number;
  categoryId: number;
  label: string;
  packings: number[];
  stock: number;
  avgSell: number | null;
  avgBuy: number | null;
};

type Row = {
  key: string;
  categoryId: string;
  productId: string;
  boxes: string;
  piecesPerBox: string;
  loose: string;
  cartons: string;
  group: string | null;
  rate: string;
};

type Existing = {
  id: number;
  customerId: number;
  billNo: string;
  billDate: string;
  note: string;
  discountPct: string;
  lines: {
    productId: number;
    boxes: string;
    piecesPerBox: string;
    loose: string;
    cartons: string;
    group: string | null;
    rate: string;
  }[];
};

const DRAFT_KEY = "dm_outgoing_draft";
const newKey = () => Math.random().toString(36).slice(2);

const emptyRow = (group: string | null = null): Row => ({
  key: newKey(),
  categoryId: "",
  productId: "",
  boxes: "",
  piecesPerBox: "",
  loose: "",
  cartons: "",
  group,
  rate: "",
});

/** pieces = boxes x pcs/box x cartons + loose. Loose is never multiplied. */
function piecesOf(r: Row): number {
  const boxes = Number(r.boxes) || 0;
  const ppb = Number(r.piecesPerBox) || 0;
  const cartons = Math.max(Number(r.cartons) || 1, 1);
  const loose = Number(r.loose) || 0;
  return boxes * ppb * cartons + loose;
}

export default function OutgoingForm({
  depotName,
  customers,
  categories,
  products,
  existing,
}: {
  depotName: string;
  customers: { id: number; name: string; phone: string | null }[];
  categories: { id: number; name: string }[];
  products: FormProduct[];
  existing: Existing | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  const today = todayIST();
  const [customerId, setCustomerId] = useState(String(existing?.customerId ?? ""));
  const [billNo, setBillNo] = useState(existing?.billNo ?? "");
  const [billDate, setBillDate] = useState(existing?.billDate ?? today);
  const [note, setNote] = useState(existing?.note ?? "");
  // Discount % on the bill (Request 20). The paise figure is DERIVED by the
  // bill recompute from the products' total, so the form only shows a live
  // preview — the stored books stay the single source of truth.
  const [discountPct, setDiscountPct] = useState(existing?.discountPct ?? "");
  const [rows, setRows] = useState<Row[]>(() => {
    if (existing) {
      return existing.lines.map((l) => {
        const p = products.find((x) => x.id === l.productId);
        return {
          key: newKey(),
          categoryId: String(p?.categoryId ?? ""),
          productId: String(l.productId),
          boxes: l.boxes === "0" ? "" : l.boxes,
          piecesPerBox: l.piecesPerBox === "0" ? "" : l.piecesPerBox,
          loose: l.loose === "0" ? "" : l.loose,
          cartons: l.cartons,
          group: l.group,
          rate: l.rate,
        };
      });
    }
    return [emptyRow()];
  });

  const productById = useMemo(
    () => Object.fromEntries(products.map((p) => [p.id, p])),
    [products],
  );

  /* ── stock, always read AS AT the bill date ── */
  const [stockBy, setStockBy] = useState<Record<number, number>>(() =>
    Object.fromEntries(products.map((p) => [p.id, p.stock])),
  );
  const [stockDate, setStockDate] = useState(billDate);

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(billDate)) return;
    let cancelled = false;
    salesStockAsOfAction(billDate, existing?.id).then((map) => {
      if (!cancelled) {
        setStockBy(map);
        setStockDate(billDate);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [billDate, existing?.id]);

  const stockOf = (id: number) => stockBy[id] ?? 0;

  // chained per-row running stock: the same product on several lines adds up
  // (line 2 of "abc" continues from line 1's result, not from shelf stock)
  const stockRun = useMemo(() => {
    const before: Record<string, number> = {};
    const after: Record<string, number> = {};
    const run: Record<number, number> = {};
    for (const r of rows) {
      const id = Number(r.productId);
      if (!id) continue;
      const qty = piecesOf(r);
      const b = run[id] ?? stockOf(id);
      const a = b - qty;
      run[id] = a;
      before[r.key] = b;
      after[r.key] = a;
    }
    return { before, after };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, stockBy]);

  /* ── rate suggestion: what this customer last paid ── */
  const [lastRates, setLastRates] = useState<Record<number, number>>({});
  useEffect(() => {
    if (!customerId) return setLastRates({});
    let cancelled = false;
    customerLastRatesAction(Number(customerId)).then((m) => {
      if (!cancelled) setLastRates(m);
    });
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  /* ── draft autosave ── */
  const restored = useRef(false);
  useEffect(() => {
    if (existing || restored.current) return;
    restored.current = true;
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    try {
      const d = JSON.parse(raw);
      if (d.rows?.length && confirm("An unsaved sales bill was found. Restore it?")) {
        setCustomerId(d.customerId ?? "");
        setBillNo(d.billNo ?? "");
        setBillDate(d.billDate ?? today);
        setNote(d.note ?? "");
        setRows(d.rows);
      } else {
        localStorage.removeItem(DRAFT_KEY);
      }
    } catch {
      localStorage.removeItem(DRAFT_KEY);
    }
  }, [existing, today]);

  useEffect(() => {
    if (existing) return;
    if (!rows.some((r) => r.productId) && !billNo && !customerId) return;
    const t = setTimeout(() => {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ customerId, billNo, billDate, note, discountPct, rows }),
      );
    }, 500);
    return () => clearTimeout(t);
  }, [customerId, billNo, billDate, note, discountPct, rows, existing]);

  /* ── totals ── */
  const amountOf = (r: Row) => piecesOf(r) * toPaise(r.rate || "0");
  const totalPieces = rows.reduce((s, r) => s + piecesOf(r), 0);
  const totalAmount = rows.reduce((s, r) => s + amountOf(r), 0);
  const discountPaise = Math.min(
    Math.max(Number(discountPct) || 0, 0),
    100,
  )
    ? Math.round((totalAmount * (Math.min(Math.max(Number(discountPct) || 0, 0), 100))) / 100)
    : 0;
  const netAmount = totalAmount - discountPaise;
  const filledRows = rows.filter((r) => r.productId && piecesOf(r) > 0).length;

  const totalCartons = useMemo(() => {
    const seen = new Set<string>();
    let n = 0;
    for (const r of rows) {
      const c = Number(r.cartons) || 0;
      if (c <= 0) continue;
      if (r.group) {
        if (seen.has(r.group)) continue;
        seen.add(r.group);
      }
      n += c;
    }
    return n;
  }, [rows]);

  /** products this bill would push below zero */
  const shortfalls = useMemo(() => {
    const need: Record<number, number> = {};
    for (const r of rows) {
      const id = Number(r.productId);
      if (!id) continue;
      need[id] = (need[id] ?? 0) + piecesOf(r);
    }
    return Object.entries(need)
      .map(([id, qty]) => ({
        label: productById[Number(id)]?.label ?? "",
        after: stockOf(Number(id)) - qty,
      }))
      .filter((x) => x.after < 0);
  }, [rows, stockBy, productById]);

  function patch(key: string, change: Partial<Row>) {
    setRows((rs) => {
      const target = rs.find((r) => r.key === key);
      return rs.map((r) => {
        if (r.key === key) return { ...r, ...change };
        if (change.cartons !== undefined && target?.group && r.group === target.group) {
          return { ...r, cartons: change.cartons };
        }
        return r;
      });
    });
  }

  function chooseProduct(key: string, productId: string) {
    const p = productById[Number(productId)];
    // Rate suggestion, in order of how well it fits this customer:
    //   1. what THIS customer last paid for this product
    //   2. the depot's average selling price
    //   3. the depot's average buying price (never sold before)
    //   4. nothing — type it in
    const suggested = lastRates[Number(productId)] ?? p?.avgSell ?? p?.avgBuy ?? null;
    patch(key, {
      productId,
      piecesPerBox: p?.packings.length ? String(p.packings[0]) : "",
      rate: suggested ? (suggested / 100).toFixed(2) : "",
    });
  }

  const addRow = () => setRows((rs) => [...rs, emptyRow()]);

  function addToCarton(key: string) {
    setRows((rs) => {
      const i = rs.findIndex((r) => r.key === key);
      if (i === -1) return rs;
      const src = rs[i];
      const group = src.group ?? newKey();
      const copy = [...rs];
      copy[i] = { ...src, group };
      let j = i;
      while (j + 1 < copy.length && copy[j + 1].group === group) j++;
      copy.splice(j + 1, 0, { ...emptyRow(group), cartons: src.cartons });
      return copy;
    });
  }

  const removeRow = (key: string) =>
    setRows((rs) => (rs.length === 1 ? [emptyRow()] : rs.filter((r) => r.key !== key)));

  function save() {
    if (shortfalls.length > 0) {
      const list = shortfalls.map((s) => `• ${s.label}: ${s.after}`).join("\n");
      if (!confirm(`This bill takes stock below zero:\n\n${list}\n\nSave anyway?`)) return;
    }
    start(async () => {
      const groups = [...new Set(rows.map((r) => r.group).filter(Boolean))];
      const r = await saveSalesBillAction({
        id: existing?.id,
        customer_id: Number(customerId),
        bill_no: billNo,
        bill_date: billDate,
        note,
        discount_pct: Number(discountPct) || 0,
        lines: rows
          .filter((x) => x.productId && piecesOf(x) > 0)
          .map((x) => ({
            product_id: Number(x.productId),
            boxes: Number(x.boxes) || 0,
            pieces_per_box: Number(x.piecesPerBox) || 0,
            loose_pieces: Number(x.loose) || 0,
            cartons: Number(x.cartons) || null,
            carton_group: x.group ? groups.indexOf(x.group) + 1 : null,
            rate_paise: toPaise(x.rate || "0"),
            amount_paise: piecesOf(x) * toPaise(x.rate || "0"),
          })),
      });
      setResult(r);
      if (r.ok) {
        localStorage.removeItem(DRAFT_KEY);
        router.push("/outgoing");
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={existing ? "Edit sales bill" : "New outgoing"}
        subtitle={`${depotName} · goods sold`}
      >
        <button onClick={() => router.push("/outgoing")} className={btnGhostCls}>
          Cancel
        </button>
        <button onClick={save} disabled={pending || filledRows === 0} className={btnCls}>
          <span className="inline-flex items-center gap-1.5">
            <Save size={14} /> {pending ? "Saving…" : "Save bill"}
          </span>
        </button>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <div className="grid gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Customer *">
          <SearchableSelect
            value={customerId}
            onChange={(v) => setCustomerId(v)}
            className={inputCls}
            placeholder="Choose…"
            options={[
              { value: "", label: "Choose…" },
              ...customers.map((c) => ({
                value: String(c.id),
                label: c.name + (c.phone ? ` · ${c.phone}` : ""),
              })),
            ]}
          />
        </Field>
        <Field label="Bill no. *" hint="typed by you, must be unique this year">
          <input value={billNo} onChange={(e) => setBillNo(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Bill date *">
          <input
            type="date"
            value={billDate}
            onChange={(e) => setBillDate(e.target.value)}
            className={inputCls}
          />
        </Field>
        <Field label="Note">
          <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Discount %" hint={`0–100 · right now ${formatPaise(discountPaise)} off`}>
          <input
            inputMode="decimal"
            value={discountPct}
            onChange={(e) => setDiscountPct(e.target.value)}
            placeholder="0"
            className={inputCls + " text-right"}
          />
        </Field>
      </div>

      {shortfalls.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-neg/30 bg-neg-soft px-3 py-2 text-[12px] text-neg">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          <div>
            This bill takes stock below zero for {shortfalls.length} product
            {shortfalls.length === 1 ? "" : "s"}. You can still save — it will ask first.
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full min-w-[1120px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
              <th className="w-8 px-2 py-2 font-medium">#</th>
              <th className="px-2 py-2 font-medium">Category</th>
              <th className="px-2 py-2 font-medium">Product</th>
              <th className="w-20 px-2 py-2 font-medium">Boxes</th>
              <th className="w-24 px-2 py-2 font-medium">Pcs/box</th>
              <th className="w-20 px-2 py-2 font-medium">Cartons</th>
              <th className="w-20 px-2 py-2 font-medium">Loose</th>
              <th className="w-20 px-2 py-2 text-right font-medium">Pieces</th>
              <th className="w-24 px-2 py-2 font-medium">Rate ₹</th>
              <th className="w-28 px-2 py-2 text-right font-medium">Amount</th>
              <th className="w-16 px-2 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const inCat = r.categoryId
                ? products.filter((p) => String(p.categoryId) === r.categoryId)
                : products;
              const prod = productById[Number(r.productId)];
              const qty = piecesOf(r);
              const before = prod ? (stockRun.before[r.key] ?? stockOf(prod.id)) : 0;
              const after = prod ? (stockRun.after[r.key] ?? stockOf(prod.id) - qty) : 0;
              const prevSameGroup = i > 0 && rows[i - 1].group && rows[i - 1].group === r.group;
              return (
                <tr
                  key={r.key}
                  className={`border-b border-border align-top last:border-0 ${
                    r.group ? "bg-brand-soft/30" : ""
                  }`}
                >
                  <td className="px-2 py-1.5 text-ink-subtle">
                    {prevSameGroup ? <CornerDownRight size={13} className="text-brand" /> : i + 1}
                  </td>
                  <td className="px-2 py-1.5">
                    <SearchableSelect
                      value={r.categoryId}
                      onChange={(v) => patch(r.key, { categoryId: v, productId: "", piecesPerBox: "" })}
                      className={inputCls}
                      placeholder="All"
                      options={[
                        { value: "", label: "All" },
                        ...categories.map((c) => ({ value: String(c.id), label: c.name })),
                      ]}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <SearchableSelect
                      value={r.productId}
                      onChange={(v) => chooseProduct(r.key, v)}
                      className={inputCls}
                      placeholder="Choose product…"
                      options={[
                        { value: "", label: "Choose product…" },
                        ...inCat.map((p) => ({ value: String(p.id), label: p.label })),
                      ]}
                    />
                    {prod && (
                      <div className="mt-0.5 text-[10px] text-ink-subtle">
                        stock on {stockDate}: {before}
                        {qty > 0 && (
                          <span className={after < 0 ? "text-neg" : "text-pos"}> → {after}</span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      inputMode="numeric"
                      value={r.boxes}
                      onChange={(e) => patch(r.key, { boxes: e.target.value })}
                      className={inputCls + " text-right"}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    {prod && prod.packings.length > 1 ? (
                      <select
                        value={r.piecesPerBox}
                        onChange={(e) => patch(r.key, { piecesPerBox: e.target.value })}
                        className={inputCls}
                      >
                        {prod.packings.map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        inputMode="numeric"
                        value={r.piecesPerBox}
                        onChange={(e) => patch(r.key, { piecesPerBox: e.target.value })}
                        className={inputCls + " text-right"}
                      />
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      inputMode="numeric"
                      value={r.cartons}
                      onChange={(e) => patch(r.key, { cartons: e.target.value })}
                      placeholder="—"
                      title={
                        r.group
                          ? "Shared carton: counted once for the bill"
                          : "Leave blank if goods did not go in cartons"
                      }
                      className={inputCls + " text-right"}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      inputMode="numeric"
                      value={r.loose}
                      onChange={(e) => patch(r.key, { loose: e.target.value })}
                      placeholder="0"
                      className={inputCls + " text-right"}
                    />
                  </td>
                  <td className="tabular px-2 py-3 text-right font-medium">{qty || ""}</td>
                  <td className="px-2 py-1.5">
                    <input
                      inputMode="decimal"
                      value={r.rate}
                      onChange={(e) => patch(r.key, { rate: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && i === rows.length - 1) {
                          e.preventDefault();
                          addRow();
                        }
                      }}
                      className={inputCls + " text-right"}
                    />
                    {prod && (
                      <div className="mt-0.5 text-[10px] text-ink-subtle">
                        {lastRates[prod.id]
                          ? `last to this customer ${formatPaise(lastRates[prod.id])}`
                          : prod.avgSell
                            ? `avg sell ${formatPaise(prod.avgSell)}`
                            : prod.avgBuy
                              ? `avg buy ${formatPaise(prod.avgBuy)}`
                              : "no past rate"}
                      </div>
                    )}
                  </td>
                  <td className="tabular px-2 py-3 text-right font-medium">
                    {amountOf(r) ? formatPaise(amountOf(r)) : ""}
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="flex gap-0.5">
                      <button
                        onClick={() => addToCarton(r.key)}
                        className="rounded p-1 text-ink-subtle hover:bg-brand-soft hover:text-brand"
                        title="Add another product inside this same carton"
                      >
                        <Package size={14} />
                      </button>
                      <button
                        onClick={() => removeRow(r.key)}
                        className="rounded p-1 text-ink-subtle hover:bg-neg-soft hover:text-neg"
                        title="Remove line"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-bg font-medium">
              <td colSpan={5} className="px-2 py-2 text-right text-[12px] text-ink-muted">
                {filledRows} line{filledRows === 1 ? "" : "s"}
              </td>
              <td className="tabular px-2 py-2 text-right">{totalCartons || ""}</td>
              <td></td>
              <td className="tabular px-2 py-2 text-right">{totalPieces}</td>
              <td></td>
              <td className="tabular px-2 py-2 text-right">
                {formatPaise(totalAmount)}
                {discountPaise > 0 && (
                  <span className="block text-[11px] text-warn">
                    − {formatPaise(discountPaise)} discount · bill {formatPaise(netAmount)}
                  </span>
                )}
              </td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button onClick={addRow} className={btnGhostCls}>
          <span className="inline-flex items-center gap-1.5">
            <Plus size={13} /> Add line
          </span>
        </button>
        <span className="text-[11px] text-ink-subtle">
          Enter in the Rate box adds a line · the box icon adds a product inside the same carton ·
          rate pre-fills: this customer's last rate, else avg sell, else avg buy
        </span>
      </div>
    </div>
  );
}