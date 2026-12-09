import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { getCompany } from "@/lib/company";
import { makeFY } from "@/lib/fy";
import SupplierPaymentsClient from "./SupplierPaymentsClient";

export const dynamic = "force-dynamic";

export default async function SupplierPaymentsPage() {
  const user = await requireUser();
  const scope = await getScope(user);
  const fy = makeFY(scope.fy);

  // fetchAllRows — the payment list and the running map grow without bound;
  // one request truncates silently at 1000 rows
  let loadError: string | null = null;
  const [data, { data: sups }, { data: modes }, running, { data: depot }] = await Promise.all([
    fetchAllRows((r) => {
      const q = db
        .from("v_supplier_payment_list")
        .select("*")
        .eq("depot_id", scope.depotId)
        .gte("pay_date", fy.start)
        .lte("pay_date", fy.end)
        .order("pay_date", { ascending: true })
        .order("id", { ascending: true });
      return r ? q.range(r[0], r[1]) : q;
    }).catch((e: unknown) => {
      loadError = e instanceof Error ? e.message : "Could not load supplier payments.";
      return [];
    }),
      // only outsiders: you never pay your own factory
      db
        .from("suppliers")
        .select("id, name, kind")
        .eq("depot_id", scope.depotId)
        .eq("is_active", true)
        .neq("kind", "own")
        .order("name"),
      db.from("payment_modes").select("id, name, kind").eq("is_active", true).order("name"),
    fetchAllRows((r) => {
      const q = db.rpc("fn_supplier_running", { p_depot: scope.depotId });
      return r ? q.range(r[0], r[1]) : q;
    }),
      db.from("depots").select("name, company_name, address").eq("id", scope.depotId).single(),
    ]);

  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load supplier payments.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError}</div>
        <div className="mt-1 text-ink-muted">Run migrations 21 and 22 in Supabase.</div>
      </div>
    );
  }

  const balanceAfter = new Map(
    ((running as Record<string, unknown>[] | null) ?? []).map((r) => [
      Number(r.payment_id),
      Number(r.running_paise ?? 0),
    ]),
  );

  return (
    <SupplierPaymentsClient
      rows={(data ?? []).map((p) => ({
        id: p.id as number,
        payDate: p.pay_date as string,
        supplierId: p.supplier_id as number,
        supplier: (p.supplier_name as string) ?? "",
        mode: (p.mode_name as string) ?? "",
        paidBy: ((p.paid_by as string) ?? "depot") as "depot" | "owner",
        amount: (p.amount_paise as number) ?? 0,
        roundoff: (p.roundoff_paise as number) ?? 0,
        advance: (p.advance_paise as number) ?? 0,
        billsTouched: (p.bills_touched as number) ?? 0,
        note: (p.note as string) ?? "",
        balanceAfter: balanceAfter.get(p.id as number) ?? 0,
      }))}
      suppliers={(sups ?? []).map((s) => ({ id: s.id as number, name: s.name as string }))}
      modes={(modes ?? []).map((m) => ({
        id: m.id as number,
        name: m.name as string,
        kind: m.kind as string,
      }))}
      company={await getCompany(scope.depotId)}
      isAdmin={user.role === "admin"}
      fyLabel={fy.label}
      today={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}
    />
  );
}
