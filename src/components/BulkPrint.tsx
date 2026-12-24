"use client";

import { useEffect } from "react";
import { formatPaise } from "@/lib/money";

export type PrintBill = {
  id: number;
  party: string;
  partyPhone: string | null;
  billNo: string;
  billDate: string;
  total: number;
  /** optional bill-level concession: printed as its own line, total goes net */
  discountPct?: number;
  discountPaise?: number;
  lines: { id: number; description: string; pieces: number; rate: number; amount: number }[];
};

/**
 * One print sheet per bill, each starting on a fresh page.
 *
 * Deliberately the SAME strict layout as the single-bill print:
 * Sr No. | Description | Qty | Rate | Amount, plus the grand total, with the
 * depot's company name and address as the heading. Opening the browser's
 * print dialog automatically means "save ten bills as one PDF" is two clicks.
 */
export default function BulkPrint({
  company,
  bills,
  heading,
  partyLabel,
}: {
  company: { name: string; address: string; phone: string ; show?: boolean };
  bills: PrintBill[];
  heading: string;
  partyLabel: string;
}) {
  useEffect(() => {
    // let fonts and layout settle before the dialog opens
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, []);

  if (bills.length === 0) {
    return (
      <div className="p-6 text-[13px] text-ink-muted">
        Nothing to print — no bills matched the current filter.
      </div>
    );
  }

  return (
    <div className="print-area bg-white p-6 text-ink">
      <div className="no-print mb-4 rounded-lg border border-border bg-surface px-3 py-2 text-[12px] text-ink-muted">
        {heading} · {bills.length} bill{bills.length === 1 ? "" : "s"}. The print dialog opens
        by itself — choose <strong>Save as PDF</strong>. Close this tab afterwards.
      </div>

      {bills.map((b, i) => (
        <div
          key={b.id}
          style={{ breakAfter: i === bills.length - 1 ? "auto" : "page" }}
          className="mb-8"
        >
          {company.show !== false && (
            <div className="mb-4 text-center">
              <div className="text-[17px] font-bold">{company.name}</div>
              {company.address && <div className="text-[11px]">{company.address}</div>}
              {company.phone && <div className="text-[11px]">{company.phone}</div>}
            </div>
          )}

          <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
            <div>
              {partyLabel}: <strong>{b.party}</strong>
              {b.partyPhone ? ` · ${b.partyPhone}` : ""}
            </div>
            <div>
              Bill No. <strong>{b.billNo || "—"}</strong> &nbsp; Date:{" "}
              <strong>{b.billDate}</strong>
            </div>
          </div>

          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr>
                <th className="border border-black px-1.5 py-1 text-left font-semibold">Sr No.</th>
                <th className="border border-black px-1.5 py-1 text-left font-semibold">
                  Description
                </th>
                <th className="border border-black px-1.5 py-1 text-right font-semibold">Qty</th>
                <th className="border border-black px-1.5 py-1 text-right font-semibold">Rate</th>
                <th className="border border-black px-1.5 py-1 text-right font-semibold">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {b.lines.map((l, idx) => (
                <tr key={l.id}>
                  <td className="border border-black px-1.5 py-1">{idx + 1}</td>
                  <td className="border border-black px-1.5 py-1">{l.description}</td>
                  <td className="border border-black px-1.5 py-1 text-right">{l.pieces}</td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(l.rate)}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(l.amount)}
                  </td>
                </tr>
              ))}
              {b.discountPaise ? (
                <tr>
                  <td colSpan={4} className="border border-black px-1.5 py-1 text-right">
                    Discount ({b.discountPct}%)
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    − {formatPaise(b.discountPaise)}
                  </td>
                </tr>
              ) : null}
              <tr>
                <td colSpan={4} className="border border-black px-1.5 py-1 text-right font-bold">
                  Grand Total
                </td>
                <td className="border border-black px-1.5 py-1 text-right font-bold">
                  {formatPaise(b.total - (b.discountPaise ?? 0))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
