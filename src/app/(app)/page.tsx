import Link from "next/link";
import { db } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { makeFY } from "@/lib/fy";
import { formatPaise } from "@/lib/money";
import { recordSlug } from "@/lib/slug";
import DashboardCharts from "./DashboardCharts";

export const dynamic = "force-dynamic";

const n = (v: unknown) => Number(v ?? 0);
const s = (v: unknown) => String(v ?? "");

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const user = await requireUser();
  // requireAdmin() sends managers here when they reach for an admin-only
  // screen. Saying so beats a silent bounce that looks like a broken link.
  const denied = (await searchParams).denied === "1";
  const scope = await getScope(user);
  // scope.fy is just the start YEAR; makeFY turns it into start/end/label
  const fy = makeFY(scope.fy);

  const d = { p_depot: scope.depotId };
  const w = { ...d, p_from: fy.start, p_to: fy.end };

  const [head, mom, topDue, lowStock, byCat] = await Promise.all([
    db.rpc("fn_dashboard", w),
    db.rpc("fn_month_on_month", w),
    db.rpc("fn_highest_due", { ...d, p_limit: 6 }),
    db.rpc("fn_low_stock", d),
    db.rpc("fn_expense_by_category", w),
  ]);

  if (head.error) {
    return (
      <div className="space-y-3">
        <h1 className="text-lg font-semibold">{scope.depotName}</h1>
        <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
          <strong>The dashboard could not load.</strong>
          <div className="mt-1 font-mono text-[11px]">{head.error.message}</div>
          <div className="mt-1 text-ink-muted">
            If this mentions a missing function, run migrations 19 and 20 in Supabase.
          </div>
        </div>
      </div>
    );
  }

  const k = ((head.data as Record<string, unknown>[] | null) ?? [])[0] ?? {};
  const momRows = ((mom.data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    ym: s(r.ym),
    sales: n(r.sales_paise),
    receipts: n(r.receipts_paise),
    expenses: n(r.expense_paise),
    returned: n(r.return_paise),
    growth: r.growth_pct === null ? null : n(r.growth_pct),
  }));
  const expenseSlices = ((byCat.data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    label: s(r.category_name),
    value: n(r.total_paise),
  }));

  /**
   * A dashboard earns its place by answering, in order: how much am I owed,
   * what have I got, and is anything about to bite me. So the figures are
   * grouped by that question rather than laid out as eight identical tiles.
   */
  const receivable = [
    {
      label: "Outstanding",
      value: formatPaise(n(k.outstanding_paise)),
      href: "/bills",
      tone: "text-neg",
      hint: "every year, not just this one",
    },
    {
      label: "Overdue",
      value: formatPaise(n(k.overdue_paise)),
      href: "/bills?years=all",
      tone: n(k.overdue_bills) ? "text-neg" : "text-ink",
      hint: `${n(k.overdue_bills)} bill${n(k.overdue_bills) === 1 ? "" : "s"} past the credit limit`,
    },
    {
      label: "Money in hand",
      value: formatPaise(n(k.money_in_hand_paise)),
      href: "/cash",
      tone: n(k.money_in_hand_paise) < 0 ? "text-neg" : "text-pos",
      hint: "cash box after every receipt and expense",
    },
    {
      label: "Stock value",
      value: formatPaise(n(k.stock_value_paise)),
      href: "/product-record",
      tone: "text-ink",
      hint: `${n(k.stock_pieces).toLocaleString("en-IN")} pieces, at purchase cost`,
    },
  ];

  // advances are money you already hold against future bills, so they belong
  // beside the activity figures rather than among what you are owed
  const advance = n(k.advance_paise);

  const activity = [
    { label: "Sales", value: formatPaise(n(k.sales_paise)), href: "/outgoing", tone: "" },
    { label: "Bills raised", value: String(n(k.bills)), href: "/bills", tone: "" },
    {
      label: "Received",
      value: formatPaise(n(k.receipts_paise)),
      href: "/payments",
      tone: "text-pos",
    },
    {
      label: "Spent",
      value: formatPaise(n(k.expense_paise)),
      href: "/expenses",
      tone: "text-neg",
    },
    {
      label: "Returned",
      value: formatPaise(n(k.return_paise)),
      href: "/returns",
      tone: "text-warn",
    },
    {
      label: "Advance held",
      value: formatPaise(advance),
      href: "/payments",
      tone: advance > 0 ? "text-pos" : "",
    },
  ];

  const debtors = (topDue.data as Record<string, unknown>[] | null) ?? [];
  const low = (lowStock.data as Record<string, unknown>[] | null) ?? [];

  const today = new Date().toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="space-y-6">
      {denied && (
        <div className="rounded-lg border border-warn bg-warn-soft px-3 py-2 text-[13px] text-warn">
          That screen is for the admin only. Ask the admin if you need what is on it.
        </div>
      )}

      {/* ── who and when ─────────────────────────────────────────────── */}
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <div>
          <h1 className="text-[19px] font-semibold tracking-tight">{scope.depotName}</h1>
          <p className="text-[12px] text-ink-muted">{today}</p>
        </div>
        <div className="text-right text-[12px] text-ink-muted">
          <div>
            Financial year <span className="font-medium text-ink">{fy.label}</span>
          </div>
          <div>
            {n(k.customers_active).toLocaleString("en-IN")} customers bought this year
          </div>
        </div>
      </header>

      {/* ── the position ─────────────────────────────────────────────── */}
      <section>
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
          Where the business stands
        </h2>
        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {receivable.map((c) => (
            <Link
              key={c.label}
              href={c.href}
              className="group bg-surface p-4 transition-colors hover:bg-surface-2"
            >
              <div className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                {c.label}
              </div>
              <div className={`tabular mt-1.5 text-[22px] font-semibold leading-none ${c.tone}`}>
                {c.value}
              </div>
              <div className="mt-1.5 text-[11px] leading-snug text-ink-subtle">{c.hint}</div>
            </Link>
          ))}
        </div>
      </section>

      {/* ── the year so far ──────────────────────────────────────────── */}
      <section>
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
          {fy.label} so far
        </h2>
        <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3 lg:grid-cols-6">
          {activity.map((c) => (
            <Link
              key={c.label}
              href={c.href}
              className="bg-surface px-4 py-3 transition-colors hover:bg-surface-2"
            >
              <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
                {c.label}
              </div>
              <div className={`tabular mt-1 text-[16px] font-medium ${c.tone}`}>{c.value}</div>
            </Link>
          ))}
        </div>
      </section>

      {n(k.low_stock_items) > 0 && (
        <Link
          href="/analytics"
          className="flex items-center justify-between rounded-lg border border-warn bg-warn-soft px-3.5 py-2.5 text-[12.5px] text-warn transition-colors hover:brightness-95"
        >
          <span>
            <strong>{n(k.low_stock_items)}</strong> product
            {n(k.low_stock_items) === 1 ? " you stock is" : "s you stock are"} at or below the
            low mark.
          </span>
          <span className="shrink-0 underline underline-offset-2">Review</span>
        </Link>
      )}

      <DashboardCharts mom={momRows} expenses={expenseSlices} fyLabel={fy.label} />

      {/* ── the two lists worth seeing every morning ─────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <h2 className="text-[12px] font-semibold uppercase tracking-wider text-ink-muted">
              Who owes the most
            </h2>
            <Link href="/analytics" className="text-[11px] text-brand hover:underline">
              See all
            </Link>
          </div>
          {debtors.length === 0 ? (
            <p className="px-4 py-8 text-center text-[12px] text-ink-subtle">
              Nobody owes anything. Enjoy it.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {debtors.map((r) => (
                <li
                  key={n(r.customer_id)}
                  className="flex items-center gap-3 px-4 py-2.5 text-[13px]"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/customers/${recordSlug(n(r.customer_id), s(r.customer_name), "")}`}
                      className="block truncate font-medium text-ink hover:text-brand hover:underline"
                    >
                      {s(r.customer_name)}
                    </Link>
                    <div className="text-[11px] text-ink-subtle">
                      {r.last_pay_date ? `last paid ${s(r.last_pay_date)}` : "has never paid"}
                    </div>
                  </div>
                  <span className="tabular shrink-0 font-semibold text-neg">
                    {formatPaise(n(r.outstanding_paise))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <h2 className="text-[12px] font-semibold uppercase tracking-wider text-ink-muted">
              Running low
            </h2>
            <Link href="/product-record" className="text-[11px] text-brand hover:underline">
              All stock
            </Link>
          </div>
          {low.length === 0 ? (
            <p className="px-4 py-8 text-center text-[12px] text-ink-subtle">
              Nothing you carry is below its low mark.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {low.slice(0, 6).map((r) => (
                <li
                  key={n(r.product_id)}
                  className="flex items-center gap-3 px-4 py-2.5 text-[13px]"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/products/${recordSlug(n(r.product_id), s(r.product_name), "")}`}
                      className="block truncate font-medium text-ink hover:text-brand hover:underline"
                    >
                      {s(r.product_name)}
                    </Link>
                    <div className="text-[11px] text-ink-subtle">
                      low mark is {n(r.reorder_low)} pieces
                    </div>
                  </div>
                  <span className="tabular shrink-0 font-semibold text-neg">
                    {n(r.pieces).toLocaleString("en-IN")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
