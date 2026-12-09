import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { makeFY } from "@/lib/fy";
import DamageClient from "./DamageClient";

export const dynamic = "force-dynamic";

export default async function DamagePage() {
  const user = await requireUser();
  const scope = await getScope(user);
  // scope.fy is just the start YEAR; makeFY turns it into start/end/label
  const fy = makeFY(scope.fy);

  // fetchAllRows — damage entries, corrections and the product picker all
  // grow; one request truncates silently at 1000 rows
  let loadError: string | null = null;
  const data = await fetchAllRows((r) => {
    const q = db
      .from("v_damage_list")
      .select("*")
      .eq("depot_id", scope.depotId)
      .gte("entry_date", fy.start)
      .lte("entry_date", fy.end)
      .order("entry_date", { ascending: false })
      .order("id", { ascending: false });
    return r ? q.range(r[0], r[1]) : q;
  }).catch((e: unknown) => {
    loadError = e instanceof Error ? e.message : "Could not load this page.";
    return [];
  });

  const corrections = await fetchAllRows((r) => {
    const q = db
      .from("v_correction_list")
      .select("*")
      .eq("depot_id", scope.depotId)
      .gte("correct_date", fy.start)
      .lte("correct_date", fy.end)
      .order("correct_date", { ascending: false })
      .order("id", { ascending: false });
    return r ? q.range(r[0], r[1]) : q;
  });

  // product picker — everything, since damage can hit anything in the godown
  const prods = await fetchAllRows((r) => {
    const q = db
      .from("products")
      .select(
        "id, name, size, thickness, special_feature, finish, colour, material, code, category_id, categories(name)",
      )
      .eq("is_active", true)
      .order("name");
    return r ? q.range(r[0], r[1]) : q;
  });

  const hide = (v: string | null) =>
    !v || v.trim() === "" || v.trim().toUpperCase() === "SS" ? "" : v.trim();

  // the picker carries its category, so both forms can narrow the long list
  // down to one category before the user ever opens the product dropdown
  const products = (prods ?? []).map((p) => ({
    id: p.id as number,
    category: ((p.categories as { name?: string } | null)?.name as string) ?? "",
    name: [
      p.name,
      p.size,
      p.thickness,
      p.special_feature,
      p.finish,
      hide(p.colour as string | null),
      hide(p.material as string | null),
      p.code,
    ]
      .filter((x) => x && String(x).trim() !== "")
      .join(" "),
  }));

  const rows = (data ?? []).map((d) => ({
    id: d.id as number,
    entryDate: d.entry_date as string,
    productId: d.product_id as number,
    product: (d.product_name as string) ?? "",
    category: (d.category_name as string) ?? "",
    pieces: (d.pieces as number) ?? 0,
    value: (d.value_paise as number) ?? 0,
    reason: d.reason as string,
    note: (d.note as string) ?? "",
  }));

  // every category that has a product, not only those that have been damaged
  const categories = Array.from(
    new Set([
      ...products.map((p) => p.category),
      ...rows.map((r) => r.category),
    ].filter(Boolean)),
  ).sort();

  // A missing view or function used to come back as an empty list, which
  // looked exactly like "no entries yet". Say so instead.
  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load this page.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError}</div>
        <div className="mt-1 text-ink-muted">
          If this mentions a missing relation, run the latest SQL migration in Supabase.
        </div>
      </div>
    );
  }

  return (
    <DamageClient
      rows={rows}
      products={products}
      categories={categories}
      corrections={(corrections ?? []).map((c) => ({
        id: Number(c.id ?? 0),
        date: c.correct_date as string,
        productId: Number(c.product_id ?? 0),
        product: (c.product_name as string) ?? "",
        category: (c.category_name as string) ?? "",
        pieces: Number(c.pieces ?? 0),
        direction: (c.direction as string) ?? "in",
        note: (c.note as string) ?? "",
      }))}
      isAdmin={user.role === "admin"}
      fyLabel={fy.label}
      today={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}
    />
  );
}
