import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import { fyFromDate } from "@/lib/fy";
import ProfitClient, { type MonthPoint } from "./ProfitClient";

export const dynamic = "force-dynamic";

/**
 * TRUE PROFIT — one page: sales, the cost of what actually sold, damage,
 * and EVERY expense (rent, transport, owner-paid…) subtracted. Additive
 * only: reads the new migration-38 functions, touches nothing existing.
 */
export default async function ProfitPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  const scope = await getScope(user);
  const sp = await searchParams;
  const all = sp.all === "1";
  const startYear = fyFromDate();
  const pFrom = all ? "2000-01-01" : `${scope.fy}-04-01`;
  const pTo = all ? `${startYear + 1}-03-31` : `${scope.fy + 1}-03-31`;

  const [summary, breakdown, months, custPage, prodPage] = await Promise.all([
    db.rpc("fn_profit_summary", {
      p_depot: scope.depotId,
      p_from: pFrom,
      p_to: pTo,
    }),
    db.rpc("fn_profit_expense_breakdown", {
      p_depot: scope.depotId,
      p_from: pFrom,
      p_to: pTo,
    }),
    db.rpc("fn_profit_months", {
      p_depot: scope.depotId,
      p_from: pFrom,
      p_to: pTo,
    }),
    db.rpc("fn_profit_customers", {
      p_depot: scope.depotId,
      p_from: pFrom,
      p_to: pTo,
      p_q: "",
      p_sort: "margin",
      p_limit: 26,
      p_offset: 0,
    }),
    db.rpc("fn_profit_products", {
      p_depot: scope.depotId,
      p_from: pFrom,
      p_to: pTo,
      p_q: "",
      p_sort: "margin",
      p_limit: 26,
      p_offset: 0,
    }),
  ]);

  if (summary.error) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load profit.</strong>
        <div className="mt-1 font-mono text-[11px]">
          {summary.error.message}
        </div>
        <div className="mt-1 text-ink-muted">
          Run the latest SQL migration in Supabase (38_profit_analytics.sql).
        </div>
      </div>
    );
  }

  const s = ((summary.data ?? []) as Record<string, number>[])[0] ?? {};
  const br = (breakdown.data ?? []) as Record<string, unknown>[];
  const monthRows = (months.data ?? []) as Record<string, unknown>[];
  const toRow = (r: Record<string, unknown>) => ({
    id: Number(r.customer_id ?? r.product_id ?? 0),
    name: String(r.customer ?? r.product ?? "—"),
    extra: String(r.category ?? ""),
    gross: Number(r.gross_paise ?? 0),
    returns: Number(r.returns_paise ?? 0),
    net: Number(r.net_paise ?? 0),
    cogs: Number(r.cogs_paise ?? 0),
    margin: Number(r.margin_paise ?? 0),
    pct:
      r.margin_pct === null || r.margin_pct === undefined
        ? "—"
        : String(r.margin_pct),
  });
  const custList = ((custPage.data ?? []) as Record<string, unknown>[])
    .slice(0, 25)
    .map(toRow);
  const prodList = ((prodPage.data ?? []) as Record<string, unknown>[])
    .slice(0, 25)
    .map(toRow);

  const monthPoints: MonthPoint[] = monthRows.map((m) => ({
    ym: String(m.ym),
    net: Number(m.net_sales_paise ?? 0),
    cogs: Number(m.cogs_paise ?? 0),
    damage: Number(m.damage_paise ?? 0),
    expenses: Number(m.expenses_paise ?? 0),
    profit: Number(m.true_profit_paise ?? 0),
  }));

  return (
    <ProfitClient
      fyLabel={`${scope.fy}-${String(scope.fy + 1).slice(2)}`}
      all={all}
      summary={{
        gross: Number(s.gross_sales_paise ?? 0),
        returns: Number(s.returns_paise ?? 0),
        net: Number(s.net_sales_paise ?? 0),
        cogs: Number(s.cogs_paise ?? 0),
        damage: Number(s.damage_paise ?? 0),
        expenses: Number(s.expenses_paise ?? 0),
        expensesDepot: Number(s.expenses_depot_paise ?? 0),
        expensesOwner: Number(s.expenses_owner_paise ?? 0),
        drawings: Number(s.drawings_paise ?? 0),
        profit: Number(s.true_profit_paise ?? 0),
      }}
      breakdown={br.map((b) => ({
        type: String(b.cost_type ?? "other"),
        total: Number(b.total_paise ?? 0),
        depot: Number(b.depot_paid_paise ?? 0),
        owner: Number(b.owner_paid_paise ?? 0),
      }))}
      months={monthPoints}
      customersInit={custList}
      customersMore={((custPage.data ?? []) as unknown[]).length > 25}
      productsInit={prodList}
      productsMore={((prodPage.data ?? []) as unknown[]).length > 25}
    />
  );
}
