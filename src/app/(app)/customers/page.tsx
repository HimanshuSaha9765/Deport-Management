import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { makeFY } from "@/lib/fy";
import { getScope } from "@/lib/scope";
import CustomersClient from "./CustomersClient";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const user = await requireUser();
  const scope = await getScope(user);
  const fy = makeFY(scope.fy);

  // fetchAllRows — customers, balances and the FY bill aggregate all grow;
  // one request truncates silently at 1000 rows
  const [customers, balances, fyBills, { data: settings }, { data: modes }] =
    await Promise.all([
      fetchAllRows((r) => {
        const q = db.from("customers").select("*").eq("depot_id", scope.depotId).order("name");
        return r ? q.range(r[0], r[1]) : q;
      }),
      fetchAllRows((r) => {
        const q = db.from("customer_balances").select("*");
        return r ? q.range(r[0], r[1]) : q;
      }),
      fetchAllRows((r) => {
        const q = db
          .from("sales_bills")
          .select("customer_id, gross_paise, return_paise, adjust_paise")
          .eq("depot_id", scope.depotId)
          .gte("bill_date", fy.start)
          .lte("bill_date", fy.end);
        return r ? q.range(r[0], r[1]) : q;
      }),
      db.from("settings").select("default_credit_days").eq("id", true).single(),
      db.from("payment_modes").select("id, name"),
    ]);

  const balBy = Object.fromEntries((balances ?? []).map((b) => [b.customer_id, b]));
  const modeName = Object.fromEntries((modes ?? []).map((m) => [m.id, m.name]));

  const fyTotal: Record<number, number> = {};
  for (const b of fyBills ?? []) {
    fyTotal[b.customer_id] =
      (fyTotal[b.customer_id] ?? 0) + b.gross_paise - b.return_paise - b.adjust_paise;
  }

  // payments that ARRIVED in this year, by payment date
  const paymentsFy = await fetchAllRows<{ amount_paise: number }>((r) => {
    const q = db
      .from("payments")
      .select("amount_paise")
      .eq("depot_id", scope.depotId)
      .gte("pay_date", fy.start)
      .lte("pay_date", fy.end);
    return r ? q.range(r[0], r[1]) : q;
  });
  const totalPaymentsFy = paymentsFy.reduce((s2, p) => s2 + p.amount_paise, 0);

  return (
    <CustomersClient
      totalPaymentsFy={totalPaymentsFy}
      role={user.role}
      fyLabel={fy.label}
      depotName={scope.depotName}
      defaultCreditDays={settings?.default_credit_days ?? 30}
      customers={(customers ?? []).map((c) => {
        const b = balBy[c.id];
        return {
          id: c.id,
          name: c.name,
          phone: c.phone,
          creditDays: c.credit_days,
          openingDue: c.opening_due,
          openingAdvance: c.opening_advance,
          isActive: c.is_active,
          outstanding: b?.outstanding_paise ?? 0,
          advance: b?.advance_paise ?? 0,
          purchasedFy: fyTotal[c.id] ?? 0,
          lastBillDate: b?.last_bill_date ?? null,
          lastBillAmount: b?.last_bill_amount ?? null,
          lastPayDate: b?.last_pay_date ?? null,
          lastPayAmount: b?.last_pay_amount ?? null,
          lastPayMode: b?.last_pay_mode_id ? (modeName[b.last_pay_mode_id] ?? null) : null,
        };
      })}
    />
  );
}
