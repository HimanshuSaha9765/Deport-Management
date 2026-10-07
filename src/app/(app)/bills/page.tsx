import { db } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { getCompany } from "@/lib/company";
import { makeFY } from "@/lib/fy";
import BillsClient from "./BillsClient";

export const dynamic = "force-dynamic";

export default async function BillsPage({
  searchParams,
}: {
  searchParams: Promise<{ years?: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  // scope.fy is just the start YEAR; makeFY turns it into start/end/label
  const fy = makeFY(scope.fy);
  const sp = await searchParams;
  const allYears = sp.years === "all";

  let q = db
    .from("v_sales_bill_list")
    .select("*")
    .eq("depot_id", scope.depotId);
  if (!allYears) q = q.gte("bill_date", fy.start).lte("bill_date", fy.end);

  const [{ data, error }, { data: depot }, { data: returns }] =
    await Promise.all([
      q.order("bill_date", { ascending: false }),
      db
        .from("depots")
        .select("name, company_name, address")
        .eq("id", scope.depotId)
        .single(),
      db
        .from("v_return_list")
        .select("bill_id, total_paise")
        .eq("depot_id", scope.depotId),
    ]);

  if (error) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load the bill list.</strong>
        <div className="mt-1 font-mono text-[11px]">{error.message}</div>
      </div>
    );
  }

  const returnBy = new Map<number, number>();
  for (const r of returns ?? [])
    returnBy.set(
      r.bill_id as number,
      (returnBy.get(r.bill_id as number) ?? 0) +
        ((r.total_paise as number) ?? 0),
    );

  // customer names, resolved once
  const { data: custs } = await db
    .from("customers")
    .select("id, name")
    .eq("depot_id", scope.depotId);
  const nameOf = new Map(
    (custs ?? []).map((c) => [c.id as number, c.name as string]),
  );

  const rows = (data ?? []).map((b: Record<string, unknown>) => ({
    id: b.id as number,
    billNo: (b.bill_no as string) ?? "",
    billDate: b.bill_date as string,
    customerId: b.customer_id as number,
    customer: nameOf.get(b.customer_id as number) ?? "—",
    gross: Number(b.gross_paise ?? 0),
    returned: Number(b.return_paise ?? 0),
    adjusted: Number(b.adjust_paise ?? 0),
    paid: Number(b.paid_paise ?? 0),
    due: Number(b.due_paise ?? 0),
    settledOn: (b.settled_on as string) ?? null,
    creditDays: Number(b.credit_days ?? 0),
    dueOn: (b.due_on as string) ?? null,
    status: b.status as "cleared" | "overdue" | "pending",
    ageDays: Number(b.age_days ?? 0),
    daysToClear: b.days_to_clear === null ? null : Number(b.days_to_clear),
  }));

  return (
    <BillsClient
      rows={rows}
      customers={Array.from(new Set(rows.map((r) => r.customer))).sort()}
      company={await getCompany(scope.depotId)}
      fyLabel={fy.label}
      allYears={allYears}
    />
  );
}
