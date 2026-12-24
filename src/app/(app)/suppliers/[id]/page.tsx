import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { getScope } from "@/lib/scope";
import { makeFY } from "@/lib/fy";
import { idFromSlug } from "@/lib/slug";
import SupplierView from "./SupplierView";

export const dynamic = "force-dynamic";

export default async function SupplierPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const { id } = await params;
  const supplierId = idFromSlug(id);
  if (!Number.isFinite(supplierId)) notFound();

  const fy = makeFY(scope.fy);

  const { data: supplier, error: recErr } = await db
    .from("suppliers")
    .select("id, name, phone, kind, depot_id, opening_payable")
    .eq("id", supplierId)
    .single();
  if (recErr && recErr.code !== "PGRST116") throw new Error(recErr.message);
  if (!supplier || supplier.depot_id !== scope.depotId) notFound();

  // fetchAllRows — a supplier's bills (this FY and all-time) grow without
  // bound; one request truncates silently at 1000 rows
  const [bills, allBills, cartonRows, { data: bal }] = await Promise.all([
    fetchAllRows((r) => {
      const q = db
        .from("purchase_bills")
        .select(
          "id, supplier_bill_no, dispatch_date, arrival_date, total_paise, purchase_lines(product_id)",
        )
        .eq("supplier_id", supplierId)
        .eq("depot_id", scope.depotId)
        .gte("arrival_date", fy.start)
        .lte("arrival_date", fy.end)
        .order("arrival_date", { ascending: true })
        .order("id", { ascending: true });
      return r ? q.range(r[0], r[1]) : q;
    }),
    // EVERY bill ever, oldest first — FIFO allocation must not restart at the
    // year boundary, otherwise an old unpaid bill would silently look settled
    fetchAllRows((r) => {
      const q = db
        .from("purchase_bills")
        .select("id, arrival_date, total_paise")
        .eq("supplier_id", supplierId)
        .eq("depot_id", scope.depotId)
        .order("arrival_date", { ascending: true })
        .order("id", { ascending: true });
      return r ? q.range(r[0], r[1]) : q;
    }),
    fetchAllRows((r) => {
      const q = db.from("v_purchase_bill_cartons").select("bill_id, cartons");
      return r ? q.range(r[0], r[1]) : q;
    }),
    db.from("v_supplier_balance").select("*").eq("supplier_id", supplierId).single(),
  ]);

  const cartonsBy = Object.fromEntries(
    (cartonRows ?? []).map((c) => [c.bill_id, Number(c.cartons) || 0]),
  );

  // ----------------------------------------------------------------------
  // FIFO: money paid to this supplier clears the OLDEST debt first — the
  // opening payable, then each bill in arrival order. Whatever is left on a
  // bill is what still has to be paid against it.
  // Own factory never owes anything, so every bill shows nil remaining.
  // ----------------------------------------------------------------------
  // Money reaches a supplier two ways: the old route, an expense tagged with
  // supplier_id, and the real supplier_payments table added in migration 22.
  // Counting only the first left every bill showing its full value as unpaid
  // even though the payable at the top had already come down.
  const isOwn = supplier.kind === "own";
  const paidTotal = (bal?.paid_paise ?? 0) + (bal?.settled_paise ?? 0);
  let pool = isOwn ? 0 : paidTotal;
  pool = Math.max(0, pool - (isOwn ? 0 : supplier.opening_payable));

  const remainingBy: Record<number, number> = {};
  for (const b of allBills ?? []) {
    if (isOwn) {
      remainingBy[b.id] = 0;
      continue;
    }
    const applied = Math.min(pool, b.total_paise);
    pool -= applied;
    remainingBy[b.id] = b.total_paise - applied;
  }

  return (
    <SupplierView
      supplier={{
        id: supplier.id,
        name: supplier.name,
        phone: supplier.phone,
        isOwn,
      }}
      fyLabel={`${scope.fy}-${String(scope.fy + 1).slice(2)}`}
      depotName={scope.depotName}
      payable={bal?.payable_paise ?? supplier.opening_payable}
      bills={(bills ?? []).map((b) => ({
        id: b.id,
        billNo: b.supplier_bill_no,
        dispatchDate: b.dispatch_date,
        arrivalDate: b.arrival_date,
        total: b.total_paise,
        products: new Set((b.purchase_lines ?? []).map((l: { product_id: number }) => l.product_id)).size,
        cartons: cartonsBy[b.id] ?? 0,
        remaining: remainingBy[b.id] ?? b.total_paise,
      }))}
    />
  );
}
