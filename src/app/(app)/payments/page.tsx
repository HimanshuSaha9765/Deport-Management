import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import { printHeaderEnabled } from "@/lib/company";
import { makeFY } from "@/lib/fy";
import PaymentsClient from "./PaymentsClient";

export const dynamic = "force-dynamic";

export default async function PaymentsPage() {
  const user = await requireUser();
  const scope = await getScope(user);
  const fy = makeFY(scope.fy);

  const { data: depot } = await db
    .from("depots")
    .select("name, company_name, address, phone")
    .eq("id", scope.depotId)
    .single();

  const { data: running } = await db.rpc("fn_payment_running", {
    p_depot: scope.depotId,
  });
  const runningBy = Object.fromEntries(
    ((running ?? []) as { payment_id: number; running_paise: number }[]).map((r) => [
      r.payment_id,
      r.running_paise,
    ]),
  );

  const { data: payments } = await db
    .from("v_payment_list")
    .select("*")
    .eq("depot_id", scope.depotId)
    .gte("pay_date", fy.start)
    .lte("pay_date", fy.end)
    .order("pay_date", { ascending: false })
    .order("id", { ascending: false });

  return (
    <PaymentsClient
      role={user.role}
      depotName={scope.depotName}
      company={{
        name: depot?.company_name || depot?.name || "",
        address: depot?.address ?? "",
        phone: depot?.phone ?? "",
        show: await printHeaderEnabled(),
      }}
      fyLabel={`${scope.fy}-${String(scope.fy + 1).slice(2)}`}
      payments={(payments ?? []).map((p) => ({
        id: p.id,
        payDate: p.pay_date,
        customer: p.customer_name,
        customerId: p.customer_id,
        mode: p.mode_name,
        modeKind: p.mode_kind,
        amount: p.amount_paise,
        roundoff: p.roundoff_paise,
        advance: p.advance_paise,
        strategy: p.strategy,
        billsTouched: p.bills_touched,
        billsSettled: p.bills_settled,
        // balance for that customer across ALL years, right after this payment
        running: runningBy[p.id] ?? 0,
        note: p.note,
      }))}
    />
  );
}
