"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, Pencil, Printer } from "lucide-react";
import { Empty, PageHeader, btnGhostCls, inputCls } from "@/components/ui";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";
import { todayIST } from "@/lib/date";

type Bill = {
  id: number;
  billNo: string;
  billDate: string;
  products: number;
  cartons: number;
  gross: number;
  discountPct: number;
  returned: number;
  paid: number;
  due: number;
  status: "cleared" | "pending" | "overdue";
  dueOn: string;
  ageDays: number | null;
  daysToClear: number | null;
  settledOn: string | null;
};

export type LedgerEntry = {
  entry_date: string;
  kind: "bill" | "payment";
  ref_id: number;
  bill_no: string | null;
  mode_name: string | null;
  bill_paise: number;
  payment_paise: number;
  running_paise: number;
};

/** Which sheet the browser's print dialog will produce. */
type PrintMode =
  | "statement"
  | "withDue"
  | "pending"
  | "ledger"
  | "payments"
  | "billsOnly";

const PRINT_MODES: { id: PrintMode; label: string; hint: string }[] = [
  { id: "statement", label: "Statement", hint: "Date, bill no., amount, received, outstanding" },
  { id: "withDue", label: "Statement + due total", hint: "Same, with total due in the grand total" },
  { id: "pending", label: "Pending bills", hint: "Opening balance, bill no., date, amount, pending, due days" },
  { id: "ledger", label: "Bills & payments", hint: "Running outstanding after every bill and payment" },
  {
    id: "payments",
    label: "Payments only",
    hint: "Every payment with date, mode and amount — honours the date range",
  },
  {
    id: "billsOnly",
    label: "Bills only",
    hint: "Every bill with date and amount — paid or not — honours the date range",
  },
];

type Sort = "oldest" | "latest" | "highValue" | "lowValue" | "highDue" | "lowDue";

const SORTS: { id: Sort; label: string }[] = [
  { id: "oldest", label: "Oldest first" },
  { id: "latest", label: "Latest first" },
  { id: "highValue", label: "High value" },
  { id: "lowValue", label: "Low value" },
  { id: "highDue", label: "High due" },
  { id: "lowDue", label: "Low due" },
];

export default function CustomerView({
  role,
  customer,
  depotName,
  company,
  fyLabel,
  allYears,
  openingBalance,
  receivedInFy,
  ledger,
  outstanding,
  advance,
  bills,
  rangeMin,
  rangeMax,
}: {
  role: "admin" | "manager";
  customer: { id: number; name: string; phone: string | null; creditDays: number | null };
  depotName: string;
  company: { name: string; address: string; phone: string ; show?: boolean };
  fyLabel: string;
  allYears: boolean;
  openingBalance: number;
  receivedInFy: number;
  ledger: LedgerEntry[];
  outstanding: number;
  advance: number;
  bills: Bill[];
  /** first/last date the printed range picker may choose (the shown period) */
  rangeMin: string;
  rangeMax: string;
}) {
  const router = useRouter();
  const [sort, setSort] = useState<Sort>("oldest");
  const [showBills, setShowBills] = useState(true);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [printMode, setPrintMode] = useState<PrintMode>("statement");
  const [showPayments, setShowPayments] = useState(false);
  const [showRunning, setShowRunning] = useState(false);
  // Optional date range for the printed sheets (Request 19). The screen
  // always shows the whole period; only the PDF honours the range.
  const [printFrom, setPrintFrom] = useState("");
  const [printTo, setPrintTo] = useState("");

  // Every printed sheet covers bills that still owe money — a cleared bill
  // has nothing to chase, so it would only pad the page.
  const dueBills = useMemo(
    () => bills.filter((b) => b.due > 0).sort((a, b) => (a.billDate < b.billDate ? -1 : 1)),
    [bills],
  );
  const today = todayIST();
  const daysBetween = (from: string) =>
    Math.max(0, Math.round((new Date(today).getTime() - new Date(from).getTime()) / 86400000));

  const dueTotal = dueBills.reduce((s, b) => s + b.due, 0);
  const dueGross = dueBills.reduce((s, b) => s + b.gross, 0);
  const duePaid = dueBills.reduce((s, b) => s + b.paid, 0);
  const pendingGrand = openingBalance + dueTotal;

  const ledgerBillTotal = ledger.reduce((s, e) => s + e.bill_paise, 0);
  const ledgerPayTotal = ledger.reduce((s, e) => s + e.payment_paise, 0);
  const ledgerClosing = ledger.length
    ? ledger[ledger.length - 1].running_paise
    : openingBalance;

  // Ledger rows inside the printed range. With no range set this is simply
  // every row — the sheets behave exactly as before the range existed.
  const rangeLedger = useMemo(
    () =>
      ledger.filter(
        (e) =>
          (!printFrom || e.entry_date >= printFrom) &&
          (!printTo || e.entry_date <= printTo),
      ),
    [ledger, printFrom, printTo],
  );
  // What the customer's balance was the day before the range starts: the
  // running figure of the last event before it, else the period opening.
  // Negative = advance held. Raw ledger (SQL 41) makes this exact.
  const rangeOpening = useMemo(() => {
    if (!printFrom) return openingBalance;
    const before = ledger.filter((e) => e.entry_date < printFrom);
    return before.length ? before[before.length - 1].running_paise : openingBalance;
  }, [ledger, printFrom, openingBalance]);
  const rangeBillTotal = rangeLedger.reduce((s, e) => s + e.bill_paise, 0);
  const rangePayTotal = rangeLedger.reduce((s, e) => s + e.payment_paise, 0);
  const rangeClosing = rangeLedger.length
    ? rangeLedger[rangeLedger.length - 1].running_paise
    : rangeOpening;
  const rangePayments = rangeLedger.filter((e) => e.kind === "payment");
  const rangeBills = useMemo(
    () =>
      bills.filter(
        (b) =>
          (!printFrom || b.billDate >= printFrom) &&
          (!printTo || b.billDate <= printTo),
      ),
    [bills, printFrom, printTo],
  );

  const shown = useMemo(() => {
    const byDate = (a: Bill, b: Bill) =>
      a.billDate === b.billDate ? a.id - b.id : a.billDate < b.billDate ? -1 : 1;
    const list = pendingOnly ? bills.filter((b) => b.due > 0) : [...bills];
    switch (sort) {
      case "latest":
        return list.sort((a, b) => byDate(b, a));
      case "highValue":
        return list.sort((a, b) => b.gross - a.gross);
      case "lowValue":
        return list.sort((a, b) => a.gross - b.gross);
      case "highDue":
        return list.sort((a, b) => b.due - a.due);
      case "lowDue":
        return list.sort((a, b) => a.due - b.due);
      default:
        return list.sort(byDate);
    }
  }, [bills, sort, pendingOnly]);

  const totalGross = shown.reduce((s, b) => s + b.gross, 0);
  const totalPaid = shown.reduce((s, b) => s + b.paid, 0);
  const totalDue = shown.reduce((s, b) => s + b.due, 0);
  const pendingCount = bills.filter((b) => b.due > 0).length;

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <PageHeader
          title={customer.name}
          subtitle={`${depotName} · ${fyLabel}${customer.phone ? ` · ${customer.phone}` : ""}${
            customer.creditDays ? ` · ${customer.creditDays} days credit` : ""
          }`}
        >
          <button onClick={() => router.push("/customers")} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft size={14} /> All customers
            </span>
          </button>
          <Link
            href={`/customers/${recordSlug(customer.id, customer.name)}${
              allYears ? "" : "?years=all"
            }`}
            className={btnGhostCls}
            title="All years drops the opening balance and lists every unpaid bill"
          >
            {allYears ? "This year only" : "All years"}
          </Link>
          <select
            value={printMode}
            onChange={(e) => setPrintMode(e.target.value as PrintMode)}
            className={inputCls + " w-auto"}
            title={PRINT_MODES.find((m) => m.id === printMode)?.hint}
          >
            {PRINT_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                PDF: {m.label}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={printFrom}
            onChange={(e) => setPrintFrom(e.target.value)}
            min={rangeMin}
            max={rangeMax}
            className={inputCls + " w-auto"}
            title="PDF start date (optional — blank = period start)"
          />
          <input
            type="date"
            value={printTo}
            onChange={(e) => setPrintTo(e.target.value)}
            min={rangeMin}
            max={rangeMax}
            className={inputCls + " w-auto"}
            title="PDF end date (optional — blank = today)"
          />
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Save as PDF
            </span>
          </button>
        </PageHeader>

        <div className="grid gap-3 sm:grid-cols-4">
          {[
            { label: `Purchased in ${fyLabel}`, value: formatPaise(totalGross), tone: "" },
            {
              label: `Received in ${fyLabel}`,
              value: formatPaise(receivedInFy),
              tone: "text-pos",
            },
            { label: `Due on ${fyLabel} bills`, value: formatPaise(totalDue), tone: "text-neg" },
            {
              label: "Outstanding (all years)",
              value: formatPaise(outstanding),
              tone: outstanding > 0 ? "text-neg" : "",
            },
            {
              // credit you are holding: an unrefunded return or an overpayment.
              // It sits here rather than being netted off the outstanding, so
              // the two never get confused with each other.
              label: "Advance held",
              value: formatPaise(advance),
              tone: advance > 0 ? "text-pos" : "",
            },
          ].map((c) => (
            <div key={c.label} className="rounded-lg border border-border bg-surface p-3">
              <div className="text-[11px] uppercase tracking-wide text-ink-subtle">{c.label}</div>
              <div className={`tabular mt-1 text-lg font-medium ${c.tone}`}>{c.value}</div>
            </div>
          ))}
        </div>

        {/* view toggles */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] uppercase tracking-wide text-ink-subtle">Show</span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-ink-muted">
            <input
              type="checkbox"
              checked={showBills}
              onChange={(e) => setShowBills(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            Bills
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-ink-muted">
            <input
              type="checkbox"
              checked={showPayments}
              onChange={(e) => setShowPayments(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            Payments
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-ink-muted">
            <input
              type="checkbox"
              checked={showRunning}
              onChange={(e) => setShowRunning(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            Running outstanding
          </label>

          <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-ink-muted">
            <input
              type="checkbox"
              checked={pendingOnly}
              onChange={(e) => setPendingOnly(e.target.checked)}
              className="h-3.5 w-3.5"
            />
            Only unpaid bills ({pendingCount})
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] uppercase tracking-wide text-ink-subtle">Sort</span>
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

        {(showPayments || showRunning) && (
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Particulars</th>
                  <th className="px-3 py-2 text-right font-medium">Bill</th>
                  <th className="px-3 py-2 text-right font-medium">Payment</th>
                  {showRunning && (
                    <th className="px-3 py-2 text-right font-medium">Outstanding</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {!allYears && (
                  <tr className="border-b border-border bg-bg/60 text-ink-muted">
                    <td className="px-3 py-1.5 text-[12px]" colSpan={showRunning ? 4 : 3}>
                      Opening balance brought into {fyLabel}
                    </td>
                    {showRunning && (
                      <td className="tabular px-3 py-1.5 text-right font-medium">
                        {formatPaise(openingBalance)}
                      </td>
                    )}
                  </tr>
                )}
                {ledger
                  .filter((e) => (showPayments ? true : e.kind === "bill"))
                  .map((e) => (
                    <tr
                      key={`${e.kind}-${e.ref_id}`}
                      className={`border-b border-border last:border-0 ${
                        e.kind === "payment" ? "bg-pos-soft/30" : ""
                      }`}
                    >
                      <td className="tabular px-3 py-2">{e.entry_date}</td>
                      <td className="px-3 py-2">
                        {e.kind === "bill"
                          ? `Bill ${e.bill_no ?? ""}`
                          : `Payment received${e.mode_name ? ` · ${e.mode_name}` : ""}`}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {e.bill_paise ? formatPaise(e.bill_paise) : "—"}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-pos">
                        {e.payment_paise ? formatPaise(e.payment_paise) : "—"}
                      </td>
                      {showRunning && (
                        <td className="tabular px-3 py-2 text-right font-medium">
                          {formatPaise(e.running_paise)}
                        </td>
                      )}
                    </tr>
                  ))}
              </tbody>
              <tfoot>
                <tr className="bg-bg font-medium">
                  <td colSpan={2} className="px-3 py-2 text-right text-[12px] text-ink-muted">
                    Totals
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {formatPaise(ledgerBillTotal)}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-pos">
                    {formatPaise(ledgerPayTotal)}
                  </td>
                  {showRunning && (
                    <td className="tabular px-3 py-2 text-right text-neg">
                      {formatPaise(ledgerClosing)}
                    </td>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {!showBills ? (
          <Empty title="Bills hidden" hint="Tick Bills above to show them again." />
        ) : shown.length === 0 ? (
          <Empty
            title={pendingOnly ? "Nothing unpaid" : `No bills in ${fyLabel}`}
            hint="Switch the year in the top bar to see others."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full min-w-[980px] text-[13px]">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Bill no.</th>
                  <th className="px-3 py-2 text-right font-medium">Products</th>
                  <th className="px-3 py-2 text-right font-medium">Cartons</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 text-center font-medium">Disc</th>
                  <th className="px-3 py-2 text-right font-medium">Received</th>
                  <th className="px-3 py-2 text-right font-medium">Outstanding</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((b) => (
                  <tr key={b.id} className="border-b border-border last:border-0 hover:bg-bg/60">
                    <td className="tabular px-3 py-2">{b.billDate}</td>
                    <td className="px-3 py-2 font-medium">{b.billNo}</td>
                    <td className="tabular px-3 py-2 text-right">{b.products}</td>
                    <td className="tabular px-3 py-2 text-right">{b.cartons || "—"}</td>
                    <td className="tabular px-3 py-2 text-right font-medium">
                      {formatPaise(b.gross)}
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
                    <td className="tabular px-3 py-2 text-right text-pos">
                      {b.paid ? formatPaise(b.paid) : "—"}
                    </td>
                    <td
                      className={`tabular px-3 py-2 text-right font-medium ${
                        b.due > 0 ? "text-neg" : "text-ink-subtle"
                      }`}
                    >
                      {b.due > 0 ? formatPaise(b.due) : "paid"}
                    </td>
                    <td className="px-3 py-2">
                      {b.status === "cleared" ? (
                        <span className="rounded bg-pos-soft px-1.5 py-0.5 text-[11px] font-medium text-pos">
                          cleared in {b.daysToClear}d
                        </span>
                      ) : b.status === "overdue" ? (
                        <span className="rounded bg-neg-soft px-1.5 py-0.5 text-[11px] font-medium text-neg">
                          overdue · {b.ageDays}d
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
                          href={`/outgoing/${recordSlug(b.id, customer.name, b.billDate)}`}
                          className={btnGhostCls}
                          title="See products in this bill"
                        >
                          <Eye size={13} />
                        </Link>
                        {role === "admin" && (
                          <Link
                            href={`/outgoing/new?edit=${b.id}`}
                            className={btnGhostCls}
                            title="Edit bill"
                          >
                            <Pencil size={13} />
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-bg font-medium">
                  <td colSpan={4} className="px-3 py-2 text-right text-[12px] text-ink-muted">
                    {shown.length} bill{shown.length === 1 ? "" : "s"}
                  </td>
                  <td className="tabular px-3 py-2 text-right">{formatPaise(totalGross)}</td>
                  <td colSpan={2}></td>
                  <td className="tabular px-3 py-2 text-right text-pos">
                    {formatPaise(totalPaid)}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-neg">
                    {formatPaise(totalDue)}
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* ── PDF sheets. Only the chosen mode is rendered, and every one
             covers unpaid bills only — a cleared bill is nothing to chase. ── */}
      <div className="print-area hidden">
        {/* same header as a printed bill: company, then the customer band */}
        {company.show !== false && (
          <div className="mb-4 text-center">
            <div className="text-[17px] font-bold">{company.name}</div>
            {company.address && <div className="text-[11px]">{company.address}</div>}
            {company.phone && <div className="text-[11px]">{company.phone}</div>}
          </div>
        )}

        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>{customer.name}</strong>
            {customer.phone ? ` · ${customer.phone}` : ""}
          </div>
          <div>
            Date: <strong>{today}</strong>
          </div>
        </div>

        <div className="mb-2 flex justify-between text-[11px]">
          <div>
            {(printFrom || printTo) &&
            (printMode === "ledger" || printMode === "payments" || printMode === "billsOnly")
              ? `Period: ${printFrom || "start"} → ${printTo || "today"}`
              : allYears
                ? "All unpaid bills"
                : `Statement for ${fyLabel}`}
          </div>
          {!allYears && (
            <div>
              Opening balance:{" "}
              <strong>
                {formatPaise(printMode === "ledger" && printFrom ? rangeOpening : openingBalance)}
              </strong>
              {printMode === "ledger" && printFrom && rangeOpening < 0 ? " (advance held)" : ""}
            </div>
          )}
        </div>

        {/* ---- mode 1 & 2: statement ---- */}
        {(printMode === "statement" || printMode === "withDue") && (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                {[
                  "Date",
                  "Bill no.",
                  "Amount",
                  "Received",
                  "Outstanding",
                  ...(printMode === "withDue" ? ["Due days"] : []),
                ].map((h) => (
                  <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dueBills.map((b) => (
                <tr key={b.id}>
                  <td className="border border-black px-1.5 py-1">{b.billDate}</td>
                  <td className="border border-black px-1.5 py-1">
                    {b.billNo}
                    {b.discountPct > 0 ? (
                      <span className="text-[10px]"> ({b.discountPct}% disc.)</span>
                    ) : null}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(b.gross)}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(b.paid)}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(b.due)}
                  </td>
                  {printMode === "withDue" && (
                    <td className="border border-black px-1.5 py-1 text-right">
                      {daysBetween(b.billDate)}
                    </td>
                  )}
                </tr>
              ))}
              <tr>
                <td colSpan={2} className="border border-black px-1.5 py-1 text-right font-bold">
                  Total
                </td>
                <td className="border border-black px-1.5 py-1 text-right font-bold">
                  {formatPaise(dueGross)}
                </td>
                <td className="border border-black px-1.5 py-1 text-right font-bold">
                  {formatPaise(duePaid)}
                </td>
                <td className="border border-black px-1.5 py-1 text-right font-bold">
                  {formatPaise(dueTotal)}
                </td>
                {printMode === "withDue" && <td className="border border-black"></td>}
              </tr>
              {printMode === "withDue" && (
                <tr>
                  <td colSpan={4} className="border border-black px-1.5 py-1 text-right font-bold">
                    Grand total due ({dueBills.length} unpaid bill
                    {dueBills.length === 1 ? "" : "s"})
                  </td>
                  <td
                    colSpan={2}
                    className="border border-black px-1.5 py-1 text-right text-[13px] font-bold"
                  >
                    {formatPaise(dueTotal)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}

        {/* ---- mode 3: pending bills, opening balance first ---- */}
        {printMode === "pending" && (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                {["Bill no.", "Bill date", "Bill amount", "Pending amount", "Due days"].map((h) => (
                  <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!allYears && (
                <tr>
                  <td colSpan={3} className="border border-black px-1.5 py-1 font-semibold">
                    Opening balance brought forward
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right font-semibold">
                    {formatPaise(openingBalance)}
                  </td>
                  <td className="border border-black"></td>
                </tr>
              )}
              {dueBills.map((b) => (
                <tr key={b.id}>
                  <td className="border border-black px-1.5 py-1">{b.billNo}</td>
                  <td className="border border-black px-1.5 py-1">{b.billDate}</td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(b.gross)}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(b.due)}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {daysBetween(b.billDate)}
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={3} className="border border-black px-1.5 py-1 text-right font-bold">
                  Grand total pending{allYears ? "" : " (including opening balance)"}
                </td>
                <td className="border border-black px-1.5 py-1 text-right text-[13px] font-bold">
                  {formatPaise(allYears ? dueTotal : pendingGrand)}
                </td>
                <td className="border border-black"></td>
              </tr>
            </tbody>
          </table>
        )}

        {/* ---- mode 4: bills and payments with running outstanding ---- */}
        {printMode === "ledger" && (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                {["Date", "Particulars", "Bill amount", "Payment", "Outstanding"].map((h) => (
                  <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(!allYears || printFrom) && (
                <tr>
                  <td colSpan={4} className="border border-black px-1.5 py-1 font-semibold">
                    {printFrom
                      ? `Opening balance as on ${printFrom}`
                      : "Opening balance brought forward"}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right font-semibold">
                    {formatPaise(rangeOpening)}
                    {rangeOpening < 0 ? " (advance held)" : ""}
                  </td>
                </tr>
              )}
              {rangeLedger.map((e) => (
                <tr key={`${e.kind}-${e.ref_id}`}>
                  <td className="border border-black px-1.5 py-1">{e.entry_date}</td>
                  <td className="border border-black px-1.5 py-1">
                    {e.kind === "bill"
                      ? `Bill ${e.bill_no ?? ""}`
                      : `Payment received${e.mode_name ? ` · ${e.mode_name}` : ""}`}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {e.bill_paise ? formatPaise(e.bill_paise) : ""}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {e.payment_paise ? formatPaise(e.payment_paise) : ""}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(e.running_paise)}
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={2} className="border border-black px-1.5 py-1 text-right font-bold">
                  Totals
                </td>
                <td className="border border-black px-1.5 py-1 text-right font-bold">
                  {formatPaise(rangeBillTotal)}
                </td>
                <td className="border border-black px-1.5 py-1 text-right font-bold">
                  {formatPaise(rangePayTotal)}
                </td>
                <td className="border border-black px-1.5 py-1 text-right text-[13px] font-bold">
                  {formatPaise(rangeClosing)}
                  {rangeClosing < 0 ? " (advance held)" : ""}
                </td>
              </tr>
            </tbody>
          </table>
        )}

        {/* ---- mode 5: payments only, for the chosen range ---- */}
        {printMode === "payments" && (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                {["Date", "Particulars", "Amount"].map((h) => (
                  <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rangePayments.map((e) => (
                <tr key={`pay-${e.ref_id}`}>
                  <td className="border border-black px-1.5 py-1">{e.entry_date}</td>
                  <td className="border border-black px-1.5 py-1">
                    Payment received{e.mode_name ? ` · ${e.mode_name}` : ""}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(e.payment_paise)}
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={2} className="border border-black px-1.5 py-1 text-right font-bold">
                  {rangePayments.length} payment{rangePayments.length === 1 ? "" : "s"} — total
                  received
                </td>
                <td className="border border-black px-1.5 py-1 text-right text-[13px] font-bold">
                  {formatPaise(rangePayments.reduce((s, e) => s + e.payment_paise, 0))}
                </td>
              </tr>
            </tbody>
          </table>
        )}

        {/* ---- mode 6: bills only — date and amount, paid or not ---- */}
        {printMode === "billsOnly" && (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr>
                {["Date", "Bill no.", "Amount"].map((h) => (
                  <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rangeBills.map((b) => (
                <tr key={`bill-${b.id}`}>
                  <td className="border border-black px-1.5 py-1">{b.billDate}</td>
                  <td className="border border-black px-1.5 py-1">{b.billNo}</td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(b.gross)}
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={2} className="border border-black px-1.5 py-1 text-right font-bold">
                  {rangeBills.length} bill{rangeBills.length === 1 ? "" : "s"} — total
                </td>
                <td className="border border-black px-1.5 py-1 text-right text-[13px] font-bold">
                  {formatPaise(rangeBills.reduce((s, b) => s + b.gross, 0))}
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
