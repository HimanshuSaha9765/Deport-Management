import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { getCompany } from "@/lib/company";
import { makeFY, fyFromDate } from "@/lib/fy";
import ExpensesClient from "./ExpensesClient";

export const dynamic = "force-dynamic";

export default async function ExpensesPage() {
  const user = await requireUser();
  const scope = await getScope(user);
  // scope.fy is just the start YEAR; makeFY turns it into start/end/label
  const fy = makeFY(scope.fy);

  // fetchAllRows — the expense list AND the cash book grow without bound;
  // one request truncates silently at 1000 rows. This cap is what made the
  // newest depot-paid expense lose its balance-after figure.
  let loadError: string | null = null;
  const [rows, { data: cats }, { data: summary }, book, { data: depot }, { data: cash }] =
    await Promise.all([
    fetchAllRows((r) => {
      const q = db
        .from("v_expense_list")
        .select("*")
        .eq("depot_id", scope.depotId)
        .gte("expense_date", fy.start)
        .lte("expense_date", fy.end)
        .order("expense_date", { ascending: false })
        .order("id", { ascending: false });
      return r ? q.range(r[0], r[1]) : q;
    }).catch((e: unknown) => {
      loadError = e instanceof Error ? e.message : "Could not load expenses.";
      return [];
    }),
    db.from("expense_categories").select("id, name, needs_note, is_active").order("name"),
    db.rpc("fn_cash_summary", {
      p_depot: scope.depotId,
      p_from: fy.start,
      p_to: fy.end,
    }),
    // The running balance is NOT recomputed here. It is read off the cash
    // book, so the number beside an expense is the same number the Cash Book
    // page and the exported workbook show for that moment. Three independent
    // versions of "cash in hand" is exactly what went wrong before.
    fetchAllRows((r) => {
      const q = db.rpc("fn_cash_book", {
        p_depot: scope.depotId,
        p_from: fy.start,
        p_to: fy.end,
      });
      return r ? q.range(r[0], r[1]) : q;
    }),
    db.from("depots").select("name, company_name, address").eq("id", scope.depotId).single(),
    // The LIVE till balance, maintained on every cash movement. The dashboard's
    // "Money in hand" reads exactly this (fn_dashboard), so both pages must
    // show the same number for the current year. fn_cash_summary's closing is
    // only a within-window total and cannot be used here.
    db
      .from("depot_cash")
      .select("money_in_hand_paise")
      .eq("depot_id", scope.depotId)
      .single(),
  ]);

  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load expenses.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError}</div>
        <div className="mt-1 text-ink-muted">
          If this mentions a missing relation, run the latest SQL migration in Supabase.
        </div>
      </div>
    );
  }

  const s = (summary as Record<string, number>[] | null)?.[0];

  // Current year -> the KPI is the live till (same number the dashboard
  // shows), so it can never drift when the FY selector is switched away and
  // back. A past year -> the year is over, so show that year's closing
  // balance and say so in the label.
  const isCurrentFY = fyFromDate() === scope.fy;
  const moneyInHandPaise = isCurrentFY
    ? Number((cash as { money_in_hand_paise?: number } | null)?.money_in_hand_paise ?? 0)
    : Number(s?.closing_paise ?? 0);

  // expense id -> cash balance immediately after it. Owner-settled expenses
  // are absent from the cash book on purpose, so they stay out of this map
  // and the page shows a dash rather than an unchanged number.
  const balanceAfter = new Map<number, number>();
  for (const r of (book ?? []) as Record<string, unknown>[]) {
    if (r.kind === "expense") {
      balanceAfter.set(Number(r.ref_id), Number(r.running_paise ?? 0));
    }
  }

  return (
    <ExpensesClient
      rows={(rows ?? []).map((e) => ({
        id: e.id as number,
        date: e.expense_date as string,
        categoryId: e.category_id as number,
        category: (e.category_name as string) ?? "",
        amount: (e.amount_paise as number) ?? 0,
        note: (e.note as string) ?? "",
        paidBy: ((e.paid_by as string) ?? "depot") as "depot" | "owner",
        balanceAfter: balanceAfter.get(e.id as number) ?? null,
      }))}
      categories={(cats ?? []).map((c) => ({
        id: c.id as number,
        name: c.name as string,
        needsNote: c.needs_note as boolean,
        active: c.is_active as boolean,
      }))}
      moneyInHand={moneyInHandPaise}
      isCurrentFY={isCurrentFY}
      openingPaise={Number(s?.opening_paise ?? 0)}
      company={await getCompany(scope.depotId)}
      isAdmin={user.role === "admin"}
      fyLabel={fy.label}
      today={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}
    />
  );
}
