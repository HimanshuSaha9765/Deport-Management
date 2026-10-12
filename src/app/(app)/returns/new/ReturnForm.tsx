"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CornerDownLeft, Loader2 } from "lucide-react";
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
import {
  customerBillsAction,
  returnableLinesAction,
  saveReturnAction,
  type BillOption,
  type ReturnableLine,
} from "../actions";

type Existing = {
  id: number;
  customerId: number;
  billId: number;
  returnDate: string;
  refundPaise: number;
  note: string;
  lines: {
    salesLineId: number;
    productId: number;
    pieces: number;
    ratePaise: number;
  }[];
};

export default function ReturnForm({
  customers,
  existing,
  presetBillId,
  today,
}: {
  customers: { id: number; name: string }[];
  existing: Existing | null;
  presetBillId: number;
  today: string;
}) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  const [customerId, setCustomerId] = useState(existing?.customerId ?? 0);
  const [billId, setBillId] = useState(existing?.billId ?? presetBillId ?? 0);
  const [date, setDate] = useState(existing?.returnDate ?? today);
  const [note, setNote] = useState(existing?.note ?? "");
  // Cash handed back at the counter. Leave it at zero and the value simply
  // stays on the customer's account as credit against the next bill.
  const [refund, setRefund] = useState(
    existing?.refundPaise ? (existing.refundPaise / 100).toString() : "",
  );

  const [bills, setBills] = useState<BillOption[]>([]);
  const [lines, setLines] = useState<ReturnableLine[]>([]);
  const [qty, setQty] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(false);

  // keep the saved quantities on the very first load of an edit
  const firstLoad = useRef(Boolean(existing));

  useEffect(() => {
    if (!customerId) {
      setBills([]);
      return;
    }
    customerBillsAction(customerId).then(setBills);
  }, [customerId]);

  useEffect(() => {
    if (!billId) {
      setLines([]);
      setQty({});
      return;
    }
    setLoading(true);
    returnableLinesAction(billId, existing?.id).then((rows) => {
      setLines(rows);
      if (firstLoad.current && existing) {
        const seed: Record<number, string> = {};
        for (const l of existing.lines) seed[l.salesLineId] = String(l.pieces);
        setQty(seed);
        firstLoad.current = false;
      } else {
        setQty({});
      }
      setLoading(false);
    });
  }, [billId, existing]);

  function setPieces(lineId: number, value: string, cap: number) {
    const n = Number(value);
    if (value !== "" && (Number.isNaN(n) || n < 0)) return;
    setQty((q) => ({ ...q, [lineId]: n > cap ? String(cap) : value }));
  }

  /** One click, the whole bill back — the common case after a rejected load. */
  function returnEverything() {
    const all: Record<number, string> = {};
    for (const l of lines)
      if (l.returnable_pieces > 0)
        all[l.sales_line_id] = String(l.returnable_pieces);
    setQty(all);
  }

  const picked = lines
    .map((l) => ({ line: l, pieces: Number(qty[l.sales_line_id] || 0) }))
    .filter((x) => x.pieces > 0);

  const totalPaise = picked.reduce(
    (s, x) => s + x.pieces * x.line.rate_paise,
    0,
  );
  const totalPieces = picked.reduce((s, x) => s + x.pieces, 0);
  const nothingLeft =
    lines.length > 0 && lines.every((l) => l.returnable_pieces === 0);

  const customerName = customers.find((c) => c.id === customerId)?.name ?? "";
  const refundPaise = Math.max(0, toPaise(refund || "0"));
  const creditPaise = Math.max(0, totalPaise - refundPaise);

  function save() {
    if (!customerId)
      return setResult({ ok: false, message: "Pick a customer." });
    if (!billId)
      return setResult({
        ok: false,
        message: "Pick the bill the goods came from.",
      });
    if (picked.length === 0)
      return setResult({
        ok: false,
        message: "Enter how many pieces are coming back.",
      });

    start(async () => {
      const res = await saveReturnAction({
        id: existing?.id,
        customer_id: customerId,
        bill_id: billId,
        return_date: date,
        refund_paise: refundPaise,
        note,
        lines: picked.map((x) => ({
          sales_line_id: x.line.sales_line_id,
          product_id: x.line.product_id,
          pieces: x.pieces,
          rate_paise: x.line.rate_paise,
        })),
      });
      setResult(res);
      if (res.ok) {
        router.push("/returns");
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={existing ? "Edit return" : "New return"}
        subtitle="Goods coming back from a customer, against the bill they were sold on"
      >
        <Link href="/returns" className={btnGhostCls}>
          Cancel
        </Link>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <div className="grid gap-3 rounded-lg border border-border bg-surface p-3 sm:grid-cols-3">
        <Field label="Customer *">
          <SearchableSelect
            value={customerId ? String(customerId) : ""}
            onChange={(v) => {
              setCustomerId(Number(v));
              setBillId(0);
            }}
            className={inputCls}
            placeholder="Select…"
            options={[
              { value: "", label: "Select…" },
              ...customers.map((c) => ({ value: String(c.id), label: c.name })),
            ]}
          />
        </Field>

        <Field
          label="Against bill *"
          hint="only products on this bill can come back"
        >
          <SearchableSelect
            value={billId ? String(billId) : ""}
            onChange={(v) => setBillId(Number(v))}
            className={inputCls}
            disabled={!customerId}
            placeholder={customerId ? "Select…" : "Pick a customer first"}
            options={[
              {
                value: "",
                label: customerId ? "Select…" : "Pick a customer first",
              },
              ...bills.map((b) => ({
                value: String(b.id),
                label: `${b.bill_no} · ${b.bill_date} · ${formatPaise(b.gross)}`,
              })),
            ]}
          />
        </Field>

        <Field label="Return date *">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputCls}
          />
        </Field>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-[13px] text-ink-muted">
          <Loader2 size={14} className="animate-spin" /> Loading the bill…
        </div>
      )}

      {!loading && lines.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold">What is coming back</h2>
            <button
              onClick={returnEverything}
              className={btnGhostCls}
              disabled={nothingLeft}
            >
              <span className="inline-flex items-center gap-1.5">
                <CornerDownLeft size={14} /> Return entire bill
              </span>
            </button>
          </div>

          {nothingLeft && (
            <div className="rounded-lg border border-border bg-warn-soft px-3 py-2 text-[12px] text-warn">
              Everything on this bill has already been returned or adjusted
              away.
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full min-w-[680px] text-[13px]">
              <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 text-right font-medium">Sold</th>
                  <th className="px-3 py-2 text-right font-medium">
                    Already back
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    Can return
                  </th>
                  <th className="px-3 py-2 text-right font-medium">Rate</th>
                  <th className="px-3 py-2 text-right font-medium">
                    Returning
                  </th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lines.map((l) => {
                  const n = Number(qty[l.sales_line_id] || 0);
                  const spent = l.returnable_pieces === 0;
                  return (
                    <tr
                      key={l.sales_line_id}
                      className={spent ? "opacity-50" : ""}
                    >
                      <td className="px-3 py-2">{l.product_name}</td>
                      <td className="tabular px-3 py-2 text-right">
                        {l.sold_pieces}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-ink-subtle">
                        {l.returned_pieces || "—"}
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium">
                        {l.returnable_pieces}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {formatPaise(l.rate_paise)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={l.returnable_pieces}
                          value={qty[l.sales_line_id] ?? ""}
                          onChange={(e) =>
                            setPieces(
                              l.sales_line_id,
                              e.target.value,
                              l.returnable_pieces,
                            )
                          }
                          disabled={spent}
                          placeholder="0"
                          className={`${inputCls} w-24 text-right`}
                        />
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium">
                        {n > 0 ? formatPaise(n * l.rate_paise) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-border bg-surface-2 text-[12px] font-semibold">
                <tr>
                  <td colSpan={5} className="px-3 py-2 text-right">
                    Total coming back
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {totalPieces}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-warn">
                    {formatPaise(totalPaise)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      <div className="grid gap-3 rounded-lg border border-border bg-surface p-3 sm:grid-cols-3">
        <Field label="Cash refunded ₹" hint="leave blank to keep it on account">
          <input
            value={refund}
            onChange={(e) => setRefund(e.target.value)}
            placeholder="0"
            className={`${inputCls} text-right`}
          />
        </Field>

        <Field label="Note" hint="why the goods came back">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="optional"
            className={inputCls}
          />
        </Field>

        <div className="flex items-end justify-end gap-2">
          <Link href="/returns" className={btnGhostCls}>
            Cancel
          </Link>
          <button
            onClick={save}
            disabled={saving || picked.length === 0 || refundPaise > totalPaise}
            className={btnCls}
          >
            {saving ? "Saving…" : existing ? "Update return" : "Save return"}
          </button>
        </div>
      </div>

      {picked.length > 0 && (
        <div className="space-y-1 text-[11px] text-ink-subtle">
          <p>
            {totalPieces} piece{totalPieces === 1 ? "" : "s"} worth{" "}
            {formatPaise(totalPaise)} go back into sellable stock.
          </p>
          {refundPaise > totalPaise ? (
            <p className="text-neg">
              You cannot refund more than the goods are worth.
            </p>
          ) : (
            <p>
              {refundPaise > 0 && (
                <>
                  <strong>{formatPaise(refundPaise)}</strong> leaves the cash
                  box.{" "}
                </>
              )}
              {creditPaise > 0 ? (
                <>
                  The remaining <strong>{formatPaise(creditPaise)}</strong>{" "}
                  stays on {customerName || "the customer"}&rsquo;s account as
                  credit — it clears this bill first, and anything beyond that
                  waits as an advance against the next bill. It never shows as a
                  negative outstanding.
                </>
              ) : (
                <>Nothing is left on account.</>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
