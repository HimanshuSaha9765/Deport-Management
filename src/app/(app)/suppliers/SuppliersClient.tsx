"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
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
  deleteSupplierAction,
  saveSupplierAction,
  setSupplierActiveAction,
} from "./actions";

export type Supplier = {
  id: number;
  name: string;
  phone: string | null;
  openingPayable: number;
  kind: "own" | "external";
  isActive: boolean;
  bills: number;
  totalValue: number;
  avgLeadDays: number | null;
  paid: number;
  payable: number;
};

export default function SuppliersClient({
  role,
  depotName,
  fyLabel,
  suppliers,
}: {
  role: "admin" | "manager";
  depotName: string;
  fyLabel: string;
  suppliers: Supplier[];
}) {
  const isAdmin = role === "admin";
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const [search, setSearch] = useState("");

  const run = (fn: (fd: FormData) => Promise<ActionResult>) => (fd: FormData) =>
    start(async () => {
      const r = await fn(fd);
      setResult(r);
      if (r.ok) setEditing(null);
    });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) =>
      q ? `${s.name} ${s.phone ?? ""}`.toLowerCase().includes(q) : true,
    );
  }, [suppliers, search]);

  // "Paid" deliberately excludes own-factory parties: you never pay yourself,
  // so including them would inflate the figure.
  const totalValueFy = suppliers.reduce((s2, x) => s2 + x.totalValue, 0);
  const totalPaidFy = suppliers
    .filter((x) => x.kind !== "own")
    .reduce((s2, x) => s2 + x.paid, 0);
  const totalPayable = suppliers.reduce((s2, x) => s2 + x.payable, 0);
  const leadList = suppliers
    .map((x) => x.avgLeadDays)
    .filter((d): d is number => d !== null);
  const avgArrival = leadList.length
    ? (leadList.reduce((a, b) => a + b, 0) / leadList.length).toFixed(1)
    : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Suppliers & Transport"
        subtitle={`${depotName} · bills, value and paid are for ${fyLabel} · payable and average arrival are continuous`}
      >
        <button onClick={() => setEditing("new")} className={btnCls}>
          <span className="inline-flex items-center gap-1.5">
            <Plus size={14} /> New supplier
          </span>
        </button>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <KpiRow
        items={[
          { label: "Suppliers / transport", value: String(suppliers.length) },
          { label: `Total value ${fyLabel}`, value: formatPaise(totalValueFy) },
          { label: `Paid ${fyLabel} (outside only)`, value: formatPaise(totalPaidFy) },
          {
            label: "Total payable",
            value: formatPaise(totalPayable),
            tone: totalPayable > 0 ? "text-neg" : "",
          },
          { label: "Average arrival", value: avgArrival ? `${avgArrival} days` : "—" },
        ]}
      />

      <div className="relative max-w-sm">
        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search…"
          className={inputCls + " pl-8"}
        />
      </div>

      <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
        <table className="w-full min-w-[900px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
              <th className="px-3 py-2 font-medium">Supplier / Transport</th>
              <th className="px-3 py-2 font-medium">Phone</th>
              <th className="px-3 py-2 text-right font-medium">Bills (FY)</th>
              <th className="px-3 py-2 text-right font-medium">Total value (FY)</th>
              <th className="px-3 py-2 text-right font-medium">Paid (FY)</th>
              <th className="px-3 py-2 text-right font-medium">Payable</th>
              <th className="px-3 py-2 text-right font-medium">Avg arrival</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className="border-b border-border last:border-0 hover:bg-bg/60">
                <td className="px-3 py-2">
                  <span className="font-medium">{s.name}</span>
                  {s.kind === "own" && (
                    <span className="ml-2">
                      <Pill tone="brand">own factory</Pill>
                    </span>
                  )}
                  {!s.isActive && (
                    <span className="ml-2">
                      <Pill tone="muted">inactive</Pill>
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-ink-muted">{s.phone ?? "—"}</td>
                <td className="tabular px-3 py-2 text-right">{s.bills}</td>
                <td className="tabular px-3 py-2 text-right">{formatPaise(s.totalValue)}</td>
                <td className="tabular px-3 py-2 text-right text-ink-muted">
                  {formatPaise(s.paid)}
                </td>
                <td
                  className={`tabular px-3 py-2 text-right font-medium ${
                    s.payable > 0 ? "text-neg" : "text-ink-subtle"
                  }`}
                >
                  {formatPaise(s.payable)}
                </td>
                <td className="tabular px-3 py-2 text-right text-ink-muted">
                  {s.avgLeadDays !== null ? `${s.avgLeadDays} days` : "—"}
                </td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1.5">
                    <Link
                      href={`/suppliers/${recordSlug(s.id, s.name)}`}
                      className={btnGhostCls}
                      title="View bills"
                    >
                      <Eye size={13} />
                    </Link>
                    {isAdmin && (
                      <>
                        <button onClick={() => setEditing(s)} className={btnGhostCls}>
                          <Pencil size={13} />
                        </button>
                        <form action={run(setSupplierActiveAction)}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="active" value={String(!s.isActive)} />
                          <button className={btnGhostCls} disabled={pending}>
                            {s.isActive ? "Disable" : "Enable"}
                          </button>
                        </form>
                        <form
                          action={run(deleteSupplierAction)}
                          onSubmit={(e) => {
                            if (!confirm(`Delete "${s.name}" permanently?`)) e.preventDefault();
                          }}
                        >
                          <input type="hidden" name="id" value={s.id} />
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
        {rows.length === 0 && <Empty text="No suppliers yet." />}
      </div>
      <CardList>

            {rows.map((s) => (
              <Card
                key={s.id}
                title={
                  <>
                    {s.name}
                    {s.kind === "own" && <Pill tone="brand">own factory</Pill>}
                    {!s.isActive && <Pill tone="muted">inactive</Pill>}
                  </>
                }
                subtitle={s.phone ?? "—"}
                right={formatPaise(s.payable)}
                rightTone={s.payable > 0 ? "text-neg" : "text-ink-subtle"}
                rightSub={`FY: ${s.bills} bill${s.bills === 1 ? "" : "s"} · ${formatPaise(s.totalValue)}`}
                lines={
                  <>
                    <span>paid FY {formatPaise(s.paid)}</span>
                    <span>{s.avgLeadDays !== null ? `avg arrival ${s.avgLeadDays} days` : "no arrivals yet"}</span>
                  </>
                }
                actions={
                  <>
                    <Link href={`/suppliers/${recordSlug(s.id, s.name)}`} className={btnGhostCls} title="View bills">
                      <Eye size={13} />
                    </Link>
                    {isAdmin && (
                      <div className="ml-auto flex items-center gap-1.5">
                        <button onClick={() => setEditing(s)} className={btnGhostCls} title="Edit">
                          <Pencil size={13} />
                        </button>
                        <form action={run(setSupplierActiveAction)}>
                          <input type="hidden" name="id" value={s.id} />
                          <input type="hidden" name="active" value={String(!s.isActive)} />
                          <button className={btnGhostCls} disabled={pending}>
                            {s.isActive ? "Disable" : "Enable"}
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
          title={editing === "new" ? "New supplier / transport" : "Edit supplier"}
          onClose={() => setEditing(null)}
        >
          <form action={run(saveSupplierAction)} className="space-y-3">
            <input type="hidden" name="id" value={editing === "new" ? "" : editing.id} />
            <Field
              label="Source type *"
              hint="Own factory: goods are valued but nothing is payable. Outside supplier: the value becomes a payable."
            >
              <select
                name="kind"
                defaultValue={editing === "new" ? "external" : editing.kind}
                className={inputCls}
              >
                <option value="external">Outside supplier / transport</option>
                <option value="own">My own factory</option>
              </select>
            </Field>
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
            <Field label="Opening payable ₹" hint="what you already owed them before you started">
              <input
                name="opening_payable"
                type="number"
                step="0.01"
                min={0}
                defaultValue={
                  editing === "new" ? "0" : (editing.openingPayable / 100).toFixed(2)
                }
                className={inputCls}
              />
            </Field>
            <div className="flex gap-2 border-t border-border pt-3">
              <button className={btnCls} disabled={pending}>
                {editing === "new" ? "Create" : "Save changes"}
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
