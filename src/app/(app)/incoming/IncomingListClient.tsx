"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { Eye, Pencil, Plus, Printer, Search, Trash2 } from "lucide-react";
import {
  Banner,
  Empty,
  PageHeader,
  btnCls,
  btnDangerCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";
import { DateRange, KpiRow, inRange } from "@/components/DateRange";
import { deletePurchaseBillAction } from "./actions";

type Sort = "latest" | "oldest" | "highValue" | "lowValue";

const SORTS: { id: Sort; label: string }[] = [
  { id: "latest", label: "Latest" },
  { id: "oldest", label: "Oldest" },
  { id: "highValue", label: "High value" },
  { id: "lowValue", label: "Low value" },
];

type Bill = {
  id: number;
  billNo: string | null;
  supplier: string;
  dispatchDate: string | null;
  arrivalDate: string;
  total: number;
  products: number;
  cartons: number;
  isOwn: boolean;
};

export default function IncomingListClient({
  role,
  bills,
  depotName,
  fyLabel,
}: {
  role: "admin" | "manager";
  bills: Bill[];
  depotName: string;
  fyLabel: string;
}) {
  const isAdmin = role === "admin";
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("latest");
  const [party, setParty] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const run = (fd: FormData) =>
    start(async () => setResult(await deletePurchaseBillAction(fd)));

  // the supplier picker and the sort stack: filter first, then order
  const parties = useMemo(
    () => [...new Set(bills.map((b) => b.supplier))].sort(),
    [bills],
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = bills.filter((b) => {
      if (!inRange(b.arrivalDate, from, to)) return false;
      if (party && b.supplier !== party) return false;
      return q ? `${b.supplier} ${b.billNo ?? ""}`.toLowerCase().includes(q) : true;
    });
    const byDate = (a: Bill, b: Bill) =>
      a.arrivalDate === b.arrivalDate ? a.id - b.id : a.arrivalDate < b.arrivalDate ? -1 : 1;
    switch (sort) {
      case "oldest":
        return list.sort(byDate);
      case "highValue":
        return list.sort((a, b) => b.total - a.total);
      case "lowValue":
        return list.sort((a, b) => a.total - b.total);
      default:
        return list.sort((a, b) => byDate(b, a));
    }
  }, [bills, search, party, sort, from, to]);

  // printing follows exactly what is on screen, in the same order
  const printIds = (picked.size ? rows.filter((b) => picked.has(b.id)) : rows).map((b) => b.id);
  const printHref = `/incoming/print?ids=${printIds.join(",")}`;

  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const allPicked = rows.length > 0 && rows.every((b) => picked.has(b.id));

  const totalValue = rows.reduce((s, b) => s + b.total, 0);
  const totalCartons = rows.reduce((s, b) => s + b.cartons, 0);
  // the bill number on the most recent arrival in whatever is on screen —
  // by DATE, not by insert order, so a back-dated entry cannot win
  const latestBillNo = (() => {
    const withNo = rows.filter((b) => b.billNo);
    if (!withNo.length) return "—";
    const newest = withNo.reduce((a, b) =>
      b.arrivalDate > a.arrivalDate || (b.arrivalDate === a.arrivalDate && b.id > a.id) ? b : a,
    );
    return newest.billNo ?? "—";
  })();
  const avgLead = (() => {
    const withBoth = rows.filter((b) => b.dispatchDate);
    if (!withBoth.length) return null;
    const sum = withBoth.reduce(
      (s, b) =>
        s +
        (new Date(b.arrivalDate).getTime() - new Date(b.dispatchDate!).getTime()) / 86400000,
      0,
    );
    return (sum / withBoth.length).toFixed(1);
  })();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Incoming"
        subtitle={`${depotName} · FY ${fyLabel} · ${rows.length} bills · ${formatPaise(totalValue)}${
          avgLead ? ` · avg arrival ${avgLead} days` : ""
        }`}
      >
        <Link
          href={printHref}
          target="_blank"
          className={btnGhostCls}
          title="Opens the print sheet for the bills shown, or just the ticked ones"
        >
          <span className="inline-flex items-center gap-1.5">
            <Printer size={14} /> Print {picked.size ? `(${picked.size})` : `all ${rows.length}`}
          </span>
        </Link>
        <Link href="/incoming/new" className={btnCls}>
          <span className="inline-flex items-center gap-1.5">
            <Plus size={14} /> New incoming
          </span>
        </Link>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <KpiRow
        items={[
          { label: "Total value", value: formatPaise(totalValue) },
          { label: "Latest bill no.", value: latestBillNo },
          { label: "Total cartons", value: String(totalCartons) },
          {
            label: "Average arrival",
            value: avgLead ? `${avgLead} days` : "—",
          },
        ]}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-xs flex-1">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search supplier or bill no…"
            className={inputCls + " pl-8"}
          />
        </div>

        <select
          value={party}
          onChange={(e) => setParty(e.target.value)}
          className={inputCls + " w-auto"}
        >
          <option value="">All suppliers / transport</option>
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

      <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
        <table className="w-full min-w-[860px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
              <th className="w-8 px-3 py-2">
                <input
                  type="checkbox"
                  checked={allPicked}
                  onChange={() =>
                    setPicked(allPicked ? new Set() : new Set(rows.map((b) => b.id)))
                  }
                  title="Select all shown"
                  className="h-3.5 w-3.5"
                />
              </th>
              <th className="px-3 py-2 font-medium">Arrival</th>
              <th className="px-3 py-2 font-medium">Supplier / Transport</th>
              <th className="px-3 py-2 font-medium">Bill no.</th>
              <th className="px-3 py-2 text-right font-medium">Products</th>
              <th className="px-3 py-2 text-right font-medium">Cartons</th>
              <th className="px-3 py-2 text-right font-medium">Transit</th>
              <th className="px-3 py-2 text-right font-medium">Total</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => {
              const lead = b.dispatchDate
                ? Math.round(
                    (new Date(b.arrivalDate).getTime() - new Date(b.dispatchDate).getTime()) /
                      86400000,
                  )
                : null;
              return (
                <tr key={b.id} className="border-b border-border last:border-0 hover:bg-bg/60">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={picked.has(b.id)}
                      onChange={() => toggle(b.id)}
                      className="h-3.5 w-3.5"
                    />
                  </td>
                  <td className="px-3 py-2">{b.arrivalDate}</td>
                  <td className="px-3 py-2">
                    <span className="font-medium">{b.supplier}</span>
                    {b.isOwn && (
                      <span className="ml-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-medium text-brand">
                        own factory
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-ink-muted">{b.billNo ?? "—"}</td>
                  <td className="tabular px-3 py-2 text-right">{b.products}</td>
                  <td className="tabular px-3 py-2 text-right">{b.cartons || "—"}</td>
                  <td className="tabular px-3 py-2 text-right text-ink-muted">
                    {lead !== null ? `${lead}d` : "—"}
                  </td>
                  <td className="tabular px-3 py-2 text-right font-medium">
                    {formatPaise(b.total)}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1.5">
                      <Link
                        href={`/incoming/print?ids=${b.id}`}
                        target="_blank"
                        className={btnGhostCls}
                        title="Print this bill"
                      >
                        <Printer size={13} />
                      </Link>
                      <Link href={`/incoming/${recordSlug(b.id, b.supplier, b.arrivalDate)}`} className={btnGhostCls} title="View & print">
                        <Eye size={13} />
                      </Link>
                      {isAdmin && (
                        <>
                          <Link
                            href={`/incoming/new?edit=${b.id}`}
                            className={btnGhostCls}
                            title="Edit"
                          >
                            <Pencil size={13} />
                          </Link>
                          <form
                            action={run}
                            onSubmit={(e) => {
                              if (
                                !confirm(
                                  "Delete this bill permanently? The stock it added will be reversed.",
                                )
                              )
                                e.preventDefault();
                            }}
                          >
                            <input type="hidden" name="id" value={b.id} />
                            <button className={btnDangerCls} disabled={pending}>
                              <Trash2 size={13} />
                            </button>
                          </form>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <Empty text="No incoming bills in this financial year yet." />}
      </div>
      <CardList>

            {rows.length === 0 ? (
              <Empty text="No incoming bills in this financial year yet." />
            ) : (
              <>
                {rows.map((b) => (
                  <Card
                    key={b.id}
                    title={
                      <>
                        {b.supplier}
                        {b.isOwn && (
                          <span className="ml-1.5 rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-medium text-brand">
                            own factory
                          </span>
                        )}
                      </>
                    }
                    subtitle={`${b.arrivalDate} · bill ${b.billNo ?? "—"}`}
                    right={formatPaise(b.total)}
                    lines={
                      <>
                        <span>
                          {b.products} product{b.products === 1 ? "" : "s"}
                        </span>
                        <span>{b.cartons || "—"} cartons</span>
                        {b.dispatchDate ? (
                          <span>
                            transit{" "}
                            {Math.round(
                              (new Date(b.arrivalDate).getTime() - new Date(b.dispatchDate).getTime()) /
                                86400000,
                            )}
                            d
                          </span>
                        ) : null}
                      </>
                    }
                    actions={
                      <>
                        <input
                          type="checkbox"
                          checked={picked.has(b.id)}
                          onChange={() => toggle(b.id)}
                          className="h-3.5 w-3.5"
                          aria-label={`Select bill from ${b.supplier}`}
                        />
                        <div className="ml-auto flex gap-1.5">
                          <Link href={`/incoming/print?ids=${b.id}`} target="_blank" className={btnGhostCls} title="Print this bill">
                            <Printer size={13} />
                          </Link>
                          <Link href={`/incoming/${recordSlug(b.id, b.supplier, b.arrivalDate)}`} className={btnGhostCls} title="View & print">
                            <Eye size={13} />
                          </Link>
                          {isAdmin && (
                            <>
                              <Link href={`/incoming/new?edit=${b.id}`} className={btnGhostCls} title="Edit">
                                <Pencil size={13} />
                              </Link>
                              <form
                                action={run}
                                onSubmit={(e) => {
                                  if (
                                    !confirm(
                                      "Delete this bill permanently? The stock it added will be reversed.",
                                    )
                                  )
                                    e.preventDefault();
                                }}
                              >
                                <input type="hidden" name="id" value={b.id} />
                                <button className={btnDangerCls} disabled={pending}>
                                  <Trash2 size={13} />
                                </button>
                              </form>
                            </>
                          )}
                        </div>
                      </>
                    }
                  />
                ))}
              </>
            )}
      </CardList>
    </div>
  );
}
