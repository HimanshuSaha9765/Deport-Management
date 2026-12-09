import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { getScope } from "@/lib/scope";
import { getCompany } from "@/lib/company";
import { makeFY } from "@/lib/fy";
import ProductsClient from "./ProductsClient";
import { todayIST } from "@/lib/date";

export const dynamic = "force-dynamic";

export default async function ProductsPage() {
  const user = await requireUser();
  const scope = await getScope(user);

  // Stock is continuous, but it must be read AS AT the selected year.
  // Looking at FY 2025-26 must not include goods that arrived in 2026-27.
  const fy = makeFY(scope.fy);
  const today = todayIST();
  const asOf = fy.end < today ? fy.end : today;

  // fetchAllRows — products, the stock snapshot and prices all grow; one
  // request truncates silently at 1000 rows
  const [products, { data: categories }, stock, prices, company] = await Promise.all([
    fetchAllRows((r) => {
      const q = db
        .from("products")
        .select(
          "id, category_id, code, name, size, thickness, special_feature, finish, colour, material, reorder_low, reorder_enough, reorder_good, is_active, product_packings(pieces_per_box)",
        )
        .order("name");
      return r ? q.range(r[0], r[1]) : q;
    }),
    db.from("categories").select("id, name").order("name"),
    // stock is strictly per depot; a product the depot has never handled
    // simply has no row, so a new depot shows no phantom low-stock items
    fetchAllRows<{ product_id: number; pieces: number }>((r) => {
      const q = db.rpc("fn_stock_snapshot", { p_depot: scope.depotId, p_date: asOf });
      return r ? q.range(r[0], r[1]) : q;
    }),
    // average buy/sell are PER DEPOT — depot 2 may buy the same item at
    // a different rate, so a company-wide average would mislead
    fetchAllRows((r) => {
      const q = db
        .from("v_product_prices")
        .select("product_id, avg_buy_paise, avg_sell_paise")
        .eq("depot_id", scope.depotId);
      return r ? q.range(r[0], r[1]) : q;
    }),
    getCompany(scope.depotId),
  ]);

  const stockBy: Record<number, number> = {};
  const stockedHere = new Set<number>();
  for (const s of stock) {
    stockBy[s.product_id] = s.pieces;
    stockedHere.add(s.product_id);
  }

  const bandOf = (
    pieces: number,
    low: number | null,
    enough: number | null,
    good: number | null,
  ): "low" | "enough" | "good" | "bulk" | null => {
    if (low === null || enough === null || good === null) return null;
    if (pieces <= low) return "low";
    if (pieces <= enough) return "enough";
    if (pieces <= good) return "good";
    return "bulk";
  };

  const priceBy: Record<number, { buy: number | null; sell: number | null }> = {};
  for (const p of prices ?? [])
    priceBy[p.product_id] = { buy: p.avg_buy_paise, sell: p.avg_sell_paise };

  // Current stock value = today's pieces x average BUY price, which is what
  // the goods actually cost rather than what they might sell for.
  const buyBy = Object.fromEntries(
    (prices ?? []).map((p) => [p.product_id, (p.avg_buy_paise as number | null) ?? 0]),
  );
  const stockValue = Object.entries(stockBy).reduce(
    (sum, [pid, pieces]) => sum + pieces * (buyBy[Number(pid)] ?? 0),
    0,
  );

  return (
    <ProductsClient
      role={user.role}
      depotName={scope.depotName}
      fyLabel={`${scope.fy}-${String(scope.fy + 1).slice(2)}`}
      asOf={asOf}
      company={company}
      stockValue={stockValue}
      categories={categories ?? []}
      products={(products ?? []).map((p) => ({
        id: p.id,
        categoryId: p.category_id,
        code: p.code,
        name: p.name,
        size: p.size,
        thickness: p.thickness,
        specialFeature: p.special_feature,
        finish: p.finish,
        colour: p.colour,
        material: p.material,
        reorderLow: p.reorder_low,
        reorderEnough: p.reorder_enough,
        reorderGood: p.reorder_good,
        isActive: p.is_active,
        packings: (p.product_packings ?? [])
          .map((x: { pieces_per_box: number }) => x.pieces_per_box)
          .sort((a: number, b: number) => b - a),
        stock: stockBy[p.id] ?? 0,
        // A product this depot has NEVER handled has no stock level here, so
        // it has no band either. Without this it reads as 0 pieces, which is
        // "at or below the low mark", and the KPI counts items the depot has
        // never once stocked. The table already said "not stocked here" while
        // the KPI counted it -- deciding it in one place is what stops the
        // two from disagreeing.
        band: stockedHere.has(p.id as number)
          ? bandOf(
              stockBy[p.id] ?? 0,
              p.reorder_low,
              p.reorder_enough,
              p.reorder_good,
            )
          : null,
        stockedHere: stockedHere.has(p.id),
        avgBuy: priceBy[p.id]?.buy ?? null,
        avgSell: priceBy[p.id]?.sell ?? null,
      }))}
    />
  );
}
