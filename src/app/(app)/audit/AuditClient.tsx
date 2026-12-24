"use client";

import { Fragment, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer, Search, Trash2 } from "lucide-react";
import {
  Empty,
  PageHeader,
  Pill,
  btnCls,
  btnDangerCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import PrintHeader, { type Company } from "@/components/PrintHeader";
import { stampIST } from "@/lib/date";
import { deleteAuditEntriesAction } from "./actions";

export type AuditRow = {
  id: number;
  at: string;
  entity: string;
  entity_id: number | null;
  action: string;
  actor: string | null;
  depot_id: number | null;
  fy_start_year: number | null;
  summary: string;
  details: unknown;
};

export type Filters = { entity: string; from: string; to: string; q: string };

/** The filter dropdown and the label of every row come from this one map. */
const ENTITIES: { key: string; label: string }[] = [
  { key: "sales_bill", label: "Sales bills (outgoing)" },
  { key: "purchase_bill", label: "Purchase bills (incoming)" },
  { key: "payment", label: "Payments received" },
  { key: "supplier_payment", label: "Supplier payments" },
  { key: "expense", label: "Expenses" },
  { key: "return", label: "Returns" },
  { key: "damage", label: "Damage & loss" },
  { key: "correction", label: "Stock corrections" },
  { key: "customer", label: "Customers" },
  { key: "supplier", label: "Suppliers" },
  { key: "offer", label: "Offer tiers" },
  { key: "auth", label: "Logins" },
];

const entityLabel = (key: string) => ENTITIES.find((e) => e.key === key)?.label ?? key;

function ActionPill({ action }: { action: string }) {
  const tone =
    action === "create"
      ? "pos"
      : action === "delete"
        ? "neg"
        : action === "update"
          ? "warn"
          : action === "login_failed"
            ? "neg"
            : "brand";
  const label =
    action === "logout_idle"
      ? "idle sign-out"
      : action === "login_failed"
        ? "failed sign-in"
        : action === "login"
          ? "sign-in"
          : action === "logout"
            ? "sign-out"
            : action;
  return <Pill tone={tone as "pos" | "neg" | "warn" | "brand"}>{label}</Pill>;
}

export default function AuditClient({
  rows,
  filters,
  company,
}: {
  rows: AuditRow[];
  filters: Filters;
  company: Company;
}) {
  const router = useRouter();
  const [entity, setEntity] = useState(filters.entity);
  const [from, setFrom] = useState(filters.from);
  const [to, setTo] = useState(filters.to);
  const [q, setQ] = useState(filters.q);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState<number | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();

  /** Apply pushes the filters into the URL; the server re-queries, and the
   *  print sheet below reads the same filtered rows — screen and paper can
   *  never disagree. */
  function apply(next?: Partial<Filters>) {
    const f = { entity, from, to, q, ...next };
    const p = new URLSearchParams();
    if (f.entity) p.set("entity", f.entity);
    if (f.from) p.set("from", f.from);
    if (f.to) p.set("to", f.to);
    if (f.q.trim()) p.set("q", f.q.trim());
    router.push(`/audit${p.toString() ? `?${p}` : ""}`);
  }

  const filterDesc = useMemo(() => {
    const parts: string[] = [];
    parts.push(entity ? entityLabel(entity) : "Everything");
    if (from) parts.push(`from ${from}`);
    if (to) parts.push(`to ${to}`);
    if (q.trim()) parts.push(`containing “${q.trim()}”`);
    return parts.join(" · ");
  }, [entity, from, to, q]);

  const toggle = (id: number) =>
    setSel((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const allSelected = rows.length > 0 && rows.every((r) => sel.has(r.id));

  const del = (ids: number[], confirmMsg: string) => {
    if (!confirm(confirmMsg)) return;
    start(async () => {
      const r = await deleteAuditEntriesAction(ids);
      setResult(r);
      if (r.ok) {
        setSel(new Set());
        setOpen(null);
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <PageHeader
          title="Audit Logs"
          subtitle={`Every entry created, edited or deleted — plus every sign-in · ${rows.length} shown${
            rows.length === 500 ? " (latest 500 of the filter)" : ""
          }`}
        >
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={13} /> Save as PDF
            </span>
          </button>
          <button
            className={btnDangerCls}
            disabled={pending || sel.size === 0}
            onClick={() =>
              del(
                [...sel],
                `Delete ${sel.size} selected audit entr${sel.size === 1 ? "y" : "ies"} permanently? This cannot be undone.`,
              )
            }
          >
            <span className="inline-flex items-center gap-1.5">
              <Trash2 size={13} /> Delete selected ({sel.size})
            </span>
          </button>
        </PageHeader>

        {result && (
          <div
            className={`rounded-md border px-3 py-2 text-[13px] ${
              result.ok ? "border-pos bg-pos-soft text-pos" : "border-neg bg-neg-soft text-neg"
            }`}
          >
            {result.message}
          </div>
        )}

        {/* filters — type, date range, free text */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={entity}
            onChange={(e) => {
              setEntity(e.target.value);
              apply({ entity: e.target.value });
            }}
            className={inputCls + " w-auto"}
          >
            <option value="">All entries</option>
            {ENTITIES.map((e) => (
              <option key={e.key} value={e.key}>
                {e.label}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className={inputCls + " w-auto"}
            title="From date"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className={inputCls + " w-auto"}
            title="To date"
          />
          <div className="relative min-w-[180px] flex-1">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") apply();
              }}
              placeholder="Search who / what…"
              className={inputCls + " pl-8"}
            />
          </div>
          <button onClick={() => apply()} className={btnCls}>
            Apply
          </button>
        </div>

        <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                <th className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={(e) =>
                      setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())
                    }
                    aria-label="Select all shown"
                  />
                </th>
                <th className="px-3 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Who</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="px-3 py-2 font-medium">Action</th>
                <th className="px-3 py-2 font-medium">What</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr
                    className="cursor-pointer border-b border-border hover:bg-bg/60"
                    onClick={() => setOpen(open === r.id ? null : r.id)}
                  >
                    <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={sel.has(r.id)}
                        onChange={() => toggle(r.id)}
                        aria-label={`Select entry ${r.id}`}
                      />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-ink-muted tabular">
                      {stampIST(new Date(r.at))}
                    </td>
                    <td className="px-3 py-2">{r.actor ?? "—"}</td>
                    <td className="px-3 py-2 text-ink-muted">{entityLabel(r.entity)}</td>
                    <td className="px-3 py-2">
                      <ActionPill action={r.action} />
                    </td>
                    <td className="px-3 py-2">{r.summary}</td>
                    <td className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        className={btnDangerCls}
                        disabled={pending}
                        onClick={() =>
                          del(
                            [r.id],
                            `Delete this audit entry permanently?\n\n${r.summary}`,
                          )
                        }
                        title="Delete entry"
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                  {open === r.id && (
                    <tr className="border-b border-border bg-surface-2">
                      <td colSpan={7} className="px-3 py-3">
                        <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                          Full detail{r.entity_id !== null ? ` · reference #${r.entity_id}` : ""}
                          {r.fy_start_year !== null ? ` · FY ${r.fy_start_year}-${String(r.fy_start_year + 1).slice(2)}` : ""}
                        </div>
                        {r.details === null || r.details === undefined ? (
                          <span className="text-[12px] text-ink-subtle">
                            No extra detail was stored for this entry.
                          </span>
                        ) : (
                          <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-surface p-2.5 font-mono text-[11px] leading-relaxed">
                            {JSON.stringify(r.details, null, 2)}
                          </pre>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <Empty text="No audit entries match these filters." />}
        </div>
        <CardList>

            {rows.length === 0 ? (
              <Empty text="No audit entries match these filters." />
            ) : (
              <>
                {rows.map((r) => (
                  <div key={r.id}>
                    <Card
                      title={r.summary}
                      subtitle={`${stampIST(new Date(r.at))} · ${r.actor ?? "—"} · ${entityLabel(r.entity)}`}
                      right={<ActionPill action={r.action} />}
                      lines={r.entity_id !== null ? <span>#{r.entity_id}</span> : null}
                      onClick={() => setOpen(open === r.id ? null : r.id)}
                      actions={
                        <>
                          <input
                            type="checkbox"
                            checked={sel.has(r.id)}
                            onChange={() => toggle(r.id)}
                            aria-label={`Select entry ${r.id}`}
                          />
                          <button
                            className={btnDangerCls + " ml-auto"}
                            disabled={pending}
                            onClick={() =>
                              del(
                                [r.id],
                                `Delete this audit entry permanently?\n\n${r.summary}`,
                              )
                            }
                            title="Delete entry"
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      }
                    />
                    {open === r.id && (
                      <div className="mt-1.5 rounded-lg border border-border bg-surface-2 p-3">
                        <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                          Full detail{r.entity_id !== null ? ` · reference #${r.entity_id}` : ""}
                          {r.fy_start_year !== null
                            ? ` · FY ${r.fy_start_year}-${String(r.fy_start_year + 1).slice(2)}`
                            : ""}
                        </div>
                        {r.details === null || r.details === undefined ? (
                          <span className="text-[12px] text-ink-subtle">
                            No extra detail was stored for this entry.
                          </span>
                        ) : (
                          <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-surface p-2.5 font-mono text-[11px] leading-relaxed">
                            {JSON.stringify(r.details, null, 2)}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}
        </CardList>
      </div>

      {/* ── PDF, exactly as filtered ───────────────────────────────────── */}
      <div className="print-area hidden">
        <PrintHeader company={company} />
        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>Audit log</strong> · {filterDesc}
          </div>
          <div className="tabular">Printed {stampIST(new Date())}</div>
        </div>
        <table className="w-full border-collapse text-[10.5px]">
          <thead>
            <tr>
              {["When (IST)", "Who", "Type", "Action", "What"].map((h) => (
                <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`pa${r.id}`}>
                <td className="whitespace-nowrap border border-black px-1.5 py-1 tabular">
                  {stampIST(new Date(r.at))}
                </td>
                <td className="border border-black px-1.5 py-1">{r.actor ?? "—"}</td>
                <td className="border border-black px-1.5 py-1">{entityLabel(r.entity)}</td>
                <td className="border border-black px-1.5 py-1">{r.action}</td>
                <td className="border border-black px-1.5 py-1">{r.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-1.5 text-[10.5px]">
          {rows.length} entr{rows.length === 1 ? "y" : "ies"}
        </div>
      </div>
    </div>
  );
}
