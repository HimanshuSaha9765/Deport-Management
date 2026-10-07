import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import SuppliersClient from "./SuppliersClient";

export const dynamic = "force-dynamic";

export default async function SuppliersPage() {
  const user = await requireUser();
  const scope = await getScope(user);

  const [{ data: suppliers }, { data: fyRows }, { data: bal }] =
    await Promise.all([
      // suppliers belong to exactly one depot — depot 2 must never see depot 1's
      db
        .from("suppliers")
        .select("*")
        .eq("depot_id", scope.depotId)
        .order("name"),
      // bills / value / paid are FY-scoped
      db
        .from("v_supplier_fy")
        .select("*")
        .eq("depot_id", scope.depotId)
        .eq("fy_start_year", scope.fy),
      // payable is continuous — an unpaid bill does not vanish at year end
      db.from("v_supplier_balance").select("*").eq("depot_id", scope.depotId),
    ]);

  const fyBy = Object.fromEntries(
    (fyRows ?? []).map((r) => [r.supplier_id, r]),
  );
  const balBy = Object.fromEntries((bal ?? []).map((b) => [b.supplier_id, b]));

  // average lead time stays continuous: one year of data is too thin to rank on
  const { data: lead } = await db.from("v_supplier_leadtime").select("*");
  const leadBy = Object.fromEntries(
    (lead ?? []).map((l) => [l.supplier_id, l]),
  );

  return (
    <SuppliersClient
      role={user.role}
      depotName={scope.depotName}
      fyLabel={`${scope.fy}-${String(scope.fy + 1).slice(2)}`}
      suppliers={(suppliers ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        phone: s.phone,
        openingPayable: s.opening_payable,
        kind: s.kind as "own" | "external",
        isActive: s.is_active,
        bills: fyBy[s.id]?.bills ?? 0,
        totalValue: fyBy[s.id]?.total_value_paise ?? 0,
        paid: fyBy[s.id]?.paid_paise ?? 0,
        avgLeadDays: leadBy[s.id]?.avg_lead_days ?? null,
        payable: balBy[s.id]?.payable_paise ?? s.opening_payable,
      }))}
    />
  );
}
