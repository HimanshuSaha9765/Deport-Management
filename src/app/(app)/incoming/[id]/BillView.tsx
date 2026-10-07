"use client";

import Link from "next/link";
import { ArrowLeft, Pencil, Printer } from "lucide-react";
import { PageHeader, btnCls, btnGhostCls } from "@/components/ui";
import { formatPaise, formatQty } from "@/lib/money";

type Bill = {
  id: number;
  billNo: string | null;
  dispatchDate: string | null;
  arrivalDate: string;
  total: number;
  note: string | null;
  supplierName: string;
  isOwn: boolean;
  supplierPhone: string | null;
  companyName: string;
  showCompany?: boolean;
  companyAddress: string;
  companyPhone: string;
  depotName: string;
};

type Line = {
  id: number;
  category: string;
  fullName: string;
  description: string;
  boxes: number;
  piecesPerBox: number;
  cartons: number | null;
  cartonGroup: number | null;
  loose: number;
  pieces: number;
  rate: number;
  amount: number;
  stockAfter: number;
};

export default function BillView({
  role,
  bill,
  lines,
}: {
  role: "admin" | "manager";
  bill: Bill;
  lines: Line[];
}) {
  const lead =
    bill.dispatchDate &&
    Math.round(
      (new Date(bill.arrivalDate).getTime() -
        new Date(bill.dispatchDate).getTime()) /
        86400000,
    );

  return (
    <div className="space-y-4">
      {/* ── screen only ── */}
      <div className="no-print space-y-4">
        <PageHeader
          title={`Incoming · ${bill.supplierName}${bill.isOwn ? " (own factory)" : ""}`}
          subtitle={`Arrived ${bill.arrivalDate}${
            bill.dispatchDate
              ? ` · dispatched ${bill.dispatchDate} · ${lead} days in transit`
              : ""
          }${bill.billNo ? ` · bill ${bill.billNo}` : ""} · stock shown as it stood on ${bill.arrivalDate}`}
        >
          <Link href="/incoming" className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft size={13} /> Back
            </span>
          </Link>
          {role === "admin" && (
            <Link
              href={`/incoming/new?edit=${bill.id}`}
              className={btnGhostCls}
            >
              <span className="inline-flex items-center gap-1.5">
                <Pencil size={13} /> Edit
              </span>
            </Link>
          )}
          <button onClick={() => window.print()} className={btnCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Print
            </span>
          </button>
        </PageHeader>

        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full min-w-[960px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                <th className="px-3 py-2 font-medium">Category</th>
                <th className="px-3 py-2 font-medium">Product</th>
                <th className="px-3 py-2 text-right font-medium">Boxes</th>
                <th className="px-3 py-2 text-right font-medium">Pcs/box</th>
                <th className="px-3 py-2 text-right font-medium">Cartons</th>
                <th className="px-3 py-2 text-right font-medium">Loose</th>
                <th className="px-3 py-2 text-right font-medium">Pieces</th>
                <th className="px-3 py-2 text-right font-medium">Rate</th>
                <th className="px-3 py-2 text-right font-medium">Amount</th>
                <th className="px-3 py-2 text-right font-medium">
                  Stock after
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 text-ink-muted">{l.category}</td>
                  <td className="px-3 py-2 font-medium">{l.fullName}</td>
                  <td className="tabular px-3 py-2 text-right">
                    {l.boxes || "—"}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {l.piecesPerBox || "—"}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {l.cartons ? (
                      <>
                        {l.cartons}
                        {l.cartonGroup && (
                          <span className="ml-1 text-[10px] text-brand">
                            shared
                          </span>
                        )}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {l.loose || "—"}
                  </td>
                  <td className="tabular px-3 py-2 text-right font-medium">
                    {formatQty(l.pieces)}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {formatPaise(l.rate)}
                  </td>
                  <td className="tabular px-3 py-2 text-right font-medium">
                    {formatPaise(l.amount)}
                  </td>
                  <td className="tabular px-3 py-2 text-right text-ink-muted">
                    {formatQty(l.stockAfter)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-bg font-semibold">
                <td colSpan={8} className="px-3 py-2 text-right">
                  Total
                </td>
                <td className="tabular px-3 py-2 text-right">
                  {formatPaise(bill.total)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        {bill.note && (
          <p className="text-[12px] text-ink-muted">
            <span className="font-medium">Note:</span> {bill.note}
          </p>
        )}
      </div>

      {/* ── print only: clean, professional, nothing extra ── */}
      <div className="print-area hidden">
        {bill.showCompany !== false && (
          <div style={{ textAlign: "center", marginBottom: 18 }}>
            <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: 0.3 }}>
              {bill.companyName}
            </div>
            {bill.companyAddress && (
              <div style={{ fontSize: 11, marginTop: 2 }}>
                {bill.companyAddress}
              </div>
            )}
            {bill.companyPhone && (
              <div style={{ fontSize: 11 }}>Phone: {bill.companyPhone}</div>
            )}
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            borderTop: "1px solid #000",
            borderBottom: "1px solid #000",
            padding: "6px 0",
            marginBottom: 12,
            fontSize: 12,
          }}
        >
          <div>
            <strong>{bill.supplierName}</strong>
            {bill.supplierPhone && <div>{bill.supplierPhone}</div>}
          </div>
          <div style={{ textAlign: "right" }}>
            <div>Date: {bill.arrivalDate}</div>
            {bill.billNo && <div>Bill No: {bill.billNo}</div>}
          </div>
        </div>

        <table
          style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}
        >
          <thead>
            <tr>
              <th style={th(36, "left")}>Sr no.</th>
              <th style={th(undefined, "left")}>Description</th>
              <th style={th(70, "right")}>Qty</th>
              <th style={th(80, "right")}>Rate</th>
              <th style={th(95, "right")}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id}>
                <td style={td("left")}>{i + 1}</td>
                <td style={td("left")}>{l.description}</td>
                <td style={td("right")}>{l.pieces.toFixed(2)}</td>
                <td style={td("right")}>{formatPaise(l.rate)}</td>
                <td style={td("right")}>{formatPaise(l.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td
                colSpan={4}
                style={{
                  ...td("right"),
                  fontWeight: 700,
                  borderTop: "1px solid #000",
                }}
              >
                Total
              </td>
              <td
                style={{
                  ...td("right"),
                  fontWeight: 700,
                  borderTop: "1px solid #000",
                }}
              >
                {formatPaise(bill.total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function th(
  width: number | undefined,
  align: "left" | "right",
): React.CSSProperties {
  return {
    width,
    textAlign: align,
    borderBottom: "1px solid #000",
    padding: "5px 6px",
    fontWeight: 600,
  };
}

function td(align: "left" | "right"): React.CSSProperties {
  return {
    textAlign: align,
    padding: "4px 6px",
    borderBottom: "1px solid #e0e0e0",
    verticalAlign: "top",
  };
}
