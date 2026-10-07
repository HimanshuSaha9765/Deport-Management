"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Printer } from "lucide-react";
import { Empty, PageHeader, btnGhostCls, inputCls } from "@/components/ui";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";
import { Bars } from "@/components/Pie";

type Rows = Record<string, unknown>[];

const n = (v: unknown) => Number(v ?? 0);
const s = (v: unknown) => String(v ?? "");

const TABS = [
  { id: "receivables", label: "Receivables" },
  { id: "customers", label: "Customers" },
  { id: "products", label: "Products" },
  { id: "suppliers", label: "Suppliers" },
  { id: "growth", label: "Growth" },
] as const;

type Tab = (typeof TABS)[number]["id"];

/** One table, one place to style them all. */
/**
 * `numFrom` is the index of the first numeric column. Headers from there on
 * are right-aligned so they sit over their figures. It used to be hardcoded
 * to 2, which quietly left the heading adrift from its column on every table
 * whose numbers start sooner — Suppliers, Product margin and Growth.
 */
function Table({
  head,
  children,
  min = 720,
  numFrom = 2,
}: {
  head: string[];
  children: React.ReactNode;
  min?: number;
  numFrom?: number;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full text-[13px]" style={{ minWidth: min }}>
        <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
          <tr>
            {head.map((h, i) => (
              <th
                key={h}
                className={`whitespace-nowrap px-3 py-2 font-medium ${
                  i >= numFrom ? "text-right" : ""
                }`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-[13px] font-semibold">
        {title}
        {hint && (
          <span className="ml-2 font-normal text-[11px] text-ink-subtle">
            {hint}
          </span>
        )}
      </h2>
      {children}
    </section>
  );
}

export default function AnalyticsClient({
  fyLabel,
  dormantDays,
  deadDays,
  dormant,
  highestDue,
  topPurchase,
  topPayment,
  lowStock,
  topProducts,
  score,
  margin,
  lead,
  mom,
  dead,
}: {
  fyLabel: string;
  dormantDays: number;
  deadDays: number;
  dormant: Rows;
  highestDue: Rows;
  topPurchase: Rows;
  topPayment: Rows;
  lowStock: Rows;
  topProducts: Rows;
  score: Rows;
  margin: Rows;
  lead: Rows;
  mom: Rows;
  dead: Rows;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("receivables");

  const GRADE: Record<string, string> = {
    excellent: "bg-pos-soft text-pos",
    good: "bg-brand-soft text-brand",
    watch: "bg-warn-soft text-warn",
    risk: "bg-neg-soft text-neg",
  };

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <PageHeader
          title="Analytics"
          subtitle={`Everything worth watching · ${fyLabel}`}
        >
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Save as PDF
            </span>
          </button>
        </PageHeader>

        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={
                tab === t.id
                  ? "rounded-md border border-brand bg-brand px-3 py-1.5 text-[12px] font-medium text-white"
                  : "rounded-md border border-border bg-surface px-3 py-1.5 text-[12px] text-ink-muted hover:border-brand"
              }
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ═══ RECEIVABLES ═══ */}
        {tab === "receivables" && (
          <div className="space-y-5">
            <Section
              title="Highest dues"
              hint="all years — a debt does not expire at year end"
            >
              {highestDue.length === 0 ? (
                <Empty text="Nobody owes anything. Enjoy it." />
              ) : (
                <Table
                  head={[
                    "Customer",
                    "Phone",
                    "Outstanding",
                    "Overdue",
                    "Advance",
                    "Oldest due",
                    "Last bill",
                    "Last payment",
                  ]}
                  min={900}
                >
                  {highestDue.map((r) => (
                    <tr key={n(r.customer_id)} className="hover:bg-surface-2">
                      <td className="px-3 py-2">
                        <Link
                          href={`/customers/${recordSlug(
                            n(r.customer_id),
                            s(r.customer_name),
                            "",
                          )}`}
                          className="font-medium text-brand hover:underline"
                        >
                          {s(r.customer_name)}
                        </Link>
                      </td>
                      <td className="px-3 py-2 text-ink-muted">
                        {s(r.phone) || "—"}
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium text-neg">
                        {formatPaise(n(r.outstanding_paise))}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-neg">
                        {n(r.overdue_paise)
                          ? formatPaise(n(r.overdue_paise))
                          : "—"}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-pos">
                        {n(r.advance_paise)
                          ? formatPaise(n(r.advance_paise))
                          : "—"}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {s(r.oldest_due_date) || "—"}
                      </td>
                      <td className="px-3 py-2 text-right text-[12px]">
                        {r.last_bill_date ? (
                          <>
                            {s(r.last_bill_no)} · {s(r.last_bill_date)}
                            <div className="text-ink-subtle">
                              {formatPaise(n(r.last_bill_paise))}
                            </div>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2 text-right text-[12px]">
                        {r.last_pay_date ? (
                          <>
                            {s(r.last_pay_date)} · {s(r.last_pay_mode)}
                            <div className="text-pos">
                              {formatPaise(n(r.last_pay_paise))}
                            </div>
                          </>
                        ) : (
                          <span className="text-neg">never paid</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>

            <Section
              title="Payment behaviour score"
              hint="0–100, from speed and overdue share"
            >
              {score.length === 0 ? (
                <Empty text="No customers yet." />
              ) : (
                <Table
                  head={[
                    "Customer",
                    "Grade",
                    "Score",
                    "Bills cleared",
                    "Avg days",
                    "Worst",
                    "Credit days",
                    "Outstanding",
                    "Advance",
                  ]}
                  min={880}
                >
                  {score.map((r) => (
                    <tr key={n(r.customer_id)} className="hover:bg-surface-2">
                      <td className="px-3 py-2">{s(r.customer_name)}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium capitalize ${
                            GRADE[s(r.grade)] ?? ""
                          }`}
                        >
                          {s(r.grade)}
                        </span>
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium">
                        {n(r.score)}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {n(r.bills_cleared)}
                        <span className="text-ink-subtle">
                          {" "}
                          / {n(r.bills_total)}
                        </span>
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {r.avg_days_to_pay === null
                          ? "—"
                          : n(r.avg_days_to_pay)}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {r.worst_days_to_pay === null
                          ? "—"
                          : n(r.worst_days_to_pay)}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-ink-muted">
                        {n(r.credit_days)}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {formatPaise(n(r.outstanding_paise))}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-pos">
                        {n(r.advance_paise)
                          ? formatPaise(n(r.advance_paise))
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>
          </div>
        )}

        {/* ═══ CUSTOMERS ═══ */}
        {tab === "customers" && (
          <div className="space-y-5">
            <Section
              title="Quiet customers"
              hint="no order in the chosen window"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {[30, 60, 90].map((d) => (
                  <button
                    key={d}
                    onClick={() =>
                      router.push(`/analytics?dormant=${d}&dead=${deadDays}`)
                    }
                    className={
                      dormantDays === d
                        ? "rounded-md border border-brand bg-brand px-2.5 py-1 text-[12px] font-medium text-white"
                        : "rounded-md border border-border bg-surface px-2.5 py-1 text-[12px] text-ink-muted hover:border-brand"
                    }
                  >
                    {d}+ days
                  </button>
                ))}
                <input
                  type="number"
                  defaultValue={dormantDays}
                  onKeyDown={(e) => {
                    if (e.key === "Enter")
                      router.push(
                        `/analytics?dormant=${(e.target as HTMLInputElement).value}&dead=${deadDays}`,
                      );
                  }}
                  className={`${inputCls} w-24`}
                  title="Type a number and press Enter"
                />
              </div>

              {dormant.length === 0 ? (
                <Empty
                  text={`Everyone has ordered within ${dormantDays} days.`}
                />
              ) : (
                <Table
                  head={[
                    "Customer",
                    "Phone",
                    "Last order",
                    "Days quiet",
                    "Outstanding",
                    "Lifetime",
                  ]}
                >
                  {dormant.map((r) => (
                    <tr key={n(r.customer_id)} className="hover:bg-surface-2">
                      <td className="px-3 py-2">{s(r.customer_name)}</td>
                      <td className="px-3 py-2 text-ink-muted">
                        {s(r.phone) || "—"}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {s(r.last_bill_date) || "never ordered"}
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium text-warn">
                        {r.days_since === null ? "—" : n(r.days_since)}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-neg">
                        {n(r.outstanding_paise)
                          ? formatPaise(n(r.outstanding_paise))
                          : "—"}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {formatPaise(n(r.lifetime_paise))}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>

            <div className="grid gap-5 lg:grid-cols-2">
              <Section title="Top 10 by purchase" hint={fyLabel}>
                {topPurchase.length === 0 ? (
                  <Empty text="No sales this year yet." />
                ) : (
                  <Table
                    head={[
                      "#",
                      "Customer",
                      "Bills",
                      "Pieces",
                      "Billed",
                      "Returned",
                      "Net",
                    ]}
                    min={620}
                  >
                    {topPurchase.map((r, i) => (
                      <tr key={n(r.customer_id)} className="hover:bg-surface-2">
                        <td className="px-3 py-2 text-ink-subtle">{i + 1}</td>
                        <td className="px-3 py-2">{s(r.customer_name)}</td>
                        <td className="tabular px-3 py-2 text-right">
                          {n(r.bills)}
                        </td>
                        <td className="tabular px-3 py-2 text-right">
                          {n(r.pieces)}
                        </td>
                        <td className="tabular px-3 py-2 text-right font-medium">
                          {formatPaise(n(r.gross_paise))}
                        </td>
                        <td className="tabular px-3 py-2 text-right text-warn">
                          {n(r.return_paise)
                            ? formatPaise(n(r.return_paise))
                            : "—"}
                        </td>
                        <td className="tabular px-3 py-2 text-right font-medium">
                          {formatPaise(n(r.total_paise))}
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Section>

              <Section title="Top 10 by payment" hint={fyLabel}>
                {topPayment.length === 0 ? (
                  <Empty text="No payments this year yet." />
                ) : (
                  <Table
                    head={["#", "Customer", "Payments", "Received"]}
                    min={380}
                  >
                    {topPayment.map((r, i) => (
                      <tr key={n(r.customer_id)} className="hover:bg-surface-2">
                        <td className="px-3 py-2 text-ink-subtle">{i + 1}</td>
                        <td className="px-3 py-2">{s(r.customer_name)}</td>
                        <td className="tabular px-3 py-2 text-right">
                          {n(r.payments)}
                        </td>
                        <td className="tabular px-3 py-2 text-right font-medium text-pos">
                          {formatPaise(n(r.total_paise))}
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Section>
            </div>
          </div>
        )}

        {/* ═══ PRODUCTS ═══ */}
        {tab === "products" && (
          <div className="space-y-5">
            <Section
              title="Low stock"
              hint="against each product's own reorder band"
            >
              {lowStock.length === 0 ? (
                <Empty text="Nothing is below its low mark." />
              ) : (
                <Table
                  head={[
                    "Product",
                    "Category",
                    "Pieces",
                    "Low at",
                    "Enough at",
                    "Value at cost",
                  ]}
                >
                  {lowStock.map((r) => (
                    <tr key={n(r.product_id)} className="bg-neg-soft/30">
                      <td className="px-3 py-2">{s(r.product_name)}</td>
                      <td className="px-3 py-2 text-ink-muted">
                        {s(r.category_name)}
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium text-neg">
                        {n(r.pieces)}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-ink-muted">
                        {n(r.reorder_low)}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-ink-muted">
                        {n(r.reorder_enough)}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {formatPaise(n(r.value_paise))}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>

            <Section
              title="Top sellers"
              hint={`${fyLabel} · with the margin actually achieved`}
            >
              {topProducts.length === 0 ? (
                <Empty text="Nothing sold this year yet." />
              ) : (
                <Table
                  head={[
                    "Product",
                    "Category",
                    "Pieces",
                    "Sales",
                    "Avg sell",
                    "Avg buy",
                    "Margin",
                    "Margin %",
                  ]}
                  min={900}
                >
                  {topProducts.map((r) => (
                    <tr key={n(r.product_id)} className="hover:bg-surface-2">
                      <td className="px-3 py-2">{s(r.product_name)}</td>
                      <td className="px-3 py-2 text-ink-muted">
                        {s(r.category_name)}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {n(r.pieces)}
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium">
                        {formatPaise(n(r.total_paise))}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {formatPaise(n(r.avg_sell_paise))}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-ink-muted">
                        {formatPaise(n(r.avg_buy_paise))}
                      </td>
                      <td
                        className={`tabular px-3 py-2 text-right ${
                          n(r.margin_paise) < 0 ? "text-neg" : "text-pos"
                        }`}
                      >
                        {formatPaise(n(r.margin_paise))}
                      </td>
                      <td
                        className={`tabular px-3 py-2 text-right ${
                          n(r.margin_pct) < 0 ? "text-neg" : ""
                        }`}
                      >
                        {r.margin_pct === null ? "—" : `${n(r.margin_pct)}%`}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>

            <Section
              title="Most profitable"
              hint="margin per piece × pieces sold"
            >
              {margin.length === 0 ? (
                <Empty text="No sales to measure yet." />
              ) : (
                <Table
                  head={[
                    "Product",
                    "Pieces sold",
                    "Avg sell",
                    "Avg buy",
                    "Margin",
                    "%",
                    "Profit",
                  ]}
                  numFrom={1}
                  min={820}
                >
                  {margin.slice(0, 20).map((r) => (
                    <tr key={n(r.product_id)} className="hover:bg-surface-2">
                      <td className="px-3 py-2">{s(r.product_name)}</td>
                      <td className="tabular px-3 py-2 text-right">
                        {n(r.pieces_sold)}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {formatPaise(n(r.avg_sell_paise))}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-ink-muted">
                        {formatPaise(n(r.avg_buy_paise))}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {formatPaise(n(r.margin_paise))}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {r.margin_pct === null ? "—" : `${n(r.margin_pct)}%`}
                      </td>
                      <td
                        className={`tabular px-3 py-2 text-right font-medium ${
                          n(r.profit_paise) < 0 ? "text-neg" : "text-pos"
                        }`}
                      >
                        {formatPaise(n(r.profit_paise))}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>

            <Section
              title="Dead stock"
              hint={`holding pieces, nothing sold in ${deadDays} days`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {[60, 90, 180, 365].map((d) => (
                  <button
                    key={d}
                    onClick={() =>
                      router.push(`/analytics?dormant=${dormantDays}&dead=${d}`)
                    }
                    className={
                      deadDays === d
                        ? "rounded-md border border-brand bg-brand px-2.5 py-1 text-[12px] font-medium text-white"
                        : "rounded-md border border-border bg-surface px-2.5 py-1 text-[12px] text-ink-muted hover:border-brand"
                    }
                  >
                    {d}+ days
                  </button>
                ))}
              </div>

              {dead.length === 0 ? (
                <Empty text={`Everything has sold within ${deadDays} days.`} />
              ) : (
                <Table
                  head={[
                    "Product",
                    "Category",
                    "Pieces",
                    "Last sold",
                    "Days idle",
                    "Money locked",
                  ]}
                >
                  {dead.map((r) => (
                    <tr key={n(r.product_id)} className="hover:bg-surface-2">
                      <td className="px-3 py-2">{s(r.product_name)}</td>
                      <td className="px-3 py-2 text-ink-muted">
                        {s(r.category_name)}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {n(r.pieces)}
                      </td>
                      <td className="tabular px-3 py-2 text-right">
                        {s(r.last_sold) || "never sold"}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-warn">
                        {n(r.days_idle) >= 9999 ? "—" : n(r.days_idle)}
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium text-neg">
                        {formatPaise(n(r.locked_paise))}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Section>
          </div>
        )}

        {/* ═══ SUPPLIERS ═══ */}
        {tab === "suppliers" && (
          <Section
            title="Lead-time ranking"
            hint="dispatch to arrival, fastest first"
          >
            {lead.length === 0 ? (
              <Empty text="No purchase bills with a dispatch date yet." />
            ) : (
              <Table
                head={[
                  "Supplier",
                  "Bills",
                  "Avg lead days",
                  "Best",
                  "Worst",
                  "Value",
                ]}
                numFrom={1}
              >
                {lead.map((r) => (
                  <tr key={n(r.supplier_id)} className="hover:bg-surface-2">
                    <td className="px-3 py-2">{s(r.supplier_name)}</td>
                    <td className="tabular px-3 py-2 text-right">
                      {n(r.bills)}
                    </td>
                    <td className="tabular px-3 py-2 text-right font-medium">
                      {n(r.avg_lead_days)}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-pos">
                      {n(r.best_lead_days)}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-neg">
                      {n(r.worst_lead_days)}
                    </td>
                    <td className="tabular px-3 py-2 text-right">
                      {formatPaise(n(r.total_paise))}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Section>
        )}

        {/* ═══ GROWTH ═══ */}
        {tab === "growth" && (
          <div className="space-y-5">
            <Section title="Month on month" hint={fyLabel}>
              {mom.length === 0 ? (
                <Empty text="Nothing to chart yet." />
              ) : (
                <>
                  <div className="rounded-lg border border-border bg-surface p-3">
                    <Bars
                      rows={mom.map((r) => ({
                        label: s(r.ym).slice(5) + "/" + s(r.ym).slice(2, 4),
                        value: n(r.sales_paise),
                      }))}
                      format={formatPaise}
                    />
                  </div>

                  <Table
                    head={[
                      "Month",
                      "Bills",
                      "Net sales",
                      "Returns",
                      "Receipts",
                      "Expenses",
                      "Growth",
                    ]}
                    numFrom={1}
                  >
                    {mom.map((r) => (
                      <tr key={s(r.ym)} className="hover:bg-surface-2">
                        <td className="tabular px-3 py-2">{s(r.ym)}</td>
                        <td className="tabular px-3 py-2 text-right">
                          {n(r.bills)}
                        </td>
                        <td className="tabular px-3 py-2 text-right font-medium">
                          {formatPaise(n(r.sales_paise))}
                        </td>
                        <td className="tabular px-3 py-2 text-right text-warn">
                          {n(r.return_paise)
                            ? formatPaise(n(r.return_paise))
                            : "—"}
                        </td>
                        <td className="tabular px-3 py-2 text-right text-pos">
                          {formatPaise(n(r.receipts_paise))}
                        </td>
                        <td className="tabular px-3 py-2 text-right text-neg">
                          {formatPaise(n(r.expense_paise))}
                        </td>
                        <td
                          className={`tabular px-3 py-2 text-right font-medium ${
                            r.growth_pct === null
                              ? "text-ink-subtle"
                              : n(r.growth_pct) < 0
                                ? "text-neg"
                                : "text-pos"
                          }`}
                        >
                          {r.growth_pct === null
                            ? "—"
                            : `${n(r.growth_pct) > 0 ? "+" : ""}${n(r.growth_pct)}%`}
                        </td>
                      </tr>
                    ))}
                  </Table>
                </>
              )}
            </Section>
          </div>
        )}
      </div>

      {/* print: whatever tab is open prints as shown */}
      <div className="print-area hidden">
        <div className="mb-3 text-center text-[15px] font-bold">
          Analytics · {TABS.find((t) => t.id === tab)?.label} · {fyLabel}
        </div>
        <p className="text-[11px]">
          Use the on-screen tables; this sheet carries the same figures in the
          browser&rsquo;s print preview.
        </p>
      </div>
    </div>
  );
}
