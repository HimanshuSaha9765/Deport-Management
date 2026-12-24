import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import { makeFY } from "@/lib/fy";
import { fetchAllRows } from "@/lib/fetchAll";
import OutgoingListClient from "./OutgoingListClient";

export const dynamic = "force-dynamic";

export default async function OutgoingPage() {
  const user = await requireUser();
  const scope = await getScope(user);
  const fy = makeFY(scope.fy);

  // every fetch below goes through fetchAllRows: Supabase caps one request
  // at 1000 rows and truncates silently — a growing year must page through
  const [bills, cartonRows, customers] = await Promise.all([
    fetchAllRows((r) => {
      const q = db
        .from("v_sales_bill_list")
        .select("*")
        .eq("depot_id", scope.depotId)
        .gte("bill_date", fy.start)
        .lte("bill_date", fy.end)
        .order("bill_date", { ascending: false })
        .order("id", { ascending: false });
      return r ? q.range(r[0], r[1]) : q;
    }),
    fetchAllRows((r) => {
      const q = db.from("v_sales_bill_cartons").select("bill_id, cartons");
      return r ? q.range(r[0], r[1]) : q;
    }),
    fetchAllRows((r) => {
      const q = db.from("customers").select("id, name").eq("depot_id", scope.depotId);
      return r ? q.range(r[0], r[1]) : q;
    }),
  ]);

  // outstanding never expires with the year, so these two are deliberately
  // read across every year rather than the selected one
  const openBills = await fetchAllRows((r) => {
    const q = db
      .from("v_sales_bill_list")
      .select("due_paise, status")
      .eq("depot_id", scope.depotId)
      .gt("due_paise", 0);
    return r ? q.range(r[0], r[1]) : q;
  });
  const allYearsDue = openBills.reduce((s, b) => s + b.due_paise, 0);
  const allYearsOverdue = openBills
    .filter((b) => b.status === "overdue")
    .reduce((s, b) => s + b.due_paise, 0);

  const nameBy = Object.fromEntries(customers.map((c) => [c.id, c.name]));
  const cartonsBy = Object.fromEntries(
    cartonRows.map((c) => [c.bill_id, Number(c.cartons) || 0]),
  );

  // line counts come separately so the view stays cheap. Supabase caps any
  // single query at 1000 rows — a growing year of bills crossed that and the
  // NEWEST bills silently lost their lines (Products showed 0). Fetch in
  // chunks of 200 ids; identical data, just not truncated any more.
  const ids = bills.map((b) => b.id);
  const lines: { bill_id: number; product_id: number }[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from("sales_lines")
      .select("bill_id, product_id")
      .in("bill_id", ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    lines.push(...((data ?? []) as { bill_id: number; product_id: number }[]));
  }

  const productsBy: Record<number, Set<number>> = {};
  for (const l of lines) {
    (productsBy[l.bill_id] ??= new Set()).add(l.product_id);
  }

  return (
    <OutgoingListClient
      role={user.role}
      depotName={scope.depotName}
      fyLabel={`${scope.fy}-${String(scope.fy + 1).slice(2)}`}
      allYearsDue={allYearsDue}
      allYearsOverdue={allYearsOverdue}
      bills={bills.map((b) => ({
        id: b.id,
        billNo: b.bill_no,
        billDate: b.bill_date,
        discountPct: Number(b.discount_pct) || 0,
        customer: nameBy[b.customer_id] ?? "—",
        products: productsBy[b.id]?.size ?? 0,
        cartons: cartonsBy[b.id] ?? 0,
        gross: b.gross_paise,
        net: b.net_paise,
        paid: b.paid_paise,
        due: b.due_paise,
        status: b.status as "cleared" | "pending" | "overdue",
        dueOn: b.due_on,
        ageDays: b.age_days,
        daysToClear: b.days_to_clear,
        settledOn: b.settled_on,
        returned: b.return_paise,
      }))}
    />
  );
}
