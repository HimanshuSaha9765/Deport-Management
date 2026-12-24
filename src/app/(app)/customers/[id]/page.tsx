import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { getScope } from "@/lib/scope";
import { printHeaderEnabled } from "@/lib/company";
import { makeFY } from "@/lib/fy";
import { idFromSlug } from "@/lib/slug";
import CustomerView, { type LedgerEntry } from "./CustomerView";

export const dynamic = "force-dynamic";

export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ years?: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const { id } = await params;
  const customerId = idFromSlug(id);
  if (!Number.isFinite(customerId)) notFound();

  const { years } = await searchParams;
  const allYears = years === "all";
  const fy = makeFY(scope.fy);
  // "all years" drops the FY window entirely, so the statements can show
  // every bill still owing, including ones from earlier years
  const from = allYears ? "1900-01-01" : fy.start;
  const to = allYears ? "2999-12-31" : fy.end;

  const { data: depot } = await db
    .from("depots")
    .select("name, company_name, address, phone")
    .eq("id", scope.depotId)
    .single();

  const { data: customer, error: recErr } = await db
    .from("customers")
    .select("id, name, phone, depot_id, credit_days, opening_due, opening_advance")
    .eq("id", customerId)
    .single();
  if (recErr && recErr.code !== "PGRST116") throw new Error(recErr.message);
  if (!customer || customer.depot_id !== scope.depotId) notFound();

  // fetchAllRows — bills and the carton map grow; one request truncates
  // silently at 1000 rows
  const [bills, cartonRows, { data: balance }] = await Promise.all([
    fetchAllRows((r) => {
      const q = db
        .from("v_sales_bill_list")
        .select("*")
        .eq("customer_id", customerId)
        .eq("depot_id", scope.depotId)
        .gte("bill_date", from)
        .lte("bill_date", to)
        .order("bill_date", { ascending: true })
        .order("id", { ascending: true });
      return r ? q.range(r[0], r[1]) : q;
    }),
    fetchAllRows((r) => {
      const q = db.from("v_sales_bill_cartons").select("bill_id, cartons");
      return r ? q.range(r[0], r[1]) : q;
    }),
    db.from("customer_balances").select("*").eq("customer_id", customerId).maybeSingle(),
  ]);

  // Opening balance = what was owed the day before this year started.
  // Meaningless when every year is on show, so it is zero there.
  const { data: opening } = allYears
    ? { data: 0 }
    : await db.rpc("fn_customer_opening", {
        p_customer: customerId,
        p_depot: scope.depotId,
        p_date: fy.start,
      });

  // Bills and payments interleaved, for the payment-style statement.
  // fetchAllRows — a busy customer's ledger grows without bound; one request
  // truncates silently at 1000 rows. PostgREST slices AFTER the function has
  // computed every running balance, so paging cannot corrupt it.
  const ledger = await fetchAllRows((r) => {
    const q = db.rpc("fn_customer_ledger", {
      p_customer: customerId,
      p_depot: scope.depotId,
      p_from: from,
      p_to: to,
    });
    return r ? q.range(r[0], r[1]) : q;
  });

  const cartonsBy = Object.fromEntries(
    (cartonRows ?? []).map((c) => [c.bill_id, Number(c.cartons) || 0]),
  );

  // distinct products per bill, for the list column
  const ids = bills.map((b) => b.id);
  // chunked: Supabase caps one query at 1000 rows (see outgoing page)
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
  for (const l of lines) (productsBy[l.bill_id] ??= new Set()).add(l.product_id);

  // Received in this FY = money that ARRIVED in this FY, by payment date.
  // Reading it off the bills would park a payment made today under last
  // year, just because the bill it cleared was raised last year.
  const { data: receivedFy } = await db.rpc("fn_customer_received_fy", {
    p_customer: customerId,
    p_depot: scope.depotId,
    p_from: from,
    p_to: to,
  });

  return (
    <CustomerView
      role={user.role}
      customer={{
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        creditDays: customer.credit_days,
      }}
      depotName={scope.depotName}
      company={{
        name: depot?.company_name || depot?.name || "",
        address: depot?.address ?? "",
        phone: depot?.phone ?? "",
        show: await printHeaderEnabled(),
      }}
      fyLabel={allYears ? "all years" : `${scope.fy}-${String(scope.fy + 1).slice(2)}`}
      allYears={allYears}
      openingBalance={Number(opening ?? 0)}
      receivedInFy={Number(receivedFy ?? 0)}
      ledger={ledger as LedgerEntry[]}
      rangeMin={from}
      rangeMax={to}
      outstanding={balance?.outstanding_paise ?? customer.opening_due ?? 0}
      advance={balance?.advance_paise ?? customer.opening_advance ?? 0}
      bills={(bills ?? []).map((b) => ({
        id: b.id,
        billNo: b.bill_no,
        billDate: b.bill_date,
        products: productsBy[b.id]?.size ?? 0,
        cartons: cartonsBy[b.id] ?? 0,
        gross: b.gross_paise,
        discountPct: Number(b.discount_pct) || 0,
        returned: b.return_paise,
        paid: b.paid_paise,
        due: b.due_paise,
        status: b.status as "cleared" | "pending" | "overdue",
        dueOn: b.due_on,
        ageDays: b.age_days,
        daysToClear: b.days_to_clear,
        settledOn: b.settled_on,
      }))}
    />
  );
}
