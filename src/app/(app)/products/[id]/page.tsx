import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import { makeFY } from "@/lib/fy";
import { idFromSlug } from "@/lib/slug";
import { buildProductName } from "@/lib/product-name";
import ProductLedger, { type LedgerRow } from "./ProductLedger";

export const dynamic = "force-dynamic";

export default async function ProductRecordPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const { id } = await params;
  const productId = idFromSlug(id);
  if (!Number.isFinite(productId)) notFound();

  const fy = makeFY(scope.fy);

  const { data: product, error: recErr } = await db
    .from("products")
    .select(
      "id, code, name, size, thickness, special_feature, finish, colour, material, categories(name)",
    )
    .eq("id", productId)
    .single();
  if (recErr && recErr.code !== "PGRST116") throw new Error(recErr.message);
  if (!product) notFound();

  // every movement inside the selected year, with running stock computed BY DATE
  const [{ data: rows }, { data: opening }] = await Promise.all([
    db.rpc("fn_product_ledger", {
      p_product: productId,
      p_depot: scope.depotId,
      p_from: fy.start,
      p_to: fy.end,
    }),
    db.rpc("fn_product_opening", {
      p_product: productId,
      p_depot: scope.depotId,
      p_date: fy.start,
    }),
  ]);

  return (
    <ProductLedger
      productName={buildProductName({
        name: product.name,
        size: product.size,
        thickness: product.thickness,
        specialFeature: product.special_feature,
        finish: product.finish,
        colour: product.colour,
        material: product.material,
        code: product.code,
      })}
      category={(product.categories as unknown as { name: string } | null)?.name ?? "—"}
      depotName={scope.depotName}
      fyLabel={`${scope.fy}-${String(scope.fy + 1).slice(2)}`}
      openingStock={Number(opening ?? 0)}
      rows={(rows ?? []) as LedgerRow[]}
    />
  );
}
