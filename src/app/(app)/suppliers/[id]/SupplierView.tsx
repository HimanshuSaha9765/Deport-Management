"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye } from "lucide-react";
import { Empty, PageHeader, Pill, btnGhostCls } from "@/components/ui";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";

type Bill = {
  id: number;
  billNo: string | null;
  dispatchDate: string | null;
  arrivalDate: string;
  total: number;
  products: number;
  cartons: number;
  remaining: number;
};

type Sort =
  | "oldest"
  | "latest"
  | "highValue"
  | "lowValue"
  | "highUnpaid"
  | "lowUnpaid";

const SORTS: { id: Sort; label: string }[] = [
  { id: "oldest", label: "Oldest first" },
  { id: "latest", label: "Latest first" },
  { id: "highValue", label: "High value" },
  { id: "lowValue", label: "Low value" },
  { id: "highUnpaid", label: "High unpaid" },
  { id: "lowUnpaid", label: "Low unpaid" },
];

export default function SupplierView({
  supplier,
  fyLabel,
  depotName,
  payable,
  bills,
}: {
  supplier: { id: number; name: string; phone: string | null; isOwn: boolean };
  fyLabel: string;
  depotName: string;
  payable: number;
  bills: Bill[];
}) {
  const router = useRouter();
  const [sort, setSort] = useState<Sort>("oldest");
  const [pendingOnly, setPendingOnly] = useState(false);

  const shown = useMemo(() => {
    const byDate = (a: Bill, b: Bill) =>
      a.arrivalDate === b.arrivalDate
        ? a.id - b.id
        : a.arrivalDate < b.arrivalDate
          ? -1
          : 1;
    const list = pendingOnly
      ? bills.filter((b) => b.remaining > 0)
      : [...bills];
    switch (sort) {
      case "latest":
        return list.sort((a, b) => byDate(b, a));
      case "highValue":
        return list.sort((a, b) => b.total - a.total);
      case "lowValue":
        return list.sort((a, b) => a.total - b.total);
      case "highUnpaid":
        return list.sort((a, b) => b.remaining - a.remaining);
      case "lowUnpaid":
        return list.sort((a, b) => a.remaining - b.remaining);
      default:
        return list.sort(byDate);
    }
  }, [bills, sort, pendingOnly]);

  const totalValue = shown.reduce((s, b) => s + b.total, 0);
  const totalCartons = shown.reduce((s, b) => s + b.cartons, 0);
  const totalRemaining = shown.reduce((s, b) => s + b.remaining, 0);
  const pendingCount = bills.filter((b) => b.remaining > 0).length;

  return (
    <div className="space-y-4">
      <PageHeader
        title={supplier.name}
        subtitle={`${depotName} · bills for ${fyLabel}${
          supplier.phone ? ` · ${supplier.phone}` : ""
        }`}
      >
        <button
          onClick={() => router.push("/suppliers")}
          className={btnGhostCls}
        >
          <span className="inline-flex items-center gap-1.5">
            <ArrowLeft size={14} /> All suppliers
          </span>
        </button>
      </PageHeader>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { label: `Bills in ${fyLabel}`, value: String(bills.length) },
          { label: "Value this year", value: formatPaise(totalValue) },
          { label: "Cartons this year", value: String(totalCartons) },
          {
            label: "Payable (continuous)",
            value: supplier.isOwn ? "—" : formatPaise(payable),
          },
        ].map((c) => (
          <div
            key={c.label}
            className="rounded-lg border border-border bg-surface p-3"
          >
            <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
              {c.label}
            </div>
            <div className="tabular mt-1 text-lg font-medium">{c.value}</div>
          </div>
        ))}
      </div>

      {supplier.isOwn && (
        <div className="rounded-lg border border-border bg-brand-soft/40 px-3 py-2 text-[12px] text-ink-muted">
          <Pill tone="brand">own factory</Pill> Goods are valued so you can see
          the order value reaching this depot, but nothing is payable.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] uppercase tracking-wide text-ink-subtle">
          Sort
        </span>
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
        <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-ink-muted">
          <input
            type="checkbox"
            checked={pendingOnly}
            onChange={(e) => setPendingOnly(e.target.checked)}
            className="h-3.5 w-3.5 accent-current"
          />
          Only bills with payment pending ({pendingCount})
        </label>
      </div>

      {shown.length === 0 ? (
        <Empty
          title={`No bills in ${fyLabel}`}
          hint="Switch the year in the top bar to see others."
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full min-w-[880px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                <th className="px-3 py-2 font-medium">Arrival</th>
                <th className="px-3 py-2 font-medium">Bill no.</th>
                <th className="px-3 py-2 text-right font-medium">Products</th>
                <th className="px-3 py-2 text-right font-medium">Cartons</th>
                <th className="px-3 py-2 text-right font-medium">Transit</th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
                <th className="px-3 py-2 text-right font-medium">
                  Still to pay
                </th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((b) => {
                const transit = b.dispatchDate
                  ? Math.round(
                      (new Date(b.arrivalDate).getTime() -
                        new Date(b.dispatchDate).getTime()) /
                        86400000,
                    )
                  : null;
                return (
                  <tr
                    key={b.id}
                    className="border-b border-border last:border-0 hover:bg-bg/60"
                  >
                    <td className="tabular px-3 py-2">{b.arrivalDate}</td>
                    <td className="px-3 py-2">{b.billNo ?? "—"}</td>
                    <td className="tabular px-3 py-2 text-right">
                      {b.products}
                    </td>
                    <td className="tabular px-3 py-2 text-right">
                      {b.cartons || "—"}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-ink-muted">
                      {transit === null ? "—" : `${transit} d`}
                    </td>
                    <td className="tabular px-3 py-2 text-right font-medium">
                      {formatPaise(b.total)}
                    </td>
                    <td
                      className={`tabular px-3 py-2 text-right font-medium ${
                        b.remaining > 0 ? "text-neg" : "text-ink-subtle"
                      }`}
                    >
                      {supplier.isOwn
                        ? "—"
                        : b.remaining > 0
                          ? formatPaise(b.remaining)
                          : "paid"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link
                        href={`/incoming/${recordSlug(b.id, supplier.name, b.arrivalDate)}`}
                        className={btnGhostCls}
                        title="View products in this bill"
                      >
                        <Eye size={13} />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-bg font-medium">
                <td
                  colSpan={3}
                  className="px-3 py-2 text-right text-[12px] text-ink-muted"
                >
                  {shown.length} bill{shown.length === 1 ? "" : "s"}
                </td>
                <td className="tabular px-3 py-2 text-right">
                  {totalCartons || "—"}
                </td>
                <td></td>
                <td className="tabular px-3 py-2 text-right">
                  {formatPaise(totalValue)}
                </td>
                <td className="tabular px-3 py-2 text-right text-neg">
                  {supplier.isOwn ? "—" : formatPaise(totalRemaining)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
