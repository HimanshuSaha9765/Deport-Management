"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { Eye, Pencil, Plus, Search, Trash2 } from "lucide-react";
import {
  Banner,
  Empty,
  Field,
  Modal,
  PageHeader,
  Pill,
  btnCls,
  btnDangerCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";
import { KpiRow } from "@/components/DateRange";
import {
  deleteCustomerAction,
  saveCustomerAction,
  setCustomerActiveAction,
} from "./actions";

export type Customer = {
  id: number;
  name: string;
  phone: string | null;
  creditDays: number | null;
  openingDue: number;
  openingAdvance: number;
  isActive: boolean;
  outstanding: number;
  advance: number;
  purchasedFy: number;
  lastBillDate: string | null;
  lastBillAmount: number | null;
  lastPayDate: string | null;
  lastPayAmount: number | null;
  lastPayMode: string | null;
};

export default function CustomersClient({
  role,
  customers,
  fyLabel,
  totalPaymentsFy,
  depotName,
  defaultCreditDays,
}: {
  role: "admin" | "manager";
  customers: Customer[];
  fyLabel: string;
  totalPaymentsFy: number;
  depotName: string;
  defaultCreditDays: number;
}) {
  const isAdmin = role === "admin";
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<Customer | "new" | null>(null);
  const [search, setSearch] = useState("");
  const [onlyDue, setOnlyDue] = useState(false);
  const [onlyActiveFy, setOnlyActiveFy] = useState(false);

  const run = (fn: (fd: FormData) => Promise<ActionResult>) => (fd: FormData) =>
    start(async () => {
      const r = await fn(fd);
      setResult(r);
      if (r.ok) setEditing(null);
    });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .filter((c) => (onlyDue ? c.outstanding > 0 : true))
      .filter((c) => (onlyActiveFy ? c.purchasedFy !== 0 : true))
      .filter((c) => (q ? `${c.name} ${c.phone ?? ""}`.toLowerCase().includes(q) : true));
  }, [customers, search, onlyDue, onlyActiveFy]);

  const totalDue = rows.reduce((s, c) => s + c.outstanding, 0);

  const activeCount = customers.filter((c) => c.isActive).length;
  const purchasedFy = customers.reduce((s2, c) => s2 + c.purchasedFy, 0);
  const outstandingTotal = customers.reduce((s2, c) => s2 + c.outstanding, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Customers"
        subtitle={`${depotName} · ${rows.length} shown · total due ${formatPaise(totalDue)}`}
      >
        <button onClick={() => setEditing("new")} className={btnCls}>
          <span className="inline-flex items-center gap-1.5">
            <Plus size={14} /> New customer
          </span>
        </button>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <KpiRow
        items={[
          { label: "Active customers", value: String(activeCount) },
          { label: "Deactivated", value: String(customers.length - activeCount) },
          { label: `Purchased in ${fyLabel}`, value: formatPaise(purchasedFy) },
          {
            label: "Total outstanding",
            value: formatPaise(outstandingTotal),
            tone: outstandingTotal > 0 ? "text-neg" : "",
          },
          { label: `Payments in ${fyLabel}`, value: formatPaise(totalPaymentsFy), tone: "text-pos" },
        ]}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or phone…"
            className={inputCls + " pl-8"}
          />
        </div>
        <label className="flex items-center gap-1.5 text-[12px] text-ink-muted">
          <input type="checkbox" checked={onlyDue} onChange={(e) => setOnlyDue(e.target.checked)} />
          Only with dues
        </label>
        <label className="flex items-center gap-1.5 text-[12px] text-ink-muted">
          <input
            type="checkbox"
            checked={onlyActiveFy}
            onChange={(e) => setOnlyActiveFy(e.target.checked)}
          />
          Only active in FY {fyLabel}
        </label>
      </div>

      <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
        <table className="w-full min-w-[900px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
              <th className="px-3 py-2 font-medium">Customer</th>
              <th className="px-3 py-2 font-medium">Phone</th>
              <th className="px-3 py-2 text-right font-medium">Purchased FY {fyLabel}</th>
              <th className="px-3 py-2 text-right font-medium">Outstanding</th>
              <th className="px-3 py-2 font-medium">Last purchase</th>
              <th className="px-3 py-2 font-medium">Last payment</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="border-b border-border last:border-0 hover:bg-bg/60">
                <td className="px-3 py-2">
                  <span className="font-medium">{c.name}</span>
                  {!c.isActive && (
                    <span className="ml-2">
                      <Pill tone="muted">inactive</Pill>
                    </span>
                  )}
                  {c.advance > 0 && (
                    <span className="ml-2">
                      <Pill tone="brand">advance {formatPaise(c.advance)}</Pill>
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-ink-muted">{c.phone ?? "—"}</td>
                <td className="tabular px-3 py-2 text-right">{formatPaise(c.purchasedFy)}</td>
                <td
                  className={`tabular px-3 py-2 text-right font-medium ${
                    c.outstanding > 0 ? "text-neg" : "text-ink-subtle"
                  }`}
                >
                  {formatPaise(c.outstanding)}
                </td>
                <td className="px-3 py-2 text-ink-muted">
                  {c.lastBillDate ? (
                    <>
                      {c.lastBillDate}
                      <span className="block text-[11px]">
                        {formatPaise(c.lastBillAmount ?? 0)}
                      </span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-3 py-2 text-ink-muted">
                  {c.lastPayDate ? (
                    <>
                      {c.lastPayDate}
                      <span className="block text-[11px]">
                        {formatPaise(c.lastPayAmount ?? 0)}
                        {c.lastPayMode ? ` · ${c.lastPayMode}` : ""}
                      </span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1.5">
                    <Link
                      href={`/customers/${recordSlug(c.id, c.name)}`}
                      className={btnGhostCls}
                      title="Bills and outstanding"
                    >
                      <Eye size={13} />
                    </Link>
                    {isAdmin && (
                      <>
                        <button onClick={() => setEditing(c)} className={btnGhostCls} title="Edit">
                          <Pencil size={13} />
                        </button>
                        <form action={run(setCustomerActiveAction)}>
                          <input type="hidden" name="id" value={c.id} />
                          <input type="hidden" name="active" value={String(!c.isActive)} />
                          <button className={btnGhostCls} disabled={pending}>
                            {c.isActive ? "Disable" : "Enable"}
                          </button>
                        </form>
                        <form
                          action={run(deleteCustomerAction)}
                          onSubmit={(e) => {
                            if (!confirm(`Delete "${c.name}" permanently?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={c.id} />
                          <button className={btnDangerCls} disabled={pending}>
                            <Trash2 size={13} />
                          </button>
                        </form>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <Empty text="No customers match." />}
      </div>
      <CardList>

            {rows.map((c) => (
              <Card
                key={c.id}
                title={
                  <>
                    {c.name}
                    {!c.isActive && <Pill tone="muted">inactive</Pill>}
                    {c.advance > 0 && <Pill tone="brand">advance {formatPaise(c.advance)}</Pill>}
                  </>
                }
                subtitle={c.phone ?? "—"}
                right={formatPaise(c.outstanding)}
                rightTone={c.outstanding > 0 ? "text-neg" : "text-ink-subtle"}
                rightSub={`FY ${fyLabel}: ${formatPaise(c.purchasedFy)}`}
                lines={
                  <>
                    {c.lastBillDate ? (
                      <span>
                        last bill {c.lastBillDate} · {formatPaise(c.lastBillAmount ?? 0)}
                      </span>
                    ) : (
                      <span>no bills yet</span>
                    )}
                    {c.lastPayDate ? (
                      <span>
                        last paid {c.lastPayDate} · {formatPaise(c.lastPayAmount ?? 0)}
                        {c.lastPayMode ? ` · ${c.lastPayMode}` : ""}
                      </span>
                    ) : (
                      <span>no payments yet</span>
                    )}
                  </>
                }
                actions={
                  <>
                    <Link href={`/customers/${recordSlug(c.id, c.name)}`} className={btnGhostCls} title="Bills and outstanding">
                      <Eye size={13} />
                    </Link>
                    {isAdmin && (
                      <div className="ml-auto flex items-center gap-1.5">
                        <button onClick={() => setEditing(c)} className={btnGhostCls} title="Edit">
                          <Pencil size={13} />
                        </button>
                        <form action={run(setCustomerActiveAction)}>
                          <input type="hidden" name="id" value={c.id} />
                          <input type="hidden" name="active" value={String(!c.isActive)} />
                          <button className={btnGhostCls} disabled={pending}>
                            {c.isActive ? "Disable" : "Enable"}
                          </button>
                        </form>
                        <form
                          action={run(deleteCustomerAction)}
                          onSubmit={(e) => {
                            if (!confirm(`Delete "${c.name}" permanently?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={c.id} />
                          <button className={btnDangerCls} disabled={pending}>
                            <Trash2 size={13} />
                          </button>
                        </form>
                      </div>
                    )}
                  </>
                }
              />
            ))}
      </CardList>

      {editing && (
        <Modal
          title={editing === "new" ? "New customer" : "Edit customer"}
          onClose={() => setEditing(null)}
        >
          <form action={run(saveCustomerAction)} className="space-y-3">
            <input type="hidden" name="id" value={editing === "new" ? "" : editing.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name *">
                <input
                  name="name"
                  required
                  autoFocus
                  defaultValue={editing === "new" ? "" : editing.name}
                  className={inputCls}
                />
              </Field>
              <Field label="Phone">
                <input
                  name="phone"
                  defaultValue={editing === "new" ? "" : (editing.phone ?? "")}
                  className={inputCls}
                />
              </Field>
              <Field label="Credit days" hint={`blank = use the default of ${defaultCreditDays}`}>
                <input
                  name="credit_days"
                  type="number"
                  min={0}
                  defaultValue={editing === "new" ? "" : (editing.creditDays ?? "")}
                  className={inputCls}
                />
              </Field>
              <div />
              <Field label="Opening due ₹" hint="what they already owed before you started">
                <input
                  name="opening_due"
                  type="number"
                  step="0.01"
                  min={0}
                  defaultValue={
                    editing === "new" ? "0" : (editing.openingDue / 100).toFixed(2)
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Opening advance ₹" hint="money they had already paid in advance">
                <input
                  name="opening_advance"
                  type="number"
                  step="0.01"
                  min={0}
                  defaultValue={
                    editing === "new" ? "0" : (editing.openingAdvance / 100).toFixed(2)
                  }
                  className={inputCls}
                />
              </Field>
            </div>
            <div className="flex gap-2 border-t border-border pt-3">
              <button className={btnCls} disabled={pending}>
                {editing === "new" ? "Create customer" : "Save changes"}
              </button>
              <button type="button" onClick={() => setEditing(null)} className={btnGhostCls}>
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
