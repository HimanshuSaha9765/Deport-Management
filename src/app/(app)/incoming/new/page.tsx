import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import { buildProductName } from "@/lib/product-name";
import IncomingForm, { type FormProduct } from "./IncomingForm";

export const dynamic = "force-dynamic";

export default async function NewIncomingPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const { edit } = await searchParams;

  // editing an existing bill (admin only — enforced again in the action)
  let existing: {
    id: number;
    supplier_id: number;
    supplier_bill_no: string | null;
    dispatch_date: string | null;
    arrival_date: string;
    note: string | null;
    depot_id: number;
    purchase_lines: {
      product_id: number;
      boxes: number;
      pieces_per_box: number;
      loose_pieces: number;
      cartons: number | null;
      carton_group: number | null;
      total_pieces: number;
      rate_paise: number;
    }[];
  } | null = null;

  if (edit) {
    const { data, error: recErr } = await db
      .from("purchase_bills")
      .select(
        "id, supplier_id, supplier_bill_no, dispatch_date, arrival_date, note, depot_id, purchase_lines(product_id, boxes, pieces_per_box, loose_pieces, cartons, carton_group, total_pieces, rate_paise)",
      )
      .eq("id", Number(edit))
      .single();
    if (recErr && recErr.code !== "PGRST116") throw new Error(recErr.message);
    if (!data || data.depot_id !== scope.depotId) notFound();
    existing = data;
  }

  const [supRes, catRes, prodRes, stockRes] = await Promise.all([
      db
        .from("suppliers")
        .select("id, name, kind")
        .eq("depot_id", scope.depotId)
        .eq("is_active", true)
        .order("name"),
      db.from("categories").select("id, name").eq("is_active", true).order("name"),
      db
        .from("products")
        .select(
          "id, category_id, code, name, size, thickness, special_feature, finish, colour, material, product_packings(pieces_per_box)",
        )
        .eq("is_active", true)
        .order("name"),
    db.from("product_stock").select("product_id, pieces").eq("depot_id", scope.depotId),
  ]);

  /**
   * An empty dropdown and a failed query look identical on screen, and on an
   * entry form that silence is dangerous — the user would assume there are no
   * suppliers rather than that the lookup broke. Say so instead.
   */
  const loadError =
    supRes.error ?? catRes.error ?? prodRes.error ?? stockRes.error ?? null;
  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load the entry form.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError.message}</div>
      </div>
    );
  }

  const suppliers = supRes.data;
  const categories = catRes.data;
  const products = prodRes.data;
  const stock = stockRes.data;

  const stockBy: Record<number, number> = {};
  for (const s of stock ?? []) stockBy[s.product_id] = s.pieces;

  // When editing, this bill's own quantities are ALREADY inside current stock.
  // Subtract them so the "stock → stock after" hint shows the true before/after
  // instead of counting the same goods twice.
  if (existing) {
    for (const l of existing.purchase_lines ?? []) {
      stockBy[l.product_id] = (stockBy[l.product_id] ?? 0) - l.total_pieces;
    }
  }

  const formProducts: FormProduct[] = (products ?? []).map((p) => ({
    id: p.id,
    categoryId: p.category_id,
    label: buildProductName({
      name: p.name,
      size: p.size,
      thickness: p.thickness,
      specialFeature: p.special_feature,
      finish: p.finish,
      colour: p.colour,
      material: p.material,
      code: p.code,
    }),
    packings: (p.product_packings ?? []).map((x) => x.pieces_per_box).sort((a, b) => b - a),
    stock: stockBy[p.id] ?? 0,
  }));

  return (
    <IncomingForm
      depotName={scope.depotName}
      suppliers={suppliers ?? []}
      categories={categories ?? []}
      products={formProducts}
      existing={
        existing && {
          id: existing.id,
          supplierId: existing.supplier_id,
          supplierBillNo: existing.supplier_bill_no ?? "",
          dispatchDate: existing.dispatch_date ?? "",
          arrivalDate: existing.arrival_date,
          note: existing.note ?? "",
          lines: (existing.purchase_lines ?? []).map((l) => ({
            productId: l.product_id,
            boxes: String(l.boxes),
            piecesPerBox: String(l.pieces_per_box),
            loose: String(l.loose_pieces),
            cartons: l.cartons ? String(l.cartons) : "",
            group: l.carton_group ? `g${l.carton_group}` : null,
            rate: (l.rate_paise / 100).toFixed(2),
          })),
        }
      }
    />
  );
}
