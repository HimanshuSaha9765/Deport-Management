"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { PageHeader, btnCls, inputCls } from "@/components/ui";

const SHEETS = [
  ["Summary", "the year on one page, every headline figure"],
  ["Sales Bills", "gross, returns, net, paid, credit, due, days to clear"],
  ["Sales Lines", "every line, with boxes, cartons, loose and rate"],
  ["Purchase Bills", "with lead days already worked out"],
  ["Purchase Lines", "same shape as the sales lines"],
  ["Payments", "with the outstanding figure straight after each one"],
  ["Payment Allocations", "which payment paid down which bill"],
  ["Returns", "value, refunded in cash, left as credit, still on account"],
  ["Damage & Loss", "valued at purchase cost"],
  ["Stock Corrections", "in or out, with the reason"],
  ["Expenses", "with a running spent-to-date column"],
  ["Cash Book", "every movement with the balance after it"],
  ["Customer Ledger", "lifetime, outstanding and advance per customer"],
  ["Product Ledger", "every movement with running stock on the line"],
  ["Stock Closing", "pieces, average buy and sell, margin, value"],
  ["Supplier Ledger", "purchased, adjusted, paid both ways, still payable"],
];

export default function ExportClient({
  years,
  current,
  depotName,
}: {
  years: { start: number; label: string }[];
  current: number;
  depotName: string;
}) {
  const [fy, setFy] = useState(current);
  const [busy, setBusy] = useState(false);

  function download() {
    setBusy(true);
    // a plain navigation, so the browser handles the file the way it should
    window.location.href = `/api/export?fy=${fy}`;
    // the page never unloads, so release the button after a beat
    setTimeout(() => setBusy(false), 4000);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Export the year"
        subtitle={`A full workbook for ${depotName} — nothing is deleted`}
      />

      <div className="rounded-lg border border-border bg-surface p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-ink-muted">
              Financial year
            </span>
            <select
              value={fy}
              onChange={(e) => setFy(Number(e.target.value))}
              className={inputCls}
            >
              {years.map((y) => (
                <option key={y.start} value={y.start}>
                  {y.label}
                </option>
              ))}
            </select>
          </label>

          <button onClick={download} disabled={busy} className={btnCls}>
            <span className="inline-flex items-center gap-1.5">
              {busy ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              {busy ? "Building the workbook…" : "Download XLSX"}
            </span>
          </button>
        </div>

        <p className="mt-3 max-w-2xl text-[12px] leading-relaxed text-ink-muted">
          Every calculated column is written into the sheet — running stock
          after each movement, what was outstanding straight after each payment,
          a bill&rsquo;s net after returns, days taken to clear, supplier lead
          days, margin per piece. That is the whole point: once the file is open
          you can answer almost any question with a filter, without the app and
          without writing a formula.
        </p>
        <p className="mt-2 max-w-2xl text-[12px] leading-relaxed text-ink-subtle">
          A large year can take a few seconds to build. Nothing is removed from
          the database — this is a copy you can keep, not a clear-out.
        </p>
      </div>

      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="border-b border-border px-4 py-2.5 text-[12px] font-semibold uppercase tracking-wider text-ink-muted">
          What is in the workbook
        </div>
        <ul className="divide-y divide-border">
          {SHEETS.map(([name, what], i) => (
            <li key={name} className="flex gap-3 px-4 py-2 text-[13px]">
              <span className="w-5 shrink-0 text-right text-ink-subtle">
                {i + 1}
              </span>
              <span className="w-44 shrink-0 font-medium">{name}</span>
              <span className="text-ink-muted">{what}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* ── backup: a different job from the export above ──────────────── */}
      <div className="rounded-lg border border-border bg-surface p-4">
        <h2 className="text-[13px] font-semibold">Full backup</h2>
        <p className="mt-1 max-w-2xl text-[12px] text-ink-muted">
          The workbook above is for reading in Excel. This is the opposite:
          every table exactly as stored, in one file, so the whole database
          could be put back if it were ever lost. Supabase&rsquo;s own backups
          on the free plan are thin &mdash; keep a copy of this somewhere of
          your own, roughly once a week, and more often at year end.
        </p>
        <a href="/api/backup" className={`${btnCls} mt-3 inline-flex`} download>
          Download full backup
        </a>
      </div>
    </div>
  );
}
