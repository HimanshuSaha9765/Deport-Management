"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Printer, Search, Trash2, X } from "lucide-react";
import {
  Banner,
  Empty,
  Field,
  PageHeader,
  Pill,
  btnCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { formatPaise, toPaise } from "@/lib/money";
import SearchableSelect from "@/components/SearchableSelect";
import { DateRange, KpiRow, inRange } from "@/components/DateRange";
import PrintHeader from "@/components/PrintHeader";
import {
  deleteSupplierPaymentAction,
  saveSupplierPaymentAction,
  supplierOpenBillsAction,
  type OpenPurchaseBill,
} from "./actions";

type Row = {
  id: number;
  payDate: string;
  supplierId: number;
  supplier: string;
  mode: string;
  /** 'owner' = the owner settled this personally; no depot money moved. */
  paidBy: "depot" | "owner";
  amount: number;
  roundoff: number;
  advance: number;
  billsTouched: number;
  note: string;
  balanceAfter: number;
};

export default function SupplierPaymentsClient({
  rows,
  suppliers,
  modes,
  company,
  isAdmin,
  fyLabel,
  today,
}: {
  rows: Row[];
  suppliers: { id: number; name: string }[];
  modes: { id: number; name: string; kind: string }[];
  company: { name: string; address: string ; show?: boolean };
  isAdmin: boolean;
  fyLabel: string;
  today: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  const [q, setQ] = useState("");
  const [party, setParty] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [ownerOnly, setOwnerOnly] = useState(false);

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [fSupplier, setFSupplier] = useState(0);
  const [fDate, setFDate] = useState(today);
  const [fMode, setFMode] = useState<number | null>(null);
  const [fPaidBy, setFPaidBy] = useState<"depot" | "owner">("depot");
  const [fAmount, setFAmount] = useState("");
  const [fRound, setFRound] = useState("");
  const [fNote, setFNote] = useState("");
  const [bills, setBills] = useState<OpenPurchaseBill[]>([]);
  const [picked, setPicked] = useState<number[]>([]);

  useEffect(() => {
    if (!fSupplier) {
      setBills([]);
      return;
    }
    supplierOpenBillsAction(fSupplier, editId ?? undefined).then(setBills);
  }, [fSupplier, editId]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (party && r.supplier !== party) return false;
      if (ownerOnly && r.paidBy !== "owner") return false;
      if (!inRange(r.payDate, from, to)) return false;
      if (!needle) return true;
      return r.supplier.toLowerCase().includes(needle) || r.note.toLowerCase().includes(needle);
    });
  }, [rows, q, party, from, to, ownerOnly]);

  const total = shown.reduce((s, r) => s + r.amount, 0);
  const compromise = shown.reduce((s, r) => s + r.roundoff, 0);
  const advances = shown.reduce((s, r) => s + r.advance, 0);

  const amountPaise = toPaise(fAmount || "0");
  const roundPaise = fRound ? -Math.abs(toPaise(fRound)) : 0;
  const settles = amountPaise + Math.abs(roundPaise);
  const totalDue = bills.reduce((s, b) => s + b.due, 0);
  const advance = Math.max(0, settles - totalDue);

  function reset() {
    setEditId(null);
    setFSupplier(0);
    setFDate(today);
    setFMode(null);
    setFAmount("");
    setFRound("");
    setFNote("");
    setPicked([]);
    setBills([]);
  }

  function edit(r: Row) {
    setEditId(r.id);
    setFSupplier(r.supplierId);
    setFDate(r.payDate);
    setFAmount((r.amount / 100).toString());
    setFRound(r.roundoff ? (Math.abs(r.roundoff) / 100).toString() : "");
    setFNote(r.note);
    setFMode(modes.find((m) => m.name === r.mode)?.id ?? null);
    setFPaidBy(r.paidBy);
    setPicked([]);
    setOpen(true);
  }

  function save() {
    start(async () => {
      const res = await saveSupplierPaymentAction({
        id: editId ?? undefined,
        supplier_id: fSupplier,
        pay_date: fDate,
        mode_id: fMode,
        paid_by: fPaidBy,
        amount_paise: amountPaise,
        roundoff_paise: roundPaise,
        note: fNote,
        bill_ids: picked,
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
        `Delete this ${formatPaise(r.amount)} payment to ${r.supplier}?\n\n` +
          `${r.billsTouched} bill(s) will go back to unpaid and money in hand will rise.`,
      )
    )
      return;
    start(async () => {
      const res = await deleteSupplierPaymentAction(r.id);
      setResult(res);
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <PageHeader
          title="Supplier payments"
          subtitle={`Money paid out to outside suppliers · ${fyLabel}`}
        >
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Save as PDF
            </span>
          </button>
          <button
            onClick={() => {
              reset();
              setOpen(true);
            }}
            className={btnCls}
          >
            <span className="inline-flex items-center gap-1.5">
              <Plus size={14} /> New payment
            </span>
          </button>
        </PageHeader>

        {result && <Banner result={result} onClose={() => setResult(null)} />}

        <KpiRow
          items={[
            { label: "Payments", value: String(shown.length) },
            { label: "Paid out", value: formatPaise(total), tone: "text-neg" },
            { label: "Compromise allowed", value: formatPaise(compromise), tone: "text-pos" },
            { label: "Sitting as advance", value: formatPaise(advances), tone: "text-warn" },
          ]}
        />

        {open && (
          <div className="rounded-lg border border-border bg-surface p-3">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[13px] font-semibold">
                {editId ? "Edit payment" : "Pay a supplier"}
              </h2>
              <button onClick={() => setOpen(false)} className={btnGhostCls}>
                <X size={14} />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-5">
              <Field label="Supplier *" hint="outside suppliers only">
                <SearchableSelect
                  value={fSupplier ? String(fSupplier) : ""}
                  onChange={(v) => {
                    setFSupplier(Number(v));
                    setPicked([]);
                  }}
                  className={inputCls}
                  placeholder="Select…"
                  options={[
                    { value: "", label: "Select…" },
                    ...suppliers.map((s) => ({ value: String(s.id), label: s.name })),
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

              <Field
                label="Paid from *"
                hint={
                  fPaidBy === "owner"
                    ? "the supplier is settled, depot cash does not move"
                    : "comes out of the depot till"
                }
              >
                <select
                  value={fPaidBy}
                  onChange={(e) => setFPaidBy(e.target.value as "depot" | "owner")}
                  className={inputCls}
                >
                  <option value="depot">Depot cash</option>
                  <option value="owner">Owner&rsquo;s own money</option>
                </select>
              </Field>

              <Field label="Mode">
                <SearchableSelect
                  value={fMode ? String(fMode) : ""}
                  onChange={(v) => setFMode(v ? Number(v) : null)}
                  className={inputCls}
                  placeholder="—"
                  options={[
                    { value: "", label: "—" },
                    ...modes.map((m) => ({ value: String(m.id), label: m.name })),
                  ]}
                />
              </Field>

              <Field label="Amount paid ₹ *">
                <input
                  value={fAmount}
                  onChange={(e) => setFAmount(e.target.value)}
                  placeholder="0"
                  className={`${inputCls} text-right`}
                />
              </Field>

              <Field label="Compromise ₹" hint="what the supplier let you off">
                <input
                  value={fRound}
                  onChange={(e) => setFRound(e.target.value)}
                  placeholder="0"
                  className={`${inputCls} text-right`}
                />
              </Field>
            </div>

            {fSupplier > 0 && (
              <>
                <KpiRow
                  items={[
                    { label: "Owed now", value: formatPaise(totalDue), tone: "text-neg" },
                    { label: "This settles", value: formatPaise(settles), tone: "text-pos" },
                    {
                      label: "Owed after",
                      value: formatPaise(Math.max(0, totalDue - settles)),
                    },
                    {
                      label: advance > 0 ? "Becomes advance" : "Advance",
                      value: advance > 0 ? formatPaise(advance) : "—",
                      tone: advance > 0 ? "text-warn" : "",
                    },
                  ]}
                />

                {bills.length === 0 ? (
                  <p className="mt-3 text-[12px] text-ink-subtle">
                    Nothing outstanding for this supplier. Anything you pay now will sit as an
                    advance against future bills.
                  </p>
                ) : (
                  <div className="mt-3 overflow-x-auto rounded-lg border border-border">
                    <table className="w-full min-w-[560px] text-[13px]">
                      <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
                        <tr>
                          <th className="px-3 py-2 font-medium">Pick</th>
                          <th className="px-3 py-2 font-medium">Bill</th>
                          <th className="px-3 py-2 font-medium">Date</th>
                          <th className="px-3 py-2 text-right font-medium">Gross</th>
                          <th className="px-3 py-2 text-right font-medium">Due</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {bills.map((b) => (
                          <tr key={b.bill_id}>
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={picked.includes(b.bill_id)}
                                onChange={(e) =>
                                  setPicked((p) =>
                                    e.target.checked
                                      ? [...p, b.bill_id]
                                      : p.filter((x) => x !== b.bill_id),
                                  )
                                }
                              />
                            </td>
                            <td className="px-3 py-2">{b.bill_no}</td>
                            <td className="tabular px-3 py-2">{b.bill_date}</td>
                            <td className="tabular px-3 py-2 text-right">
                              {formatPaise(b.gross)}
                            </td>
                            <td className="tabular px-3 py-2 text-right font-medium text-neg">
                              {formatPaise(b.due)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="px-3 py-2 text-[11px] text-ink-subtle">
                      Tick nothing and the money goes to the oldest bills first. Anything left
                      over becomes an advance.
                    </p>
                  </div>
                )}
              </>
            )}

            <div className="mt-3 flex items-end justify-between gap-2">
              <Field label="Note">
                <input
                  value={fNote}
                  onChange={(e) => setFNote(e.target.value)}
                  placeholder="optional"
                  className={inputCls}
                />
              </Field>
              <div className="flex gap-2">
                <button onClick={() => setOpen(false)} className={btnGhostCls}>
                  Cancel
                </button>
                <button
                  onClick={save}
                  disabled={pending || !fSupplier || amountPaise <= 0}
                  className={btnCls}
                >
                  {pending ? "Saving…" : editId ? "Update payment" : "Save payment"}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle"
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search supplier or note"
              className={`${inputCls} pl-8`}
            />
          </div>
          <select value={party} onChange={(e) => setParty(e.target.value)} className={inputCls}>
            <option value="">All suppliers</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />

          <label className="flex cursor-pointer select-none items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-[12px] text-ink-muted hover:bg-bg">
            <input
              type="checkbox"
              checked={ownerOnly}
              onChange={(e) => setOwnerOnly(e.target.checked)}
              className="h-3.5 w-3.5 accent-brand"
            />
            Owner-paid only
          </label>
        </div>

        {shown.length === 0 ? (
          <Empty title="No supplier payments" hint="Record one with the button above." />
        ) : (
          <>
          <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
            <table className="w-full min-w-[860px] text-[13px]">
              <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Supplier</th>
                  <th className="px-3 py-2 font-medium">Mode</th>
                  <th className="px-3 py-2 text-right font-medium">Paid</th>
                  <th className="px-3 py-2 text-right font-medium">Compromise</th>
                  <th className="px-3 py-2 text-right font-medium">Advance</th>
                  <th className="px-3 py-2 text-right font-medium">Balance after</th>
                  <th className="px-3 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-2">
                    <td className="tabular whitespace-nowrap px-3 py-2">{r.payDate}</td>
                    <td className="px-3 py-2">{r.supplier}</td>
                    <td className="px-3 py-2 text-ink-muted">
                    {r.paidBy === "owner" ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Pill tone="warn">Owner</Pill>
                        <span>{r.mode || "—"}</span>
                      </span>
                    ) : (
                      r.mode || "—"
                    )}
                  </td>
                    <td className="tabular px-3 py-2 text-right font-medium text-neg">
                      {formatPaise(r.amount)}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-pos">
                      {r.roundoff ? formatPaise(r.roundoff) : "—"}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-warn">
                      {r.advance ? formatPaise(r.advance) : "—"}
                    </td>
                    <td
                      className={`tabular px-3 py-2 text-right font-medium ${
                        r.balanceAfter > 0 ? "text-neg" : "text-pos"
                      }`}
                    >
                      {formatPaise(r.balanceAfter)}
                      <div className="text-[10px] font-normal text-ink-subtle">
                        {r.balanceAfter > 0 ? "still owed" : "in credit"}
                      </div>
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
                    {shown.length} payment{shown.length === 1 ? "" : "s"}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-neg">{formatPaise(total)}</td>
                  <td className="tabular px-3 py-2 text-right text-pos">
                    {formatPaise(compromise)}
                  </td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>
          <CardList>

            {shown.map((r) => (
              <Card
                key={r.id}
                title={
                  <>
                    {r.supplier}
                    {r.paidBy === "owner" && <Pill tone="warn">Owner</Pill>}
                  </>
                }
                subtitle={`${r.payDate} · ${r.mode || "—"}`}
                right={formatPaise(r.amount)}
                rightTone="text-neg"
                rightSub={
                  <>
                    {formatPaise(r.balanceAfter)}{" "}
                    <span className="text-[10px]">{r.balanceAfter > 0 ? "still owed" : "in credit"}</span>
                  </>
                }
                lines={
                  <>
                    {r.roundoff ? <span className="text-pos">compromise {formatPaise(r.roundoff)}</span> : null}
                    {r.advance ? <span className="text-warn">advance {formatPaise(r.advance)}</span> : null}
                  </>
                }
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

      <div className="print-area hidden">
        <PrintHeader company={{ ...company, show: company.show !== false }} />
        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>Supplier payments</strong>
            {party ? ` · ${party}` : ""} · {from || fyLabel} {to ? `to ${to}` : ""}
          </div>
          <div>
            Total: <strong>{formatPaise(total)}</strong>
          </div>
        </div>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {["Date", "Supplier", "Mode", "Paid", "Compromise", "Balance after"].map((h) => (
                <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={`p${r.id}`}>
                <td className="border border-black px-1.5 py-1">{r.payDate}</td>
                <td className="border border-black px-1.5 py-1">{r.supplier}</td>
                <td className="border border-black px-1.5 py-1">
                  {r.paidBy === "owner" ? `Owner — ${r.mode}` : r.mode}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(r.amount)}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {r.roundoff ? formatPaise(r.roundoff) : ""}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(r.balanceAfter)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
