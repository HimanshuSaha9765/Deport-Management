import { db } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { makeFY } from "@/lib/fy";
import AnalyticsClient from "./AnalyticsClient";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ dormant?: string; dead?: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  // scope.fy is just the start YEAR; makeFY turns it into start/end/label
  const fy = makeFY(scope.fy);
  const sp = await searchParams;

  // both thresholds are user-chosen, never hardcoded in a query
  const dormantDays = Number(sp.dormant ?? 30);
  const deadDays = Number(sp.dead ?? 90);

  const from = fy.start;
  const to = fy.end;
  const d = { p_depot: scope.depotId };
  const w = { ...d, p_from: from, p_to: to };

  const [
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
  ] = await Promise.all([
    db.rpc("fn_dormant_customers", { ...d, p_days: dormantDays }),
    db.rpc("fn_highest_due", { ...d, p_limit: 25 }),
    db.rpc("fn_top_by_purchase", { ...w, p_limit: 10 }),
    db.rpc("fn_top_by_payment", { ...w, p_limit: 10 }),
    db.rpc("fn_low_stock", d),
    db.rpc("fn_top_products", { ...w, p_limit: 20 }),
    db.rpc("fn_customer_score", d),
    db.rpc("fn_product_margin_window", w),
    db.rpc("fn_supplier_leadtime", w),
    db.rpc("fn_month_on_month", w),
    db.rpc("fn_dead_stock", { ...d, p_days: deadDays }),
  ]);

  const firstError = [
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
  ].find((r) => r.error)?.error;

  if (firstError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load analytics.</strong>
        <div className="mt-1 font-mono text-[11px]">{firstError.message}</div>
        <div className="mt-1 text-ink-muted">
          If this mentions a missing function, run migration 20 in Supabase.
        </div>
      </div>
    );
  }

  const rows = (r: { data: unknown }) =>
    (r.data ?? []) as Record<string, unknown>[];

  return (
    <AnalyticsClient
      fyLabel={fy.label}
      dormantDays={dormantDays}
      deadDays={deadDays}
      dormant={rows(dormant)}
      highestDue={rows(highestDue)}
      topPurchase={rows(topPurchase)}
      topPayment={rows(topPayment)}
      lowStock={rows(lowStock)}
      topProducts={rows(topProducts)}
      score={rows(score)}
      margin={rows(margin)}
      lead={rows(lead)}
      mom={rows(mom)}
      dead={rows(dead)}
    />
  );
}
