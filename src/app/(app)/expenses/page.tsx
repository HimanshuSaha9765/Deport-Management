import { db } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { getCompany } from "@/lib/company";
import { makeFY } from "@/lib/fy";
import ExpensesClient from "./ExpensesClient";

export const dynamic = "force-dynamic";

export default async function ExpensesPage() {
  const user = await requireUser();
  const scope = await getScope(user);
  // scope.fy is just the start YEAR; makeFY turns it into start/end/label
  const fy = makeFY(scope.fy);

  const [
    { data: rows, error },
    { data: cats },
    { data: summary },
    { data: depot },
  ] = await Promise.all([
    db
      .from("v_expense_list")
      .select("*")
      .eq("depot_id", scope.depotId)
      .gte("expense_date", fy.start)
      .lte("expense_date", fy.end)
      .order("expense_date", { ascending: false })
      .order("id", { ascending: false }),
    db
      .from("expense_categories")
      .select("id, name, needs_note, is_active")
      .order("name"),
    db.rpc("fn_cash_summary", {
      p_depot: scope.depotId,
      p_from: fy.start,
      p_to: fy.end,
    }),
    db
      .from("depots")
      .select("name, company_name, address")
      .eq("id", scope.depotId)
      .single(),
  ]);

  if (error) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load expenses.</strong>
        <div className="mt-1 font-mono text-[11px]">{error.message}</div>
        <div className="mt-1 text-ink-muted">
          If this mentions a missing relation, run the latest SQL migration in
          Supabase.
        </div>
      </div>
    );
  }

  const s = (summary as Record<string, number>[] | null)?.[0];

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
      }))}
      categories={(cats ?? []).map((c) => ({
        id: c.id as number,
        name: c.name as string,
        needsNote: c.needs_note as boolean,
        active: c.is_active as boolean,
      }))}
      moneyInHand={Number(s?.closing_paise ?? 0)}
      openingPaise={Number(s?.opening_paise ?? 0)}
      company={await getCompany(scope.depotId)}
      isAdmin={user.role === "admin"}
      fyLabel={fy.label}
      today={new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Kolkata",
      })}
    />
  );
}
