"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Eye, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import {
  Banner,
  Empty,
  PageHeader,
  btnCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";
import { DateRange, KpiRow, inRange } from "@/components/DateRange";
import { deletePaymentAction } from "./actions";
import { todayIST } from "@/lib/date";

type Payment = {
  id: number;
  payDate: string;
  customer: string;
  customerId: number;
  mode: string;
  modeKind: string;
  amount: number;
  roundoff: number;
  advance: number;
  strategy: string;
  billsTouched: number;
  billsSettled: number;
  running: number;
  note: string | null;
};

type Sort = "latest" | "oldest" | "highValue" | "lowValue";

const SORTS: { id: Sort; label: string }[] = [
  { id: "latest", label: "Latest" },
  { id: "oldest", label: "Oldest" },
  { id: "highValue", label: "High value" },
  { id: "lowValue", label: "Low value" },
];

export default function PaymentsClient({
  role,
  depotName,
  company,
  fyLabel,
  payments,
}: {
  role: "admin" | "manager";
  depotName: string;
  company: { name: string; address: string; phone: string ; show?: boolean };
  fyLabel: string;
  payments: Payment[];
}) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("latest");
  const [party, setParty] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();

  const parties = useMemo(
    () => [...new Set(payments.map((p) => p.customer))].sort(),
    [payments],
  );

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = payments.filter((p) => {
      if (!inRange(p.payDate, from, to)) return false;
      if (party && p.customer !== party) return false;
      return q ? `${p.customer} ${p.mode}`.toLowerCase().includes(q) : true;
    });
    const byDate = (a: Payment, b: Payment) =>
      a.payDate === b.payDate ? a.id - b.id : a.payDate < b.payDate ? -1 : 1;
    switch (sort) {
      case "oldest":
        return list.sort(byDate);
      case "highValue":
        return list.sort((a, b) => b.amount - a.amount);
      case "lowValue":
        return list.sort((a, b) => a.amount - b.amount);
      default:
        return list.sort((a, b) => byDate(b, a));
    }
  }, [payments, search, party, sort, from, to]);

  const total = shown.reduce((s, p) => s + p.amount, 0);
  const cash = shown.filter((p) => p.modeKind === "cash").reduce((s, p) => s + p.amount, 0);
  const online = total - cash;
  // Only the write-offs belong in this figure: a positive round-off is a tip
  // the depot actually holds, not money lost.
  const writeOffTotal = shown.reduce((s, p) => s + Math.min(p.roundoff, 0), 0);
  const tipTotal = shown.reduce((s, p) => s + Math.max(p.roundoff, 0), 0);

  function remove(p: Payment) {
    if (
      !confirm(
        `Delete ${formatPaise(p.amount)} from ${p.customer}?\n\n` +
          `${p.billsTouched} bill(s) will go back to outstanding.`,
      )
    )
      return;
    start(async () => setResult(await deletePaymentAction(p.id)));
  }

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
      <PageHeader title="Payments" subtitle={`${depotName} · received in ${fyLabel}`}>
        <button onClick={() => window.print()} className={btnGhostCls}>
          <span className="inline-flex items-center gap-1.5">
            <Printer size={14} /> Save as PDF
          </span>
        </button>
        <Link href="/payments/new" className={btnCls}>
          <span className="inline-flex items-center gap-1.5">
            <Plus size={14} /> Record payment
          </span>
        </Link>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <KpiRow
        items={[
          { label: "Received", value: formatPaise(total) },
          { label: "Cash", value: formatPaise(cash) },
          { label: "Online / bank", value: formatPaise(online) },
          { label: "Tips kept in hand", value: formatPaise(tipTotal), tone: "text-pos" },
          {
            label: "Round-off written off",
            value: formatPaise(writeOffTotal),
            tone: writeOffTotal < 0 ? "text-neg" : "",
          },
        ]}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Customer or mode…"
            className={inputCls + " pl-8"}
          />
        </div>
        <select
          value={party}
          onChange={(e) => setParty(e.target.value)}
          className={inputCls + " w-auto"}
        >
          <option value="">All customers</option>
          {parties.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} inputCls={inputCls} />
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

      {shown.length === 0 ? (
        <Empty title="No payments" hint="Record one with the button above." />
      ) : (
        <>
        <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
          <table className="w-full min-w-[980px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Customer</th>
                <th className="px-3 py-2 font-medium">Mode</th>
                <th className="px-3 py-2 text-right font-medium">Received</th>
                <th className="px-3 py-2 text-right font-medium">Round-off</th>
                <th className="px-3 py-2 text-right font-medium">Advance</th>
                <th className="px-3 py-2 text-right font-medium">Balance after</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id} className="border-b border-border last:border-0 hover:bg-bg/60">
                  <td className="tabular px-3 py-2">{p.payDate}</td>
                  <td className="px-3 py-2 font-medium">{p.customer}</td>
                  <td className="px-3 py-2 text-ink-muted">{p.mode}</td>
                  <td className="tabular px-3 py-2 text-right font-medium text-pos">
                    {formatPaise(p.amount)}
                  </td>
                  <td
                    className={`tabular px-3 py-2 text-right ${
                      p.roundoff < 0 ? "text-neg" : p.roundoff > 0 ? "text-pos" : "text-ink-subtle"
                    }`}
                  >
                    {p.roundoff ? formatPaise(p.roundoff) : "—"}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-warn">
                    {p.advance ? formatPaise(p.advance) : "—"}
                  </td>
                  <td
                    className={`tabular px-3 py-2 text-right font-medium ${
                      p.running < 0 ? "text-pos" : p.running > 0 ? "text-neg" : "text-ink-subtle"
                    }`}
                    title={
                      p.running < 0
                        ? "In credit — the customer is in advance"
                        : "Still owed across all years"
                    }
                  >
                    {formatPaise(p.running)}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1.5">
                      <Link
                        href={`/customers/${recordSlug(p.customerId, p.customer)}`}
                        className={btnGhostCls}
                        title="Customer statement"
                      >
                        <Eye size={13} />
                      </Link>
                      {role === "admin" && (
                        <Link
                          href={`/payments/new?edit=${p.id}`}
                          className={btnGhostCls}
                          title="Edit payment"
                        >
                          <Pencil size={13} />
                        </Link>
                      )}
                      {role === "admin" && (
                        <button
                          onClick={() => remove(p)}
                          disabled={pending}
                          className={btnGhostCls}
                          title="Delete"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-bg font-medium">
                <td colSpan={3} className="px-3 py-2 text-right text-[12px] text-ink-muted">
                  {shown.length} payment{shown.length === 1 ? "" : "s"}
                </td>
                <td className="tabular px-3 py-2 text-right text-pos">{formatPaise(total)}</td>
                <td className="tabular px-3 py-2 text-right text-neg">
                  {formatPaise(writeOffTotal)}
                </td>
                <td colSpan={3}></td>
              </tr>
            </tfoot>
          </table>
        </div>
        <CardList>

            {shown.map((p) => (
              <Card
                key={p.id}
                title={p.customer}
                subtitle={`${p.payDate} · ${p.mode}`}
                right={formatPaise(p.amount)}
                rightTone="text-pos"
                rightSub={
                  <span
                    title={
                      p.running < 0
                        ? "In credit — the customer is in advance"
                        : "Still owed across all years"
                    }
                  >
                    bal {formatPaise(p.running)}
                  </span>
                }
                lines={
                  <>
                    {p.roundoff ? (
                      <span className={p.roundoff < 0 ? "text-neg" : "text-pos"}>
                        round-off {formatPaise(p.roundoff)}
                      </span>
                    ) : null}
                    {p.advance ? <span className="text-warn">advance {formatPaise(p.advance)}</span> : null}
                  </>
                }
                actions={
                  <div className="ml-auto flex gap-1.5">
                    <Link href={`/customers/${recordSlug(p.customerId, p.customer)}`} className={btnGhostCls} title="Customer statement">
                      <Eye size={13} />
                    </Link>
                    {role === "admin" && (
                      <>
                        <Link href={`/payments/new?edit=${p.id}`} className={btnGhostCls} title="Edit payment">
                          <Pencil size={13} />
                        </Link>
                        <button onClick={() => remove(p)} disabled={pending} className={btnGhostCls} title="Delete">
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                }
              />
            ))}
        </CardList>
        </>
      )}
      </div>

      {/* ── PDF: exactly the rows on screen, in the order shown ── */}
      <div className="print-area hidden">
        {company.show !== false && (
          <div className="mb-4 text-center">
            <div className="text-[17px] font-bold">{company.name}</div>
            {company.address && <div className="text-[11px]">{company.address}</div>}
            {company.phone && <div className="text-[11px]">{company.phone}</div>}
          </div>
        )}

        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>Payments received</strong>
            {party ? ` · ${party}` : ""}
            {from || to ? ` · ${from || "start"} to ${to || "today"}` : ` · ${fyLabel}`}
          </div>
          <div>
            Date: <strong>{todayIST()}</strong>
          </div>
        </div>

        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {["Date", "Customer", "Mode", "Money", "Round-off"].map((h) => (
                <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id}>
                <td className="border border-black px-1.5 py-1">{p.payDate}</td>
                <td className="border border-black px-1.5 py-1">{p.customer}</td>
                <td className="border border-black px-1.5 py-1">{p.mode}</td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(p.amount)}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {p.roundoff ? formatPaise(p.roundoff) : ""}
                </td>
              </tr>
            ))}
            <tr>
              <td colSpan={3} className="border border-black px-1.5 py-1 text-right font-bold">
                Total ({shown.length} payment{shown.length === 1 ? "" : "s"})
              </td>
              <td className="border border-black px-1.5 py-1 text-right font-bold">
                {formatPaise(total)}
              </td>
              <td className="border border-black px-1.5 py-1 text-right font-bold">
                {formatPaise(writeOffTotal + tipTotal)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
