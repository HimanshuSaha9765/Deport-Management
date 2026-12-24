import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import { printHeaderEnabled } from "@/lib/company";
import { idFromSlug } from "@/lib/slug";
import { buildProductDescription, buildProductName } from "@/lib/product-name";
import BillView from "./BillView";

export const dynamic = "force-dynamic";

export default async function IncomingBillPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const { id } = await params;
  // URL looks like 1-vikas-traders-2026-04-12; only the leading id is parsed.
  const billId = idFromSlug(id);
  if (!Number.isFinite(billId)) notFound();

  const { data: bill, error: recErr } = await db
    .from("purchase_bills")
    .select(
      `id, depot_id, supplier_bill_no, dispatch_date, arrival_date, total_paise, note,
       suppliers(name, phone, kind),
       depots(company_name, address, phone, name),
       purchase_lines(
         id, boxes, pieces_per_box, loose_pieces, cartons, carton_group, total_pieces,
         rate_paise, amount_paise,
         products(id, code, name, size, thickness, special_feature, finish, colour, material,
                  categories(name))
       )`,
    )
    .eq("id", billId)
    .single();

  if (recErr && recErr.code !== "PGRST116") throw new Error(recErr.message);
  if (!bill || bill.depot_id !== scope.depotId) notFound();

  // Stock AS IT STOOD on this bill's arrival date — not today's figure.
  // Showing today's stock on every old bill would be meaningless.
  const { data: snapshot } = await db.rpc("fn_stock_snapshot", {
    p_depot: scope.depotId,
    p_date: bill.arrival_date,
  });
  const stockBy = Object.fromEntries(
    ((snapshot ?? []) as unknown as { product_id: number; pieces: number }[]).map((s) => [
      s.product_id,
      s.pieces,
    ]),
  );

  const depot = bill.depots as unknown as {
    company_name: string;
    address: string | null;
    phone: string | null;
    name: string;
  } | null;
  const supplier = bill.suppliers as unknown as {
    name: string;
    phone: string | null;
    kind: string;
  } | null;

  // Same per-line replay as the sales bill: the snapshot holds the whole
  // bill, so two lines of one product must not both report the end figure.
  const running: Record<number, number> = { ...stockBy };
  for (const l of bill.purchase_lines ?? []) {
    const pid = (l.products as unknown as { id: number } | null)?.id ?? -1;
    running[pid] = (running[pid] ?? 0) - l.total_pieces; // purchase added it
  }
  const stockAfterLine: Record<number, number> = {};
  for (const l of bill.purchase_lines ?? []) {
    const pid = (l.products as unknown as { id: number } | null)?.id ?? -1;
    running[pid] = (running[pid] ?? 0) + l.total_pieces;
    stockAfterLine[l.id] = running[pid];
  }

  return (
    <BillView
      role={user.role}
      bill={{
        id: bill.id,
        billNo: bill.supplier_bill_no,
        dispatchDate: bill.dispatch_date,
        arrivalDate: bill.arrival_date,
        total: bill.total_paise,
        note: bill.note,
        supplierName: supplier?.name ?? "—",
        isOwn: supplier?.kind === "own",
        supplierPhone: supplier?.phone ?? null,
        companyName: depot?.company_name ?? "",
        showCompany: await printHeaderEnabled(),
        companyAddress: depot?.address ?? "",
        companyPhone: depot?.phone ?? "",
        depotName: depot?.name ?? "",
      }}
      lines={(bill.purchase_lines ?? []).map((l) => {
        const p = l.products as unknown as {
          id: number;
          code: string | null;
          name: string;
          size: string | null;
          thickness: string | null;
          special_feature: string | null;
          finish: string | null;
          colour: string | null;
          material: string | null;
          categories: { name: string } | null;
        } | null;
        const attrs = {
          name: p?.name ?? "",
          size: p?.size,
          thickness: p?.thickness,
          specialFeature: p?.special_feature,
          finish: p?.finish,
          colour: p?.colour,
          material: p?.material,
          code: p?.code,
        };
        return {
          id: l.id,
          category: p?.categories?.name ?? "",
          fullName: buildProductName(attrs),
          description: buildProductDescription(attrs),
          boxes: l.boxes,
          piecesPerBox: l.pieces_per_box,
          cartons: l.cartons,
          cartonGroup: l.carton_group,
          loose: l.loose_pieces,
          pieces: l.total_pieces,
          rate: l.rate_paise,
          amount: l.amount_paise,
          stockAfter: stockAfterLine[l.id] ?? 0,
        };
      })}
    />
  );
}
