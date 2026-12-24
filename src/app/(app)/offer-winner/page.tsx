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

  // The offer period is a RECORD now: the admin saves it once and every
  // device opens the offer page on it, until it is changed or removed.
  // An explicit ?from&to in the URL still wins, so anyone can glance at
  // another window without touching the saved one.
  const { data: savedWindowRow } = await db
    .from("offer_windows")
    .select("date_from, date_to")
    .eq("depot_id", scope.depotId)
    .maybeSingle();

  const savedWindow = savedWindowRow
    ? { from: String(savedWindowRow.date_from), to: String(savedWindowRow.date_to) }
    : null;

  const from = sp.from || savedWindow?.from || fy.start;
  const to = sp.to || savedWindow?.to || fy.end;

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
  const [data, offers] = await Promise.all([
    fetchAllRows((r) => {
      const q = db.rpc("fn_offer_winners_split", {
        p_depot: scope.depotId,
        p_from: from,
        p_to: to,
        p_fy_start: earliest,
      });
      return r ? q.range(r[0], r[1]) : q;
    }).catch((e: unknown) => {
      loadError = e instanceof Error ? e.message : "Could not work out the winners.";
      return [] as Record<string, unknown>[];
    }),
    // tiers are a RECORD (Request 20): created by the admin, shown on every
    // device, kept until the admin removes it
    fetchAllRows((r) => {
      const q = db
        .from("offers")
        .select("id, amount_paise, colour")
        .eq("depot_id", scope.depotId)
        .order("amount_paise", { ascending: false });
      return r ? q.range(r[0], r[1]) : q;
    }).catch(() => [] as Record<string, unknown>[]),
  ]);

  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not work out the winners.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError}</div>
        <div className="mt-1 text-ink-muted">Run migrations 21, 22 and 42 in Supabase.</div>
      </div>
    );
  }

  const { data: depot } = await db
    .from("depots")
    .select("name, company_name, address")
    .eq("id", scope.depotId)
    .single();

  // per discount group — the client ticks percentages to EXCLUDE them and
  // sums the rest, with zero extra server requests
  const groups = (data as Record<string, unknown>[]).map((r) => ({
    customerId: Number(r.customer_id ?? 0),
    name: String(r.customer_name ?? ""),
    phone: String(r.phone ?? ""),
    openingDue: Number(r.opening_due ?? 0),
    pct: Number(r.pct ?? 0),
    beforeBilled: Number(r.before_billed ?? 0),
    beforeDue: Number(r.before_due ?? 0),
    winBilled: Number(r.win_billed ?? 0),
    winDue: Number(r.win_due ?? 0),
  }));

  const tiers = (offers as Record<string, unknown>[]).map((o) => ({
    id: Number(o.id ?? 0),
    amountPaise: Number(o.amount_paise ?? 0),
    colour: String(o.colour ?? "green"),
  }));

  return (
    <OfferWinnerClient
      groups={groups}
      tiers={tiers}
      savedWindow={savedWindow}
      from={from}
      to={to}
      earliest={earliest}
      company={await getCompany(scope.depotId)}
    />
  );
}
