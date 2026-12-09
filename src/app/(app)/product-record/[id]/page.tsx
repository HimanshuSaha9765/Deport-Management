import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { makeFY } from "@/lib/fy";
import { getCompany } from "@/lib/company";
import { idFromSlug } from "@/lib/slug";
import { btnGhostCls } from "@/components/ui";
import ProductHistory from "./ProductHistory";

export const dynamic = "force-dynamic";

/**
 * Every movement of one product, reached in a single step from Product Record
 * rather than Products → the product → its ledger. Same data, one hop less.
 *
 * The KPIs on top describe the FILTERED window, not just the latest row, so
 * the numbers and the list below always tell the same story.
 */
export default async function ProductRecordDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const fy = makeFY(scope.fy);

  const { id } = await params;
  const productId = idFromSlug(id);
  const sp = await searchParams;

  // stock is continuous and never resets, so the default window is the whole
  // life of the product, not this financial year
  const from = sp.from || "1900-01-01";
  const to = sp.to || "2999-12-31";

  // fetchAllRows — a busy product's ledger grows without bound; one request
  // truncates silently at 1000 rows. PostgREST slices AFTER the function has
  // computed every running stock figure, so paging cannot corrupt it.
  let loadError: string | null = null;
  const [{ data: product }, ledger, summary, company] = await Promise.all([
    db
      .from("products")
      .select("id, name, code, size, thickness, special_feature, finish, colour, material, categories(name)")
      .eq("id", productId)
      .single(),
    fetchAllRows((r) => {
      const q = db.rpc("fn_product_ledger", {
        p_product: productId,
        p_depot: scope.depotId,
        p_from: from,
        p_to: to,
      });
      return r ? q.range(r[0], r[1]) : q;
    }).catch((e: unknown) => {
      loadError = e instanceof Error ? e.message : "Could not load the ledger.";
      return [];
    }),
    db.rpc("fn_product_summary", {
      p_product: productId,
      p_depot: scope.depotId,
      p_from: from,
      p_to: to,
    }),
    getCompany(scope.depotId),
  ]);

  if (!product) {
    return (
      <div className="space-y-3">
        <Link href="/product-record" className={btnGhostCls}>
          <span className="inline-flex items-center gap-1.5">
            <ArrowLeft size={14} /> Product record
          </span>
        </Link>
        <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
          That product no longer exists.
        </div>
      </div>
    );
  }

  const err = loadError ? { message: loadError } : summary.error;
  if (err) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load this product&rsquo;s record.</strong>
        <div className="mt-1 font-mono text-[11px]">{err.message}</div>
        <div className="mt-1 text-ink-muted">Run migration 23 in Supabase.</div>
      </div>
    );
  }

  const hide = (v: unknown) => {
    const t = String(v ?? "").trim();
    return !t || t.toUpperCase() === "SS" ? "" : t;
  };

  const displayName = [
    product.name,
    product.size,
    product.thickness,
    product.special_feature,
    product.finish,
    hide(product.colour),
    hide(product.material),
    product.code,
  ]
    .filter((x) => x && String(x).trim() !== "")
    .join(" ");

  const n = (v: unknown) => Number(v ?? 0);
  const k = ((summary.data as Record<string, unknown>[] | null) ?? [])[0] ?? {};

  return (
    <ProductHistory
      product={{
        id: productId,
        name: displayName,
        category: ((product.categories as { name?: string } | null)?.name as string) ?? "",
      }}
      rows={ledger.map((m) => ({
        id: Number(m.move_id ?? 0),
        date: String(m.move_date ?? ""),
        source: String(m.source ?? ""),
        direction: String(m.direction ?? ""),
        party: String(m.party ?? ""),
        billNo: (m.bill_no as string) ?? "",
        billId: m.bill_id ? Number(m.bill_id) : null,
        boxes: m.boxes === null ? null : Number(m.boxes),
        piecesPerBox: m.pieces_per_box === null ? null : Number(m.pieces_per_box),
        loose: m.loose_pieces === null ? null : Number(m.loose_pieces),
        pieces: Number(m.pieces ?? 0),
        rate: Number(m.rate_paise ?? 0),
        running: Number(m.running_stock ?? 0),
        note: (m.note as string) ?? "",
      }))}
      kpi={{
        opening: n(k.opening_pieces),
        incoming: n(k.in_pieces),
        outgoing: n(k.out_pieces),
        returned: n(k.returned_pieces),
        damaged: n(k.damaged_pieces),
        corrected: n(k.corrected_pieces),
        closing: n(k.closing_pieces),
        inValue: n(k.in_value_paise),
        outValue: n(k.out_value_paise),
        avgBuy: n(k.avg_buy_paise),
        avgSell: n(k.avg_sell_paise),
      }}
      from={sp.from ?? ""}
      to={sp.to ?? ""}
      fyLabel={fy.label}
      company={company}
    />
  );
}
