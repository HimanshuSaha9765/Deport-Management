"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import {
  Banner,
  Empty,
  Field,
  PageHeader,
  btnCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import SearchableSelect from "@/components/SearchableSelect";
import { formatPaise } from "@/lib/money";
import { DateRange, KpiRow, inRange } from "@/components/DateRange";
import {
  deleteCorrectionAction,
  deleteDamageAction,
  saveCorrectionAction,
  saveDamageAction,
} from "../returns/actions";

type Row = {
  id: number;
  entryDate: string;
  productId: number;
  product: string;
  category: string;
  pieces: number;
  value: number;
  reason: string;
  note: string;
};

type Correction = {
  id: number;
  date: string;
  productId: number;
  product: string;
  category: string;
  pieces: number;
  direction: string;
  note: string;
};

type Reason = "damage" | "loss" | "theft" | "expiry" | "other";

const REASONS: { id: Reason; label: string }[] = [
  { id: "damage", label: "Damaged" },
  { id: "loss", label: "Lost" },
  { id: "theft", label: "Theft" },
  { id: "expiry", label: "Expired" },
  { id: "other", label: "Other" },
];

export default function DamageClient({
  rows,
  products,
  categories,
  corrections,
  isAdmin,
  fyLabel,
  today,
}: {
  rows: Row[];
  products: { id: number; name: string; category: string }[];
  categories: string[];
  corrections: Correction[];
  isAdmin: boolean;
  fyLabel: string;
  today: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  const [tab, setTab] = useState<"damage" | "correction">("damage");

  // A correction is one product going in or out. Pairing it with a second
  // product was wrong — when the wrong item leaves the godown you usually have
  // no idea what it was swapped with, only that the shelf and the system
  // disagree about this one thing.
  const [cOpen, setCOpen] = useState(false);
  const [cEdit, setCEdit] = useState<number | null>(null);
  const [cDate, setCDate] = useState(today);
  const [cCat, setCCat] = useState("");
  const [cProduct, setCProduct] = useState(0);
  const [cDir, setCDir] = useState<"in" | "out">("out");
  const [cPieces, setCPieces] = useState("");
  const [cNote, setCNote] = useState("");

  // the damage form gets the same narrowing, for the same reason
  const [dCat, setDCat] = useState("");

  const correctionProducts = useMemo(
    () => (cCat ? products.filter((p) => p.category === cCat) : products),
    [products, cCat],
  );
  const damageProducts = useMemo(
    () => (dCat ? products.filter((p) => p.category === dCat) : products),
    [products, dCat],
  );

  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [reasonF, setReasonF] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  // entry happens in a panel on this page — damage is a one-line event and
  // does not deserve a route of its own
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [fProduct, setFProduct] = useState(0);
  const [fDate, setFDate] = useState(today);
  const [fPieces, setFPieces] = useState("");
  const [fRate, setFRate] = useState("");
  const [fReason, setFReason] = useState<Reason>("damage");
  const [fNote, setFNote] = useState("");

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (cat && r.category !== cat) return false;
        if (reasonF && r.reason !== reasonF) return false;
        if (!inRange(r.entryDate, from, to)) return false;
        if (!needle) return true;
        return (
          r.product.toLowerCase().includes(needle) || r.note.toLowerCase().includes(needle)
        );
      })
      .sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.id - a.id);
  }, [rows, q, cat, reasonF, from, to]);

  const totalValue = shown.reduce((s, r) => s + r.value, 0);
  const totalPieces = shown.reduce((s, r) => s + r.pieces, 0);
  const worstReason = useMemo(() => {
    const by = new Map<string, number>();
    for (const r of shown) by.set(r.reason, (by.get(r.reason) ?? 0) + r.value);
    const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
    return top ? `${top[0]} · ${formatPaise(top[1])}` : "—";
  }, [shown]);

  function reset() {
    setEditId(null);
    setFProduct(0);
    setFDate(today);
    setFPieces("");
    setFRate("");
    setFReason("damage");
    setFNote("");
  }

  function edit(r: Row) {
    setEditId(r.id);
    setFProduct(r.productId);
    setFDate(r.entryDate);
    setFPieces(String(r.pieces));
    setFRate(r.pieces ? (r.value / r.pieces / 100).toString() : "");
    setFReason(r.reason as Reason);
    setFNote(r.note);
    setOpen(true);
  }

  function save() {
    start(async () => {
      const res = await saveDamageAction({
        id: editId ?? undefined,
        product_id: fProduct,
        entry_date: fDate,
        pieces: Number(fPieces || 0),
        rate_paise: fRate,
        reason: fReason,
        note: fNote,
      });
      setResult(res);
      if (res.ok) {
        setOpen(false);
        reset();
        router.refresh();
      }
    });
  }

  function remove(r: Row) {
    if (
      !confirm(
        `Delete this write-off of ${r.pieces} piece(s) of ${r.product}?\n\n` +
          `Those pieces will go back INTO stock.`,
      )
    )
      return;
    start(async () => {
      const res = await deleteDamageAction(r.id);
      setResult(res);
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Damage & loss"
        subtitle={`Stock written off, with no bill behind it · ${fyLabel}`}
      >
                    <button
            onClick={() => {
              reset();
              setOpen(true);
            }}
            className={btnCls}
          >
            <span className="inline-flex items-center gap-1.5">
              <Plus size={14} /> New entry
            </span>
          </button>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <KpiRow
        items={[
          { label: "Entries", value: String(shown.length) },
          { label: "Value written off", value: formatPaise(totalValue), tone: "text-neg" },
          { label: "Pieces lost", value: totalPieces.toLocaleString("en-IN") },
          { label: "Biggest cause", value: worstReason },
        ]}
      />

      {open && (
        <div className="rounded-lg border border-border bg-surface p-3">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold">
              {editId ? "Edit write-off" : "Write off stock"}
            </h2>
            <button onClick={() => setOpen(false)} className={btnGhostCls}>
              <X size={14} />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Category" hint="narrows the product list">
              <SearchableSelect
                value={dCat}
                onChange={(v) => {
                  setDCat(v);
                  setFProduct(0);
                }}
                className={inputCls}
                placeholder="All categories"
                options={[
                  { value: "", label: "All categories" },
                  ...categories.map((c) => ({ value: c, label: c })),
                ]}
              />
            </Field>

            <Field label="Product *">
              <SearchableSelect
                value={fProduct ? String(fProduct) : ""}
                onChange={(v) => setFProduct(Number(v))}
                className={inputCls}
                placeholder="Select…"
                options={[
                  { value: "", label: "Select…" },
                  ...damageProducts.map((p) => ({ value: String(p.id), label: p.name })),
                ]}
              />
            </Field>

            <Field label="Date *">
              <input
                type="date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className={inputCls}
              />
            </Field>

            <Field label="Pieces *">
              <input
                type="number"
                min={1}
                value={fPieces}
                onChange={(e) => setFPieces(e.target.value)}
                className={inputCls}
              />
            </Field>

            <Field label="Rate ₹" hint="blank uses the average purchase cost">
              <input
                value={fRate}
                onChange={(e) => setFRate(e.target.value)}
                placeholder="auto"
                className={inputCls}
              />
            </Field>

            <Field label="Reason *">
              <select
                value={fReason}
                onChange={(e) => setFReason(e.target.value as Reason)}
                className={inputCls}
              >
                {REASONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label={fReason === "other" ? "Note *" : "Note"}
              hint={fReason === "other" ? "required for Other" : "optional"}
            >
              <input
                value={fNote}
                onChange={(e) => setFNote(e.target.value)}
                className={inputCls}
              />
            </Field>
          </div>

          <div className="mt-3 flex justify-end gap-2">
            <button onClick={() => setOpen(false)} className={btnGhostCls}>
              Cancel
            </button>
            <button onClick={save} disabled={pending} className={btnCls}>
              {pending ? "Saving…" : editId ? "Update entry" : "Save entry"}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {(["damage", "correction"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={
              tab === t
                ? "rounded-md border border-brand bg-brand px-3 py-1.5 text-[12px] font-medium text-white"
                : "rounded-md border border-border bg-surface px-3 py-1.5 text-[12px] text-ink-muted hover:border-brand"
            }
          >
            {t === "damage" ? "Damage & loss" : `Stock corrections (${corrections.length})`}
          </button>
        ))}
      </div>

      {tab === "correction" && (
        <div className="space-y-3">
          <div className="rounded-lg border border-border bg-surface px-3 py-2 text-[12px] text-ink-muted">
            Use this when the <strong>wrong item was handed over</strong>. Nothing was bought,
            sold or damaged — the shelf and the system simply disagree. Take the pieces off the
            product that did not really go out, and put them back on the one that did. No money
            moves, ever.
          </div>

          <div className="flex justify-end">
            <button
              onClick={() => {
                setCEdit(null);
                setCDate(today);
                setCCat("");
                setCProduct(0);
                setCDir("out");
                setCPieces("");
                setCNote("");
                setCOpen(true);
              }}
              className={btnCls}
            >
              <span className="inline-flex items-center gap-1.5">
                <Plus size={14} /> New correction
              </span>
            </button>
          </div>

          {cOpen && (
            <div className="rounded-lg border border-border bg-surface p-3">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[13px] font-semibold">
                  {cEdit ? "Edit correction" : "Correct the stock"}
                </h2>
                <button onClick={() => setCOpen(false)} className={btnGhostCls}>
                  <X size={14} />
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <Field label="Date *">
                  <input
                    type="date"
                    value={cDate}
                    onChange={(e) => setCDate(e.target.value)}
                    className={inputCls}
                  />
                </Field>

                <Field label="Category" hint="narrows the product list">
                  <SearchableSelect
                    value={cCat}
                    onChange={(v) => {
                      setCCat(v);
                      setCProduct(0);
                    }}
                    className={inputCls}
                    placeholder="All categories"
                    options={[
                      { value: "", label: "All categories" },
                      ...categories.map((c) => ({ value: c, label: c })),
                    ]}
                  />
                </Field>

                <Field label="Product *">
                  <SearchableSelect
                    value={cProduct ? String(cProduct) : ""}
                    onChange={(v) => setCProduct(Number(v))}
                    className={`${inputCls} lg:col-span-2`}
                    placeholder="Select…"
                    options={[
                      { value: "", label: "Select…" },
                      ...correctionProducts.map((p) => ({ value: String(p.id), label: p.name })),
                    ]}
                  />
                </Field>

                <Field label="In or out *">
                  <select
                    value={cDir}
                    onChange={(e) => setCDir(e.target.value as "in" | "out")}
                    className={inputCls}
                  >
                    <option value="out">Out — take off the shelf</option>
                    <option value="in">In — put back on the shelf</option>
                  </select>
                </Field>

                <Field label="Pieces *">
                  <input
                    value={cPieces}
                    onChange={(e) => setCPieces(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder="10"
                    className={`${inputCls} text-right`}
                  />
                </Field>

                <Field label="Why" hint="e.g. wrong item sent to Samir">
                  <input
                    value={cNote}
                    onChange={(e) => setCNote(e.target.value)}
                    className={inputCls}
                  />
                </Field>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-ink-subtle">
                  {cPieces ? (
                    <>
                      Stock will go{" "}
                      <strong>
                        {cDir === "in" ? "up" : "down"} by {cPieces}
                      </strong>{" "}
                      piece{cPieces === "1" ? "" : "s"}. No money moves.
                    </>
                  ) : (
                    "No money is involved — this only moves stock."
                  )}
                </span>
                <div className="flex gap-2">
                  <button onClick={() => setCOpen(false)} className={btnGhostCls}>
                    Cancel
                  </button>
                  <button
                    onClick={() =>
                      start(async () => {
                        const n = Number(cPieces) || 0;
                        const res = await saveCorrectionAction({
                          pairId: cEdit ?? undefined,
                          correct_date: cDate,
                          note: cNote,
                          lines: [
                            {
                              product_id: cProduct,
                              pieces: cDir === "in" ? n : -n,
                            },
                          ],
                        });
                        setResult(res);
                        if (res.ok) {
                          setCOpen(false);
                          router.refresh();
                        }
                      })
                    }
                    disabled={pending || !cProduct || !Number(cPieces)}
                    className={btnCls}
                  >
                    {pending ? "Saving…" : cEdit ? "Update" : "Save correction"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {corrections.length === 0 ? (
            <Empty
              title="No corrections"
              hint="Record one when the wrong item went out and the stock no longer matches the shelf."
            />
          ) : (
            <>
            <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
              <table className="w-full min-w-[760px] text-[13px]">
                <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Category</th>
                    <th className="px-3 py-2 font-medium">Product</th>
                    <th className="px-3 py-2 font-medium">Direction</th>
                    <th className="px-3 py-2 text-right font-medium">Pieces</th>
                    <th className="px-3 py-2 font-medium">Why</th>
                    <th className="px-3 py-2 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {corrections.map((c) => (
                    <tr key={c.id} className="hover:bg-surface-2">
                      <td className="tabular whitespace-nowrap px-3 py-2">{c.date}</td>
                      <td className="px-3 py-2 text-ink-muted">{c.category || "—"}</td>
                      <td className="px-3 py-2">{c.product}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            c.pieces > 0 ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg"
                          }`}
                        >
                          {c.pieces > 0 ? "in" : "out"}
                        </span>
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium">
                        {Math.abs(c.pieces)}
                      </td>
                      <td className="max-w-[240px] truncate px-3 py-2 text-ink-muted">
                        {c.note || "—"}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          {isAdmin && (
                            <>
                              <button
                                onClick={() => {
                                  setCEdit(c.id);
                                  setCDate(c.date);
                                  setCCat(c.category);
                                  setCProduct(c.productId);
                                  setCDir(c.pieces > 0 ? "in" : "out");
                                  setCPieces(String(Math.abs(c.pieces)));
                                  setCNote(c.note);
                                  setCOpen(true);
                                }}
                                className={btnGhostCls}
                                title="Edit"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                onClick={() => {
                                  if (
                                    confirm(
                                      "Remove this correction? Stock goes back to what it was.",
                                    )
                                  )
                                    start(async () => {
                                      const res = await deleteCorrectionAction(c.id);
                                      setResult(res);
                                      if (res.ok) router.refresh();
                                    });
                                }}
                                className={btnGhostCls}
                                title="Delete"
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
              </table>
            </div>
            <CardList>

                  {corrections.map((c) => (
                    <Card
                      key={c.id}
                      title={
                        <>
                          {c.product}
                          <span
                            className={`ml-2 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                              c.pieces > 0 ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg"
                            }`}
                          >
                            {c.pieces > 0 ? "in" : "out"} {Math.abs(c.pieces)}
                          </span>
                        </>
                      }
                      subtitle={`${c.date}${c.category ? ` · ${c.category}` : ""}`}
                      lines={<span>{c.note || "—"}</span>}
                      actions={
                        isAdmin && (
                          <div className="ml-auto flex gap-1">
                            <button
                              onClick={() => {
                                setCEdit(c.id);
                                setCDate(c.date);
                                setCCat(c.category);
                                setCProduct(c.productId);
                                setCDir(c.pieces > 0 ? "in" : "out");
                                setCPieces(String(Math.abs(c.pieces)));
                                setCNote(c.note);
                                setCOpen(true);
                              }}
                              className={btnGhostCls}
                              title="Edit"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              onClick={() => {
                                if (
                                  confirm(
                                    "Remove this correction? Stock goes back to what it was.",
                                  )
                                )
                                  start(async () => {
                                    const res = await deleteCorrectionAction(c.id);
                                    setResult(res);
                                    if (res.ok) router.refresh();
                                  });
                              }}
                              className={btnGhostCls}
                              title="Delete"
                            >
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
        </div>
      )}

      {tab === "damage" && (
      <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search product or note"
            className={`${inputCls} pl-8`}
          />
        </div>

        <select value={cat} onChange={(e) => setCat(e.target.value)} className={inputCls}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={reasonF}
          onChange={(e) => setReasonF(e.target.value)}
          className={inputCls}
      >
          <option value="">Any reason</option>
          {REASONS.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>

        <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />
      </div>

      {shown.length === 0 ? (
        <Empty
          title="Nothing written off"
          hint="Record breakages and shortages here so stock on screen matches stock in the godown."
        />
      ) : (
        <>
        <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Product</th>
                <th className="px-3 py-2 font-medium">Reason</th>
                <th className="px-3 py-2 text-right font-medium">Pieces</th>
                <th className="px-3 py-2 text-right font-medium">Value at cost</th>
                <th className="px-3 py-2 font-medium">Note</th>
                <th className="px-3 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((r) => (
                <tr key={r.id} className="hover:bg-surface-2">
                  <td className="tabular whitespace-nowrap px-3 py-2">{r.entryDate}</td>
                  <td className="px-3 py-2">{r.product}</td>
                  <td className="px-3 py-2 capitalize">{r.reason}</td>
                  <td className="tabular px-3 py-2 text-right">{r.pieces}</td>
                  <td className="tabular px-3 py-2 text-right font-medium text-neg">
                    {formatPaise(r.value)}
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-2 text-ink-muted">
                    {r.note || "—"}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {isAdmin && (
                        <>
                          <button onClick={() => edit(r)} className={btnGhostCls} title="Edit">
                            <Pencil size={14} />
                          </button>
                          <button
                            onClick={() => remove(r)}
                            disabled={pending}
                            className={btnGhostCls}
                            title="Delete"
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
                <td colSpan={3} className="px-3 py-2">
                  {shown.length} entr{shown.length === 1 ? "y" : "ies"}
                </td>
                <td className="tabular px-3 py-2 text-right">{totalPieces}</td>
                <td className="tabular px-3 py-2 text-right text-neg">
                  {formatPaise(totalValue)}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
        <CardList>

            {shown.map((r) => (
              <Card
                key={r.id}
                title={r.product}
                subtitle={`${r.entryDate} · ${r.reason}`}
                right={formatPaise(r.value)}
                rightTone="text-neg"
                rightSub={`${r.pieces} pcs`}
                lines={r.note ? <span>{r.note}</span> : null}
                actions={
                  isAdmin && (
                    <div className="ml-auto flex gap-1">
                      <button onClick={() => edit(r)} className={btnGhostCls} title="Edit">
                        <Pencil size={14} />
                      </button>
                      <button onClick={() => remove(r)} disabled={pending} className={btnGhostCls} title="Delete">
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

      </div>
      )}

      <p className="flex items-start gap-1.5 text-[11px] text-ink-subtle">
        <AlertTriangle size={12} className="mt-0.5 shrink-0" />
        Written off at average purchase cost, not at a selling price, so the loss is what the
        goods actually cost you. No customer or bill is involved — for goods sent back use{" "}
        <Link href="/returns" className="underline">
          returns
        </Link>
        .
      </p>
    </div>
  );
}
