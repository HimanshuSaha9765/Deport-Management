import { db } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { getCompany } from "@/lib/company";
import { makeFY } from "@/lib/fy";
import { fetchAllRows } from "@/lib/fetchAll";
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

  // fetchAllRows: Supabase caps one request at 1000 rows and truncates
  // silently — a growing year pages through. Load error keeps the banner.
  let loadError: string | null = null;
  const data = await fetchAllRows<any>((r) => {
    let q = db.from("v_sales_bill_list").select("*").eq("depot_id", scope.depotId);
    if (!allYears) q = q.gte("bill_date", fy.start).lte("bill_date", fy.end);
    q = q.order("bill_date", { ascending: false });
    return r ? q.range(r[0], r[1]) : q;
  }).catch((e: unknown) => {
    loadError = e instanceof Error ? e.message : "Could not load the bill list.";
    return [] as any[];
  });

  const [{ data: depot }, returns] = await Promise.all([
    db
      .from("depots")
      .select("name, company_name, address")
      .eq("id", scope.depotId)
      .single(),
    fetchAllRows((r) => {
      const q = db.from("v_return_list").select("bill_id, total_paise").eq("depot_id", scope.depotId);
      return r ? q.range(r[0], r[1]) : q;
    }),
  ]);

  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load the bill list.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError}</div>
      </div>
    );
  }

  const returnBy = new Map<number, number>();
  for (const r of returns ?? [])
    returnBy.set(
      r.bill_id as number,
      (returnBy.get(r.bill_id as number) ?? 0) + ((r.total_paise as number) ?? 0),
    );

  // customer names, resolved once
  const custs = await fetchAllRows((r) => {
    const q = db.from("customers").select("id, name").eq("depot_id", scope.depotId);
    return r ? q.range(r[0], r[1]) : q;
  });
  const nameOf = new Map((custs ?? []).map((c) => [c.id as number, c.name as string]));

  const rows = (data ?? []).map((b: Record<string, unknown>) => ({
    id: b.id as number,
    billNo: (b.bill_no as string) ?? "",
    billDate: b.bill_date as string,
    customerId: b.customer_id as number,
    customer: nameOf.get(b.customer_id as number) ?? "—",
    gross: Number(b.gross_paise ?? 0),
    net: Number(b.net_paise ?? 0),
    discountPct: Number(b.discount_pct ?? 0),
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
