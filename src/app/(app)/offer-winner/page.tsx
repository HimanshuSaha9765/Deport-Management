import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { requireAdmin } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { getCompany } from "@/lib/company";
import { makeFY } from "@/lib/fy";
import OfferWinnerClient from "./OfferWinnerClient";

export const dynamic = "force-dynamic";

export default async function OfferWinnerPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const user = await requireAdmin();
  const scope = await getScope(user);
  const fy = makeFY(scope.fy);
  const sp = await searchParams;

  const from = sp.from || fy.start;
  const to = sp.to || fy.end;

  /**
   * "Before the window" must reach back to the start of the financial year
   * the WINDOW BEGINS IN — not today's FY. A window of 1 Feb to 1 Sep starts
   * inside 2025-26 and ends inside 2026-27, so the earlier purchases and
   * payments that matter are the ones from 1 Apr 2025 onwards.
   */
  const startYear = Number(from.slice(0, 4));
  const startMonth = Number(from.slice(5, 7));
  const earliest = makeFY(startMonth < 4 ? startYear - 1 : startYear).start;

  // fetchAllRows — winner rows grow with usage; one request truncates
  // silently at 1000 rows
  let loadError: string | null = null;
  const data = await fetchAllRows((r) => {
    const q = db.rpc("fn_offer_winners", {
      p_depot: scope.depotId,
      p_from: from,
      p_to: to,
      p_fy_start: earliest,
    });
    return r ? q.range(r[0], r[1]) : q;
  }).catch((e: unknown) => {
    loadError = e instanceof Error ? e.message : "Could not work out the winners.";
    return [];
  });

  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not work out the winners.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError}</div>
        <div className="mt-1 text-ink-muted">Run migrations 21 and 22 in Supabase.</div>
      </div>
    );
  }

  const { data: depot } = await db
    .from("depots")
    .select("name, company_name, address")
    .eq("id", scope.depotId)
    .single();

  const rows = ((data as Record<string, unknown>[] | null) ?? []).map((r) => ({
    id: Number(r.customer_id ?? 0),
    name: String(r.customer_name ?? ""),
    phone: String(r.phone ?? ""),
    beforeBilled: Number(r.before_billed ?? 0),
    beforePaid: Number(r.before_paid ?? 0),
    beforePending: Number(r.before_pending ?? 0),
    windowBilled: Number(r.window_billed ?? 0),
    windowPaid: Number(r.window_paid ?? 0),
    windowPending: Number(r.window_pending ?? 0),
    allClear: Boolean(r.all_clear),
  }));

  return (
    <OfferWinnerClient
      rows={rows}
      from={from}
      to={to}
      earliest={earliest}
      company={await getCompany(scope.depotId)}
    />
  );
}
