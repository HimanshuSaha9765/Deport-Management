import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { getCompany } from "@/lib/company";
import { makeFY } from "@/lib/fy";
import ProductRecordClient from "./ProductRecordClient";

export const dynamic = "force-dynamic";

/**
 * The per-product movement ledger lives at /products/[id]. This page is the
 * way in: every product that exists at this depot, with its stock, band,
 * value and last movement, filterable and printable as filtered.
 */
export default async function ProductRecordPage() {
  const user = await requireUser();
  const scope = await getScope(user);
  // scope.fy is just the start YEAR; makeFY turns it into start/end/label
  const fy = makeFY(scope.fy);

  // fetchAllRows — products, stock bands, prices and last-movement rows all
  // grow; one request truncates silently at 1000 rows
  const [prods, bands, prices, lastMove, { data: depot }] = await Promise.all([
    fetchAllRows((r) => {
      const q = db
        .from("products")
        .select(
          "id, code, name, size, thickness, special_feature, finish, colour, material, is_active, categories(name)",
        )
        .order("name");
      return r ? q.range(r[0], r[1]) : q;
    }),
    fetchAllRows((r) => {
      const q = db.from("v_stock_band").select("*").eq("depot_id", scope.depotId);
      return r ? q.range(r[0], r[1]) : q;
    }),
    fetchAllRows((r) => {
      const q = db.from("v_product_prices").select("*").eq("depot_id", scope.depotId);
      return r ? q.range(r[0], r[1]) : q;
    }),
    fetchAllRows((r) => {
      const q = db.from("v_product_last_movement").select("*").eq("depot_id", scope.depotId);
      return r ? q.range(r[0], r[1]) : q;
    }),
    db.from("depots").select("name, company_name, address").eq("id", scope.depotId).single(),
  ]);

  const hide = (v: unknown) => {
    const s = String(v ?? "").trim();
    return !s || s.toUpperCase() === "SS" ? "" : s;
  };

  const bandBy = new Map((bands ?? []).map((b) => [b.product_id as number, b]));
  const priceBy = new Map((prices ?? []).map((p) => [p.product_id as number, p]));
  const moveBy = new Map((lastMove ?? []).map((m) => [m.product_id as number, m]));

  const today = new Date();

  const rows = (prods ?? []).map((p) => {
    const b = bandBy.get(p.id as number);
    const pr = priceBy.get(p.id as number);
    const lm = moveBy.get(p.id as number);
    const pieces = Number(b?.pieces ?? 0);
    const buy = Number(pr?.avg_buy_paise ?? 0);
    const last = (lm?.last_move_date as string) ?? null;

    return {
      id: p.id as number,
      name: [
        p.name,
        p.size,
        p.thickness,
        p.special_feature,
        p.finish,
        hide(p.colour),
        hide(p.material),
        p.code,
      ]
        .filter((x) => x && String(x).trim() !== "")
        .join(" "),
      category: (p.categories as unknown as { name: string } | null)?.name ?? "—",
      active: p.is_active as boolean,
      pieces,
      // same rule as the Products page: no history at this depot means no
      // band. v_stock_band hands back 'low' for a product sitting at zero
      // simply because it has never been here.
      band: b?.ever_stocked ? ((b.band as string) ?? null) : null,
      avgBuy: buy,
      avgSell: Number(pr?.avg_sell_paise ?? 0),
      value: pieces * buy,
      lastMove: last,
      idleDays: last
        ? Math.round((today.getTime() - new Date(last).getTime()) / 86400000)
        : null,
    };
  });

  return (
    <ProductRecordClient
      rows={rows}
      categories={Array.from(new Set(rows.map((r) => r.category))).sort()}
      company={await getCompany(scope.depotId)}
      depotName={scope.depotName}
      fyLabel={fy.label}
    />
  );
}
