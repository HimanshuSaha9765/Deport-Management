"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Printer } from "lucide-react";
import { PageHeader, btnGhostCls } from "@/components/ui";
import { formatPaise } from "@/lib/money";

type Bill = {
  id: number;
  billNo: string;
  billDate: string;
  note: string | null;
  customerName: string;
  customerPhone: string | null;
  gross: number;
  returned: number;
  adjusted: number;
  paid: number;
  credit: number;
  roundoff: number;
  due: number;
  settledOn: string | null;
  companyName: string;
  showCompany?: boolean;
  companyAddress: string;
  companyPhone: string;
};

type Line = {
  id: number;
  sr: number;
  product: string;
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

export default function SalesBillView({
  role,
  bill,
  lines,
}: {
  role: "admin" | "manager";
  bill: Bill;
  lines: Line[];
}) {
  const router = useRouter();
  const totalPieces = lines.reduce((s, l) => s + l.pieces, 0);
  const totalCartons = (() => {
    const seen = new Set<number>();
    let n = 0;
    for (const l of lines) {
      if (!l.cartons) continue;
      if (l.cartonGroup) {
        if (seen.has(l.cartonGroup)) continue;
        seen.add(l.cartonGroup);
      }
      n += l.cartons;
    }
    return n;
  })();

  return (
    <div className="space-y-4">
      {/* ── screen ── */}
      <div className="no-print space-y-4">
        <PageHeader
          title={`Bill ${bill.billNo} · ${bill.customerName}`}
          subtitle={`${bill.billDate}${
            bill.customerPhone ? ` · ${bill.customerPhone}` : ""
          } · stock shown as it stood on ${bill.billDate}`}
        >
          <button
            onClick={() => router.push("/outgoing")}
            className={btnGhostCls}
          >
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft size={14} /> All bills
            </span>
          </button>
          {role === "admin" && (
            <Link
              href={`/outgoing/new?edit=${bill.id}`}
              className={btnGhostCls}
            >
              <span className="inline-flex items-center gap-1.5">
                <Pencil size={14} /> Edit
              </span>
            </Link>
          )}
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Print
            </span>
          </button>
        </PageHeader>

        <div className="grid gap-3 sm:grid-cols-5">
          {[
            { label: "Bill amount", value: formatPaise(bill.gross), tone: "" },
            {
              label: "Returned",
              value: formatPaise(bill.returned),
              tone: "text-ink-muted",
            },
            {
              label: "Received",
              value: formatPaise(bill.paid),
              tone: "text-pos",
            },
            {
              // credit from an unrefunded return, settling this bill without
              // cash ever changing hands — otherwise a cleared bill with no
              // payment against it looks like a mistake
              label: "Settled by credit",
              value: bill.credit > 0 ? formatPaise(bill.credit) : "—",
              tone: bill.credit > 0 ? "text-pos" : "text-ink-subtle",
            },
            {
              label: bill.settledOn ? `Cleared ${bill.settledOn}` : "Still due",
              value: bill.due > 0 ? formatPaise(bill.due) : "—",
              tone: bill.due > 0 ? "text-neg" : "text-pos",
            },
          ].map((c) => (
            <div
              key={c.label}
              className="rounded-lg border border-border bg-surface p-3"
            >
              <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
                {c.label}
              </div>
              <div className={`tabular mt-1 text-lg font-medium ${c.tone}`}>
                {c.value}
              </div>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full min-w-[980px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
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
                  <td className="px-3 py-2">{l.product}</td>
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
                    {l.pieces}
                  </td>
                  <td className="tabular px-3 py-2 text-right">
                    {formatPaise(l.rate)}
                  </td>
                  <td className="tabular px-3 py-2 text-right font-medium">
                    {formatPaise(l.amount)}
                  </td>
                  <td
                    className={`tabular px-3 py-2 text-right ${
                      l.stockAfter < 0 ? "text-neg" : "text-ink-muted"
                    }`}
                  >
                    {l.stockAfter}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-bg font-medium">
                <td className="px-3 py-2 text-[12px] text-ink-muted">
                  {lines.length} line{lines.length === 1 ? "" : "s"}
                </td>
                <td colSpan={2}></td>
                <td className="tabular px-3 py-2 text-right">
                  {totalCartons || "—"}
                </td>
                <td></td>
                <td className="tabular px-3 py-2 text-right">{totalPieces}</td>
                <td></td>
                <td className="tabular px-3 py-2 text-right">
                  {formatPaise(bill.gross)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        {bill.note && (
          <div className="rounded-lg border border-border bg-surface px-3 py-2 text-[12px] text-ink-muted">
            {bill.note}
          </div>
        )}
      </div>

      {/* ── print sheet: Sr | Description | Qty | Rate | Amount only ── */}
      <div className="print-area hidden">
        {bill.showCompany !== false && (
          <div className="mb-4 text-center">
            <div className="text-[17px] font-bold">{bill.companyName}</div>
            {bill.companyAddress && (
              <div className="text-[11px]">{bill.companyAddress}</div>
            )}
            {bill.companyPhone && (
              <div className="text-[11px]">{bill.companyPhone}</div>
            )}
          </div>
        )}

        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>{bill.customerName}</strong>
            {bill.customerPhone ? ` · ${bill.customerPhone}` : ""}
          </div>
          <div>
            Bill No. <strong>{bill.billNo}</strong> &nbsp; Date:{" "}
            <strong>{bill.billDate}</strong>
          </div>
        </div>

        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr>
              <th className="border border-black px-1.5 py-1 text-left font-semibold">
                Sr No.
              </th>
              <th className="border border-black px-1.5 py-1 text-left font-semibold">
                Description
              </th>
              <th className="border border-black px-1.5 py-1 text-right font-semibold">
                Qty
              </th>
              <th className="border border-black px-1.5 py-1 text-right font-semibold">
                Rate
              </th>
              <th className="border border-black px-1.5 py-1 text-right font-semibold">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.id}>
                <td className="border border-black px-1.5 py-1">{l.sr}</td>
                <td className="border border-black px-1.5 py-1">
                  {l.description}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {l.pieces}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(l.rate)}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(l.amount)}
                </td>
              </tr>
            ))}
            <tr>
              <td
                colSpan={4}
                className="border border-black px-1.5 py-1 text-right font-bold"
              >
                Grand Total
              </td>
              <td className="border border-black px-1.5 py-1 text-right font-bold">
                {formatPaise(bill.gross)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
