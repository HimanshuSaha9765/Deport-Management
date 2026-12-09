"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save, TriangleAlert } from "lucide-react";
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
import SearchableSelect from "@/components/SearchableSelect";
import { openBillsAction, savePaymentAction, type OpenBill } from "../actions";
import { todayIST } from "@/lib/date";

type Existing = {
  id: number;
  customerId: number;
  payDate: string;
  modeId: number;
  amount: string;
  roundoff: string;
  strategy: "fifo" | "specific";
  note: string;
  billIds: number[];
};

export default function PaymentForm({
  depotName,
  customers,
  modes,
  roundoffLimit,
  existing,
}: {
  depotName: string;
  customers: {
    id: number;
    name: string;
    phone: string | null;
    outstanding: number;
    advance: number;
  }[];
  modes: { id: number; name: string; kind: string }[];
  roundoffLimit: number;
  existing: Existing | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  const today = todayIST();
  const [customerId, setCustomerId] = useState(
    String(existing?.customerId ?? ""),
  );
  const [payDate, setPayDate] = useState(existing?.payDate ?? today);
  const [modeId, setModeId] = useState(
    String(existing?.modeId ?? modes[0]?.id ?? ""),
  );
  const [amount, setAmount] = useState(existing?.amount ?? "");
  const [roundoff, setRoundoff] = useState(existing?.roundoff ?? "");
  const [strategy, setStrategy] = useState<"fifo" | "specific">(
    existing?.strategy ?? "fifo",
  );
  const [picked, setPicked] = useState<number[]>(existing?.billIds ?? []);
  const [note, setNote] = useState(existing?.note ?? "");
  const [bills, setBills] = useState<OpenBill[]>([]);
  const [loading, setLoading] = useState(false);
  const firstLoad = useRef(true);

  const customer = customers.find((c) => String(c.id) === customerId);

  useEffect(() => {
    if (!customerId) {
      setBills([]);
      setPicked([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    openBillsAction(Number(customerId), existing?.id).then((b) => {
      if (cancelled) return;
      setBills(b);
      // on an edit the bills this payment already targets must survive the
      // first load, otherwise reopening the form would silently re-FIFO it
      if (firstLoad.current && existing) {
        firstLoad.current = false;
      } else {
        setPicked([]);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [customerId, existing?.id]);

  const amountPaise = toPaise(amount || "0");
  const roundoffPaise = toPaise(roundoff || "0");

  // The two directions behave differently:
  //   round-off ABOVE zero  = a tip handed over on top. It settles nothing
  //                           and never becomes an advance, but it IS cash.
  //   round-off BELOW zero  = forgiven. It settles the bill but was never
  //                           cash, so money in hand does not move for it.
  const tip = Math.max(roundoffPaise, 0);
  const writeOff = Math.max(-roundoffPaise, 0);
  const totalDue = bills.reduce((s, b) => s + b.due, 0);
  // forgiveness can only settle dues that exist — the server caps it the
  // same way, so the preview and the advance estimate must cap it here too
  const appliedWriteOff = Math.min(writeOff, totalDue);
  const settleTotal = amountPaise + appliedWriteOff;
  const cashMovement = amountPaise + tip;
  const overLimit = Math.abs(roundoffPaise) > roundoffLimit;
  const advance = Math.max(0, settleTotal - totalDue);
  // a write-off settles a bill; with no open bill there is nothing to
  // forgive and the server would refuse the save — say so before it tries
  const writeOffWithoutBills = writeOff > 0 && totalDue === 0;

  /** Preview of which bills this payment lands on, in the real order. */
  const preview = useMemo(() => {
    const queue =
      strategy === "specific"
        ? [
            ...picked
              .map((id) => bills.find((b) => b.bill_id === id))
              .filter(
                Boolean as unknown as (
                  b: OpenBill | undefined,
                ) => b is OpenBill,
              ),
            ...bills.filter((b) => !picked.includes(b.bill_id)),
          ]
        : bills;

    let left = settleTotal;
    return queue.map((b) => {
      const take = Math.max(0, Math.min(left, b.due));
      left -= take;
      return { bill: b, take, after: b.due - take };
    });
  }, [bills, picked, strategy, settleTotal]);

  const touched = preview.filter((p) => p.take > 0);

  function save() {
    if (writeOffWithoutBills) {
      alert(
        "The write-off has nothing to settle — this customer has no unpaid bill.\n" +
          "A compromise can only be entered against a bill that is still owed.",
      );
      return;
    }
    if (overLimit) {
      const ok = confirm(
        `Round-off ${formatPaise(roundoffPaise)} is beyond the limit of ${formatPaise(
          roundoffLimit,
        )}.\n\nSave anyway?`,
      );
      if (!ok) return;
    }
    if (advance > 0) {
      const ok = confirm(
        `This is more than ${customer?.name ?? "the customer"} owes.\n\n` +
          `Outstanding: ${formatPaise(totalDue)}\n` +
          `Settling: ${formatPaise(settleTotal)}\n\n` +
          `${formatPaise(advance)} will be held as an advance. Continue?`,
      );
      if (!ok) return;
    }
    start(async () => {
      const r = await savePaymentAction({
        id: existing?.id,
        customer_id: Number(customerId),
        pay_date: payDate,
        mode_id: Number(modeId),
        amount_paise: amountPaise,
        roundoff_paise: roundoffPaise,
        strategy,
        bill_ids: picked,
        note,
      });
      setResult(r);
      if (r.ok) {
        router.push("/payments");
        router.refresh();
      }
    });
  }

  const togglePick = (id: number) =>
    setPicked((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  return (
    <div className="space-y-4">
      <PageHeader
        title={existing ? "Edit payment" : "Record payment"}
        subtitle={
          existing
            ? `${depotName} · re-allocated from scratch when you save`
            : `${depotName} · money received`
        }
      >
        <button
          onClick={() => router.push("/payments")}
          className={btnGhostCls}
        >
          Cancel
        </button>
        <button
          onClick={save}
          disabled={pending || !customerId || amountPaise <= 0}
          className={btnCls}
        >
          <span className="inline-flex items-center gap-1.5">
            <Save size={14} />{" "}
            {pending ? "Saving…" : existing ? "Update payment" : "Save payment"}
          </span>
        </button>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <div className="grid gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6">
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
                label:
                  c.name +
                  (c.outstanding > 0
                    ? ` · owes ${formatPaise(c.outstanding)}`
                    : "") +
                  (c.advance > 0
                    ? ` · ${formatPaise(c.advance)} in credit`
                    : ""),
              })),
            ]}
          />
        </Field>
        <Field label="Date *">
          <input
            type="date"
            value={payDate}
            onChange={(e) => setPayDate(e.target.value)}
            className={inputCls}
          />
        </Field>
        <Field label="Mode *">
          <select
            value={modeId}
            onChange={(e) => setModeId(e.target.value)}
            className={inputCls}
          >
            {modes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Payment given ₹ *" hint="what the customer handed over">
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputCls + " text-right"}
          />
        </Field>
        <Field
          label="Round-off ₹"
          hint={`+ tip on top, − forgiven · limit ${formatPaise(roundoffLimit)}`}
        >
          <input
            inputMode="decimal"
            value={roundoff}
            onChange={(e) => setRoundoff(e.target.value)}
            placeholder="0"
            className={`${inputCls} text-right ${overLimit ? "border-warn" : ""}`}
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

      {customerId && (
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            {
              label: "Outstanding now",
              value: formatPaise(totalDue),
              tone: "text-neg",
            },
            {
              label: "Settling",
              value: formatPaise(settleTotal),
              tone: "text-pos",
            },
            {
              label: "Money in hand +",
              value: formatPaise(cashMovement),
              tone: "text-pos",
            },
            {
              label: advance > 0 ? "Becomes advance" : "Advance",
              value: advance > 0 ? formatPaise(advance) : "—",
              tone: advance > 0 ? "text-warn" : "text-ink-subtle",
            },
          ].map((c) => (
            <div
              key={c.label}
              className="rounded-lg border border-border bg-surface p-3"
            >
              <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
                {c.label}
              </div>
              <div className={`tabular mt-1 text-lg font-medium ${c.tone}`}>
                {c.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {roundoffPaise !== 0 && customerId && (
        <div className="rounded-lg border border-border bg-surface px-3 py-2 text-[12px] text-ink-muted">
          {tip > 0 ? (
            <>
              <strong>{formatPaise(tip)}</strong> is a tip on top. Bills settle
              on <strong>{formatPaise(amountPaise)}</strong>, and money in hand
              rises by <strong>{formatPaise(cashMovement)}</strong>.
            </>
          ) : writeOffWithoutBills ? (
            <>
              <strong>{formatPaise(writeOff)}</strong> is forgiven, but this
              customer has no unpaid bill — a write-off needs one to settle
              against, so this cannot be saved.
            </>
          ) : (
            <>
              <strong>{formatPaise(appliedWriteOff)}</strong> is forgiven, so{" "}
              <strong>{formatPaise(settleTotal)}</strong> of bills clears. Money
              in hand rises by <strong>{formatPaise(amountPaise)}</strong> only
              — the write-off is a loss, not cash taken out.
            </>
          )}
        </div>
      )}

      {overLimit && (
        <div className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn-soft px-3 py-2 text-[12px] text-ink-muted">
          <TriangleAlert size={14} className="mt-0.5 shrink-0 text-warn" />
          Round-off {formatPaise(roundoffPaise)} is beyond the{" "}
          {formatPaise(roundoffLimit)} limit set in Settings. You will be asked
          to confirm before it saves.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] uppercase tracking-wide text-ink-subtle">
          Apply to
        </span>
        {(["fifo", "specific"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStrategy(s)}
            className={`rounded-md border px-2.5 py-1 text-[12px] ${
              strategy === s
                ? "border-brand bg-brand-soft text-brand"
                : "border-border text-ink-muted hover:bg-bg"
            }`}
          >
            {s === "fifo" ? "Oldest bills first (FIFO)" : "Chosen bills"}
          </button>
        ))}
        {strategy === "specific" && (
          <span className="text-[11px] text-ink-subtle">
            Tick the bills to clear. Anything left over flows onto the oldest
            remaining bills.
          </span>
        )}
      </div>

      {customerId && (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                {strategy === "specific" && <th className="w-8 px-3 py-2"></th>}
                <th className="px-3 py-2 font-medium">Bill date</th>
                <th className="px-3 py-2 font-medium">Bill no.</th>
                <th className="px-3 py-2 font-medium">Due on</th>
                <th className="px-3 py-2 text-right font-medium">Bill</th>
                <th className="px-3 py-2 text-right font-medium">
                  Outstanding
                </th>
                <th className="px-3 py-2 text-right font-medium">
                  This payment
                </th>
                <th className="px-3 py-2 text-right font-medium">Left after</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-3 py-4 text-center text-ink-subtle"
                  >
                    Loading bills…
                  </td>
                </tr>
              ) : preview.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-3 py-4 text-center text-ink-subtle"
                  >
                    Nothing outstanding. The whole amount will be held as an
                    advance.
                  </td>
                </tr>
              ) : (
                preview.map(({ bill, take, after }) => (
                  <tr
                    key={bill.bill_id}
                    className={`border-b border-border last:border-0 ${
                      take > 0 ? "bg-pos-soft/30" : ""
                    }`}
                  >
                    {strategy === "specific" && (
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={picked.includes(bill.bill_id)}
                          onChange={() => togglePick(bill.bill_id)}
                          className="h-3.5 w-3.5"
                        />
                      </td>
                    )}
                    <td className="tabular px-3 py-2">{bill.bill_date}</td>
                    <td className="px-3 py-2 font-medium">{bill.bill_no}</td>
                    <td
                      className={`tabular px-3 py-2 ${bill.overdue ? "text-neg" : "text-ink-muted"}`}
                    >
                      {bill.due_on}
                      {bill.overdue && " · overdue"}
                    </td>
                    <td className="tabular px-3 py-2 text-right">
                      {formatPaise(bill.gross)}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-neg">
                      {formatPaise(bill.due)}
                    </td>
                    <td className="tabular px-3 py-2 text-right font-medium text-pos">
                      {take > 0 ? formatPaise(take) : "—"}
                    </td>
                    <td
                      className={`tabular px-3 py-2 text-right font-medium ${
                        after === 0 ? "text-pos" : ""
                      }`}
                    >
                      {after === 0 ? "cleared" : formatPaise(after)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {touched.length > 0 && (
              <tfoot>
                <tr className="bg-bg font-medium">
                  <td
                    colSpan={strategy === "specific" ? 6 : 5}
                    className="px-3 py-2 text-right text-[12px] text-ink-muted"
                  >
                    {touched.length} bill{touched.length === 1 ? "" : "s"}{" "}
                    touched
                    {touched.filter((t) => t.after === 0).length > 0 &&
                      ` · ${touched.filter((t) => t.after === 0).length} cleared`}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-pos">
                    {formatPaise(touched.reduce((s, t) => s + t.take, 0))}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {formatPaise(Math.max(0, totalDue - settleTotal))}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}
