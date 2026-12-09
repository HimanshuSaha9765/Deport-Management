"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Printer, Save } from "lucide-react";
import {
  Banner,
  Empty,
  Field,
  PageHeader,
  btnCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { formatPaise, toPaise } from "@/lib/money";
import { DateRange, KpiRow, inRange } from "@/components/DateRange";
import { setOpeningCashAction } from "../expenses/actions";
import PrintHeader from "@/components/PrintHeader";

type Row = {
  date: string;
  kind: "opening" | "receipt" | "expense" | "supplier" | "refund";
  mode: string;
  party: string;
  detail: string;
  inPaise: number;
  outPaise: number;
  running: number;
  refId: number;
};

export default function CashClient({
  rows,
  summary,
  openingSetting,
  company,
  isAdmin,
  fyLabel,
}: {
  rows: Row[];
  summary: {
    opening: number;
    cash: number;
    online: number;
    tips: number;
    writeoffs: number;
    expenses: number;
    closing: number;
  };
  openingSetting: number;
  company: { name: string; address: string; phone: string ; show?: boolean };
  isAdmin: boolean;
  fyLabel: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [kind, setKind] = useState<"" | "receipt" | "expense" | "supplier" | "refund">("");
  const [openingEdit, setOpeningEdit] = useState(false);
  const [openingValue, setOpeningValue] = useState((openingSetting / 100).toString());

  /**
   * When a date range is chosen the opening line must move with it. The
   * balance brought forward is the year's opening plus everything that
   * happened before the range started — otherwise the first balance in the
   * list would be wrong by exactly that amount.
   *
   * The running balance is then rebuilt over the visible rows, so the last
   * row always reads as the closing balance for the range shown.
   */
  const shown = useMemo(() => {
    const movements = rows.filter((r) => r.kind !== "opening");
    const fyOpening = rows.find((r) => r.kind === "opening")?.inPaise ?? 0;

    const broughtForward =
      fyOpening +
      movements
        .filter((r) => from && r.date < from)
        .reduce((s2, r) => s2 + r.inPaise - r.outPaise, 0);

    const visible = movements.filter((r) => {
      if (kind && r.kind !== kind) return false;
      return inRange(r.date, from, to);
    });

    const openingRow: Row = {
      refId: 0,
      date: from || visible[0]?.date || "",
      kind: "opening",
      party: "",
      detail: from ? "Balance brought forward" : "Opening balance",
      mode: "",
      inPaise: broughtForward,
      outPaise: 0,
      running: broughtForward,
    };

    let bal = broughtForward;
    return [
      openingRow,
      ...visible.map((r) => {
        bal += r.inPaise - r.outPaise;
        return { ...r, running: bal };
      }),
    ];
  }, [rows, from, to, kind]);

  const periodIn = shown
    .filter((r) => r.kind === "receipt")
    .reduce((s, r) => s + r.inPaise, 0);
  const periodOut = shown.reduce((s, r) => s + r.outPaise, 0);

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <PageHeader
          title="Cash book"
          subtitle={`Every rupee in and out · ${fyLabel}`}
        >
          {isAdmin && (
            <button onClick={() => setOpeningEdit((v) => !v)} className={btnGhostCls}>
              Opening balance
            </button>
          )}
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Save as PDF
            </span>
          </button>
        </PageHeader>

        {result && <Banner result={result} onClose={() => setResult(null)} />}

        <KpiRow
          items={[
            { label: "Opening", value: formatPaise(summary.opening) },
            { label: "Cash received", value: formatPaise(summary.cash), tone: "text-pos" },
            { label: "Online / bank", value: formatPaise(summary.online), tone: "text-pos" },
            { label: "Spent", value: formatPaise(summary.expenses), tone: "text-neg" },
            {
              label: "Money in hand",
              value: formatPaise(summary.closing),
              tone: summary.closing < 0 ? "text-neg" : "text-pos",
            },
          ]}
        />

        {/* Round-off gets its own line, never folded into the expense pie */}
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-surface px-3 py-2 text-[12px]">
          <span className="font-medium uppercase tracking-wide text-ink-subtle">Round-off</span>
          <span>
            Tips kept in hand{" "}
            <strong className="tabular text-pos">{formatPaise(summary.tips)}</strong>
          </span>
          <span>
            Written off{" "}
            <strong className="tabular text-neg">{formatPaise(summary.writeoffs)}</strong>
          </span>
          <span className="text-ink-subtle">
            Tips are inside the receipts above. Write-offs never were cash, so they do not
            reduce this balance.
          </span>
        </div>

        {openingEdit && isAdmin && (
          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface p-3">
            <Field
              label="Opening balance ₹"
              hint="the cash already in the drawer before this system started"
            >
              <input
                value={openingValue}
                onChange={(e) => setOpeningValue(e.target.value)}
                className={`${inputCls} text-right`}
              />
            </Field>
            <button
              onClick={() =>
                start(async () => {
                  const res = await setOpeningCashAction(toPaise(openingValue || "0"));
                  setResult(res);
                  if (res.ok) {
                    setOpeningEdit(false);
                    router.refresh();
                  }
                })
              }
              disabled={pending}
              className={btnCls}
            >
              <span className="inline-flex items-center gap-1.5">
                <Save size={14} /> Save
              </span>
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
            className={inputCls}
          >
            <option value="">Everything</option>
            <option value="receipt">Money in only</option>
            <option value="expense">Money out only</option>
          </select>
          <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />
          <span className="pb-2 text-[12px] text-ink-muted">
            In {formatPaise(periodIn)} · Out {formatPaise(periodOut)}
          </span>
        </div>

        {shown.length === 0 ? (
          <Empty title="Nothing yet" hint="Receipts and expenses will appear here." />
        ) : (
          <>
          <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Party</th>
                  <th className="px-3 py-2 font-medium">Detail</th>
                  <th className="px-3 py-2 font-medium">Mode</th>
                  <th className="px-3 py-2 text-right font-medium">In</th>
                  <th className="px-3 py-2 text-right font-medium">Out</th>
                  <th className="px-3 py-2 text-right font-medium">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((r, i) => (
                  <tr
                    key={`${r.kind}-${r.refId}-${i}`}
                    className={r.kind === "opening" ? "bg-bg/60 text-ink-muted" : "hover:bg-surface-2"}
                  >
                    <td className="tabular whitespace-nowrap px-3 py-2">{r.date}</td>
                    <td className="px-3 py-2">{r.party || "—"}</td>
                    <td className="max-w-[260px] truncate px-3 py-2 text-ink-muted">
                      {r.detail}
                    </td>
                    <td className="px-3 py-2 capitalize">{r.mode || "—"}</td>
                    <td className="tabular px-3 py-2 text-right text-pos">
                      {r.inPaise ? formatPaise(r.inPaise) : ""}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-neg">
                      {r.outPaise ? formatPaise(r.outPaise) : ""}
                    </td>
                    <td
                      className={`tabular px-3 py-2 text-right font-medium ${
                        r.running < 0 ? "text-neg" : ""
                      }`}
                    >
                      {formatPaise(r.running)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <CardList>

            {shown.map((r, i) =>
              r.kind === "opening" ? (
                <div key="opening" className="rounded-lg border border-border bg-bg/60 p-3 text-[12px] text-ink-muted">
                  Balance brought forward ·{" "}
                  <span className="tabular font-medium">{formatPaise(r.running)}</span>
                </div>
              ) : (
                <Card
                  key={`${r.kind}-${r.refId}-${i}`}
                  title={r.party || "—"}
                  subtitle={r.detail}
                  right={
                    r.inPaise
                      ? `+ ${formatPaise(r.inPaise)}`
                      : r.outPaise
                        ? `− ${formatPaise(r.outPaise)}`
                        : ""
                  }
                  rightTone={r.inPaise ? "text-pos" : r.outPaise ? "text-neg" : ""}
                  rightSub={`bal ${formatPaise(r.running)}`}
                  lines={
                    <>
                      {r.mode ? <span className="capitalize">{r.mode}</span> : null}
                      <span className="capitalize">{r.kind}</span>
                    </>
                  }
                />
              ),
            )}
          </CardList>
          </>
        )}
      </div>

      {/* ── PDF ──────────────────────────────────────────────────────── */}
      <div className="print-area hidden">
        <PrintHeader company={{ ...company, show: company.show !== false }} />
        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>Cash book</strong> · {from || fyLabel} {to ? `to ${to}` : ""}
          </div>
          <div>
            Closing: <strong>{formatPaise(summary.closing)}</strong>
          </div>
        </div>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {["Date", "Party", "Detail", "Mode", "In", "Out", "Balance"].map((h) => (
                <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={`p-${r.kind}-${r.refId}-${i}`}>
                <td className="border border-black px-1.5 py-1">{r.date}</td>
                <td className="border border-black px-1.5 py-1">{r.party}</td>
                <td className="border border-black px-1.5 py-1">{r.detail}</td>
                <td className="border border-black px-1.5 py-1">{r.mode}</td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {r.inPaise ? formatPaise(r.inPaise) : ""}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {r.outPaise ? formatPaise(r.outPaise) : ""}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(r.running)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
