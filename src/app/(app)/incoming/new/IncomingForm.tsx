"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CornerDownRight,
  Package,
  Plus,
  Save,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import {
  Banner,
  Field,
  PageHeader,
  btnCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { formatPaise, toPaise } from "@/lib/money";
import { savePurchaseBillAction, stockAsOfAction } from "../actions";

export type FormProduct = {
  id: number;
  categoryId: number;
  label: string;
  packings: number[];
  /** stock at this depot on the bill's arrival date (refreshed when it changes) */
  stock: number;
};

type Row = {
  key: string;
  categoryId: string;
  productId: string;
  boxes: string;
  piecesPerBox: string;
  loose: string;
  cartons: string;
  /** rows sharing a group sit in the SAME physical carton */
  group: string | null;
  rate: string;
};

type Existing = {
  id: number;
  supplierId: number;
  supplierBillNo: string;
  dispatchDate: string;
  arrivalDate: string;
  note: string;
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

const DRAFT_KEY = "dm_incoming_draft";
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

export default function IncomingForm({
  depotName,
  suppliers,
  categories,
  products,
  existing,
}: {
  depotName: string;
  suppliers: { id: number; name: string; kind: string }[];
  categories: { id: number; name: string }[];
  products: FormProduct[];
  existing: Existing | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [supplierId, setSupplierId] = useState(
    String(existing?.supplierId ?? ""),
  );
  const [billNo, setBillNo] = useState(existing?.supplierBillNo ?? "");
  const [dispatchDate, setDispatchDate] = useState(
    existing?.dispatchDate ?? "",
  );
  const [arrivalDate, setArrivalDate] = useState(
    existing?.arrivalDate ?? today,
  );
  const [note, setNote] = useState(existing?.note ?? "");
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

  // Stock must be read AS AT the arrival date, never "today". Back-dating a
  // bill to the 2nd has to show the position on the 2nd, not the running
  // figure that already includes the 3rd.
  const [stockBy, setStockBy] = useState<Record<number, number>>(() =>
    Object.fromEntries(products.map((p) => [p.id, p.stock])),
  );
  const [stockDate, setStockDate] = useState(arrivalDate);

  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(arrivalDate)) return;
    let cancelled = false;
    stockAsOfAction(arrivalDate, existing?.id).then((map) => {
      if (!cancelled) {
        setStockBy(map);
        setStockDate(arrivalDate);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [arrivalDate, existing?.id]);

  const stockOf = (productId: number) => stockBy[productId] ?? 0;

  const selectedSupplier = suppliers.find((s) => String(s.id) === supplierId);
  const isOwnFactory = selectedSupplier?.kind === "own";

  /* ── draft autosave ── */
  const restored = useRef(false);
  useEffect(() => {
    if (existing || restored.current) return;
    restored.current = true;
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return;
    try {
      const d = JSON.parse(raw);
      if (
        d.rows?.length &&
        confirm("An unsaved incoming entry was found. Restore it?")
      ) {
        setSupplierId(d.supplierId ?? "");
        setBillNo(d.billNo ?? "");
        setDispatchDate(d.dispatchDate ?? "");
        setArrivalDate(d.arrivalDate ?? today);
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
    if (!rows.some((r) => r.productId) && !billNo && !supplierId) return;
    const t = setTimeout(() => {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          supplierId,
          billNo,
          dispatchDate,
          arrivalDate,
          note,
          rows,
        }),
      );
    }, 500);
    return () => clearTimeout(t);
  }, [supplierId, billNo, dispatchDate, arrivalDate, note, rows, existing]);

  /* ── totals ── */
  const amountOf = (r: Row) => piecesOf(r) * toPaise(r.rate || "0");
  const totalPieces = rows.reduce((s, r) => s + piecesOf(r), 0);
  const totalAmount = rows.reduce((s, r) => s + amountOf(r), 0);
  const filledRows = rows.filter((r) => r.productId && piecesOf(r) > 0).length;

  /** a shared carton counts once */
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

  const leadDays =
    dispatchDate && arrivalDate
      ? Math.round(
          (new Date(arrivalDate).getTime() - new Date(dispatchDate).getTime()) /
            86400000,
        )
      : null;

  function patch(key: string, change: Partial<Row>) {
    setRows((rs) => {
      const target = rs.find((r) => r.key === key);
      return rs.map((r) => {
        if (r.key === key) return { ...r, ...change };
        // carton count is a property of the carton, so mirror it across the group
        if (
          change.cartons !== undefined &&
          target?.group &&
          r.group === target.group
        ) {
          return { ...r, cartons: change.cartons };
        }
        return r;
      });
    });
  }

  function chooseProduct(key: string, productId: string) {
    const p = productById[Number(productId)];
    patch(key, {
      productId,
      piecesPerBox: p?.packings.length ? String(p.packings[0]) : "",
    });
  }

  function addRow() {
    setRows((rs) => [...rs, emptyRow()]);
  }

  /** add another product inside the SAME carton as this row */
  function addToCarton(key: string) {
    setRows((rs) => {
      const i = rs.findIndex((r) => r.key === key);
      if (i === -1) return rs;
      const src = rs[i];
      const group = src.group ?? newKey();
      const copy = [...rs];
      copy[i] = { ...src, group };
      // insert straight after the last row of this group
      let j = i;
      while (j + 1 < copy.length && copy[j + 1].group === group) j++;
      copy.splice(j + 1, 0, { ...emptyRow(group), cartons: src.cartons });
      return copy;
    });
  }

  function removeRow(key: string) {
    setRows((rs) =>
      rs.length === 1 ? [emptyRow()] : rs.filter((r) => r.key !== key),
    );
  }

  function save() {
    start(async () => {
      const r = await savePurchaseBillAction({
        id: existing?.id,
        supplier_id: Number(supplierId),
        supplier_bill_no: billNo,
        dispatch_date: dispatchDate,
        arrival_date: arrivalDate,
        note,
        lines: rows
          .filter((x) => x.productId && piecesOf(x) > 0)
          .map((x, idx, all) => ({
            product_id: Number(x.productId),
            boxes: Number(x.boxes) || 0,
            pieces_per_box: Number(x.piecesPerBox) || 0,
            loose_pieces: Number(x.loose) || 0,
            cartons: Number(x.cartons) || null,
            carton_group: x.group
              ? [...new Set(all.map((a) => a.group).filter(Boolean))].indexOf(
                  x.group,
                ) + 1
              : null,
            rate_paise: toPaise(x.rate || "0"),
            amount_paise: piecesOf(x) * toPaise(x.rate || "0"),
          })),
      });
      setResult(r);
      if (r.ok) {
        localStorage.removeItem(DRAFT_KEY);
        router.push("/incoming");
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={existing ? "Edit incoming bill" : "New incoming"}
        subtitle={`${depotName} · goods received`}
      >
        <button
          onClick={() => router.push("/incoming")}
          className={btnGhostCls}
        >
          Cancel
        </button>
        <button
          onClick={save}
          disabled={pending || filledRows === 0}
          className={btnCls}
        >
          <span className="inline-flex items-center gap-1.5">
            <Save size={14} /> {pending ? "Saving…" : "Save bill"}
          </span>
        </button>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <div className="grid gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field
          label="Source *"
          hint={
            isOwnFactory
              ? "own factory — valued, but nothing payable"
              : selectedSupplier
                ? "outside supplier — this becomes payable"
                : "factory or outside supplier"
          }
        >
          <select
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            className={inputCls}
          >
            <option value="">Choose…</option>
            {suppliers.filter((s) => s.kind === "own").length > 0 && (
              <optgroup label="Own factory">
                {suppliers
                  .filter((s) => s.kind === "own")
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </optgroup>
            )}
            <optgroup label="Outside suppliers / transport">
              {suppliers
                .filter((s) => s.kind !== "own")
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </optgroup>
          </select>
        </Field>
        <Field label="Supplier bill no.">
          <input
            value={billNo}
            onChange={(e) => setBillNo(e.target.value)}
            className={inputCls}
          />
        </Field>
        <Field label="Dispatch date" hint="when it left the factory">
          <input
            type="date"
            value={dispatchDate}
            onChange={(e) => setDispatchDate(e.target.value)}
            className={inputCls}
          />
        </Field>
        <Field
          label="Arrival date *"
          hint={
            leadDays !== null
              ? `${leadDays} days in transit`
              : "when it reached the depot"
          }
        >
          <input
            type="date"
            value={arrivalDate}
            onChange={(e) => setArrivalDate(e.target.value)}
            className={inputCls}
          />
        </Field>
        <Field label="Note">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={inputCls}
          />
        </Field>
      </div>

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
              const prevSameGroup =
                i > 0 && rows[i - 1].group && rows[i - 1].group === r.group;
              return (
                <tr
                  key={r.key}
                  className={`border-b border-border last:border-0 align-top ${
                    r.group ? "bg-brand-soft/30" : ""
                  }`}
                >
                  <td className="px-2 py-1.5 text-ink-subtle">
                    {prevSameGroup ? (
                      <CornerDownRight size={13} className="text-brand" />
                    ) : (
                      i + 1
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <select
                      value={r.categoryId}
                      onChange={(e) =>
                        patch(r.key, {
                          categoryId: e.target.value,
                          productId: "",
                          piecesPerBox: "",
                        })
                      }
                      className={inputCls}
                    >
                      <option value="">All</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <select
                      value={r.productId}
                      onChange={(e) => chooseProduct(r.key, e.target.value)}
                      className={inputCls}
                    >
                      <option value="">Choose product…</option>
                      {inCat.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    {prod && (
                      <div className="mt-0.5 text-[10px] text-ink-subtle">
                        stock on {stockDate}: {stockOf(prod.id)}
                        {qty > 0 && (
                          <span className="text-pos">
                            {" "}
                            → {stockOf(prod.id) + qty}
                          </span>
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
                        onChange={(e) =>
                          patch(r.key, { piecesPerBox: e.target.value })
                        }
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
                        onChange={(e) =>
                          patch(r.key, { piecesPerBox: e.target.value })
                        }
                        className={inputCls + " text-right"}
                      />
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      inputMode="numeric"
                      value={r.cartons}
                      onChange={(e) =>
                        patch(r.key, { cartons: e.target.value })
                      }
                      placeholder="—"
                      title={
                        r.group
                          ? "Shared carton: counted once for the bill"
                          : "Leave blank if goods did not come in cartons"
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
                  <td className="tabular px-2 py-3 text-right font-medium">
                    {qty || ""}
                  </td>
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
              <td
                colSpan={5}
                className="px-2 py-2 text-right text-[12px] text-ink-muted"
              >
                {filledRows} line{filledRows === 1 ? "" : "s"}
              </td>
              <td className="tabular px-2 py-2 text-right">
                {totalCartons || ""}
              </td>
              <td></td>
              <td className="tabular px-2 py-2 text-right">{totalPieces}</td>
              <td></td>
              <td className="tabular px-2 py-2 text-right">
                {formatPaise(totalAmount)}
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
          Enter in the Rate box adds a line · the box icon adds a product inside
          the same carton (counted once) · pieces = boxes × pcs/box × cartons +
          loose
        </span>
        {!existing && (
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-warn">
            <TriangleAlert size={12} /> draft saved in this browser until you
            press Save
          </span>
        )}
      </div>
    </div>
  );
}
