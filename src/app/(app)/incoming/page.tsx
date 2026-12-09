import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { makeFY } from "@/lib/fy";
import { getScope } from "@/lib/scope";
import IncomingListClient from "./IncomingListClient";

export const dynamic = "force-dynamic";

export default async function IncomingPage() {
  const user = await requireUser();
  const scope = await getScope(user);
  const fy = makeFY(scope.fy);

  // fetchAllRows — Supabase caps one request at 1000 rows and truncates
  // silently; a growing year of purchase bills must page through
  const [bills, cartonRows] = await Promise.all([
    fetchAllRows((r) => {
      const q = db
        .from("purchase_bills")
        .select(
          "id, supplier_bill_no, dispatch_date, arrival_date, total_paise, suppliers(name, kind), purchase_lines(product_id)",
        )
        .eq("depot_id", scope.depotId)
        .gte("arrival_date", fy.start)
        .lte("arrival_date", fy.end)
        .order("arrival_date", { ascending: false })
        .order("id", { ascending: false });
      return r ? q.range(r[0], r[1]) : q;
    }),
    fetchAllRows((r) => {
      const q = db.from("v_purchase_bill_cartons").select("bill_id, cartons");
      return r ? q.range(r[0], r[1]) : q;
    }),
  ]);

  const cartonsBy = Object.fromEntries(
    (cartonRows ?? []).map((c) => [c.bill_id, Number(c.cartons) || 0]),
  );

  return (
    <IncomingListClient
      role={user.role}
      depotName={scope.depotName}
      fyLabel={fy.label}
      bills={(bills ?? []).map((b) => ({
        id: b.id,
        billNo: b.supplier_bill_no,
        supplier: (b.suppliers as unknown as { name: string } | null)?.name ?? "—",
        isOwn: (b.suppliers as unknown as { kind: string } | null)?.kind === "own",
        dispatchDate: b.dispatch_date,
        arrivalDate: b.arrival_date,
        total: b.total_paise,
        // distinct products, not line count
        products: new Set((b.purchase_lines ?? []).map((l: { product_id: number }) => l.product_id)).size,
        cartons: cartonsBy[b.id] ?? 0,
      }))}
    />
  );
}
