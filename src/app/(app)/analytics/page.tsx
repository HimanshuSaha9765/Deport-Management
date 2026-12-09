import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { requireAdmin } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { makeFY } from "@/lib/fy";
import AnalyticsClient from "./AnalyticsClient";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ dormant?: string; dead?: string }>;
}) {
  const user = await requireAdmin();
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

  // fetchAllRows — per-customer and per-product lists grow without bound;
  // one request truncates silently at 1000 rows. The top-N lists are
  // limited server-side and stay as they are.
  let loadError: string | null = null;
  const catchAll = (what: string) => (e: unknown) => {
    loadError = e instanceof Error ? e.message : "Could not load analytics.";
    return [] as Record<string, unknown>[];
  };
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
    fetchAllRows((r) => {
      const q = db.rpc("fn_dormant_customers", { ...d, p_days: dormantDays });
      return r ? q.range(r[0], r[1]) : q;
    }).catch(catchAll("analytics")),
    db.rpc("fn_highest_due", { ...d, p_limit: 25 }),
    db.rpc("fn_top_by_purchase", { ...w, p_limit: 10 }),
    db.rpc("fn_top_by_payment", { ...w, p_limit: 10 }),
    fetchAllRows((r) => {
      const q = db.rpc("fn_low_stock", d);
      return r ? q.range(r[0], r[1]) : q;
    }).catch(catchAll("analytics")),
    db.rpc("fn_top_products", { ...w, p_limit: 20 }),
    fetchAllRows((r) => {
      const q = db.rpc("fn_customer_score", d);
      return r ? q.range(r[0], r[1]) : q;
    }).catch(catchAll("analytics")),
    fetchAllRows((r) => {
      const q = db.rpc("fn_product_margin_window", w);
      return r ? q.range(r[0], r[1]) : q;
    }).catch(catchAll("analytics")),
    fetchAllRows((r) => {
      const q = db.rpc("fn_supplier_leadtime", w);
      return r ? q.range(r[0], r[1]) : q;
    }).catch(catchAll("analytics")),
    db.rpc("fn_month_on_month", w),
    fetchAllRows((r) => {
      const q = db.rpc("fn_dead_stock", { ...d, p_days: deadDays });
      return r ? q.range(r[0], r[1]) : q;
    }).catch(catchAll("analytics")),
  ]);

  const firstError = loadError
    ? { message: loadError }
    : [
        highestDue, topPurchase, topPayment, topProducts, mom,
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

  const rows = (r: { data: unknown }) => (r.data ?? []) as Record<string, unknown>[];

  return (
    <AnalyticsClient
      fyLabel={fy.label}
      dormantDays={dormantDays}
      deadDays={deadDays}
      dormant={dormant as Record<string, unknown>[]}
      highestDue={rows(highestDue)}
      topPurchase={rows(topPurchase)}
      topPayment={rows(topPayment)}
      lowStock={lowStock as Record<string, unknown>[]}
      topProducts={rows(topProducts)}
      score={score as Record<string, unknown>[]}
      margin={margin as Record<string, unknown>[]}
      lead={lead as Record<string, unknown>[]}
      mom={rows(mom)}
      dead={dead as Record<string, unknown>[]}
    />
  );
}
