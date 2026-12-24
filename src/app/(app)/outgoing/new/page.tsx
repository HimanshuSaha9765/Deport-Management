import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import { buildProductName } from "@/lib/product-name";
import OutgoingForm, { type FormProduct } from "./OutgoingForm";

export const dynamic = "force-dynamic";

export default async function NewOutgoingPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const { edit } = await searchParams;

  let existing: {
    id: number;
    customer_id: number;
    bill_no: string;
    bill_date: string;
    note: string | null;
    discount_pct: number | null;
    depot_id: number;
    sales_lines: {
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
      .from("sales_bills")
      .select(
        "id, customer_id, bill_no, bill_date, note, discount_pct, depot_id, sales_lines(product_id, boxes, pieces_per_box, loose_pieces, cartons, carton_group, total_pieces, rate_paise)",
      )
      .eq("id", Number(edit))
      .single();
    if (recErr && recErr.code !== "PGRST116") throw new Error(recErr.message);
    if (!data || data.depot_id !== scope.depotId) notFound();
    existing = data;
  }

  const [custRes, catRes, prodRes, stockRes, priceRes] = await Promise.all([
      db
        .from("customers")
        .select("id, name, phone")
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
      db
        .from("v_product_prices")
        .select("product_id, avg_sell_paise, avg_buy_paise")
      .eq("depot_id", scope.depotId),
  ]);

  // a failed lookup and an empty master look the same in a dropdown; on an
  // entry form that silence would be read as "there are no customers"
  const loadError =
    custRes.error ?? catRes.error ?? prodRes.error ?? stockRes.error ?? priceRes.error ?? null;
  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load the entry form.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError.message}</div>
      </div>
    );
  }

  const customers = custRes.data;
  const categories = catRes.data;
  const products = prodRes.data;
  const stock = stockRes.data;
  const prices = priceRes.data;

  const stockBy: Record<number, number> = {};
  for (const s of stock ?? []) stockBy[s.product_id] = s.pieces;
  // the form re-reads stock as at the bill date anyway; this is only the
  // first paint, so add this bill's own pieces back when editing
  if (existing) {
    for (const l of existing.sales_lines ?? []) {
      stockBy[l.product_id] = (stockBy[l.product_id] ?? 0) + l.total_pieces;
    }
  }

  const sellBy = Object.fromEntries(
    (prices ?? []).map((p) => [p.product_id, p.avg_sell_paise as number | null]),
  );
  // last resort when a product has never been sold anywhere: the buy price,
  // so the box is at least in the right order of magnitude
  const buyBy = Object.fromEntries(
    (prices ?? []).map((p) => [p.product_id, p.avg_buy_paise as number | null]),
  );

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
    avgSell: sellBy[p.id] ?? null,
    avgBuy: buyBy[p.id] ?? null,
  }));

  return (
    <OutgoingForm
      depotName={scope.depotName}
      customers={customers ?? []}
      categories={categories ?? []}
      products={formProducts}
      existing={
        existing && {
          id: existing.id,
          customerId: existing.customer_id,
          billNo: existing.bill_no,
          billDate: existing.bill_date,
          note: existing.note ?? "",
          discountPct: existing.discount_pct ? String(existing.discount_pct) : "",
          lines: (existing.sales_lines ?? []).map((l) => ({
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
