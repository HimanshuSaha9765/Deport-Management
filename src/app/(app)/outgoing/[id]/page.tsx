import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import { printHeaderEnabled } from "@/lib/company";
import { idFromSlug } from "@/lib/slug";
import { buildProductDescription, buildProductName } from "@/lib/product-name";
import SalesBillView from "./SalesBillView";

export const dynamic = "force-dynamic";

export default async function OutgoingBillPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const { id } = await params;
  const billId = idFromSlug(id);
  if (!Number.isFinite(billId)) notFound();

  const { data: bill, error: recErr } = await db
    .from("sales_bills")
    .select(
      `id, depot_id, bill_no, bill_date, gross_paise, discount_pct, discount_paise, return_paise, adjust_paise,
       paid_paise, roundoff_paise, credit_paise, due_paise, settled_on, note,
       customers(name, phone),
       depots(company_name, address, phone, name),
       sales_lines(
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

  const customer = bill.customers as unknown as { name: string; phone: string | null } | null;
  const depot = bill.depots as unknown as {
    company_name: string | null;
    address: string | null;
    phone: string | null;
    name: string;
  } | null;

  // stock as it stood on the bill date, not today
  const { data: snapshot } = await db.rpc("fn_stock_snapshot", {
    p_depot: scope.depotId,
    p_date: bill.bill_date,
  });
  const stockBy = Object.fromEntries(
    ((snapshot ?? []) as unknown as { product_id: number; pieces: number }[]).map((s) => [
      s.product_id,
      s.pieces,
    ]),
  );

  // ------------------------------------------------------------------
  // Running stock, per LINE. The snapshot already contains every line of
  // this bill, so two lines of the same product would otherwise both show
  // the same end figure. Wind the whole bill back out, then replay it line
  // by line in order.
  // ------------------------------------------------------------------
  const running: Record<number, number> = { ...stockBy };
  for (const l of bill.sales_lines ?? []) {
    const pid = (l.products as unknown as { id: number } | null)?.id ?? -1;
    running[pid] = (running[pid] ?? 0) + l.total_pieces; // sale removed it
  }
  const stockAfterLine: Record<number, number> = {};
  for (const l of bill.sales_lines ?? []) {
    const pid = (l.products as unknown as { id: number } | null)?.id ?? -1;
    running[pid] = (running[pid] ?? 0) - l.total_pieces;
    stockAfterLine[l.id] = running[pid];
  }

  return (
    <SalesBillView
      role={user.role}
      bill={{
        id: bill.id,
        billNo: bill.bill_no,
        billDate: bill.bill_date,
        note: bill.note,
        customerName: customer?.name ?? "—",
        customerPhone: customer?.phone ?? null,
        gross: bill.gross_paise,
        discountPct: Number(bill.discount_pct) || 0,
        discountPaise: bill.discount_paise ?? 0,
        returned: bill.return_paise,
        adjusted: bill.adjust_paise,
        paid: bill.paid_paise,
        credit: bill.credit_paise ?? 0,
        roundoff: bill.roundoff_paise,
        due: bill.due_paise,
        settledOn: bill.settled_on,
        companyName: depot?.company_name || depot?.name || "",
        showCompany: await printHeaderEnabled(),
        companyAddress: depot?.address ?? "",
        companyPhone: depot?.phone ?? "",
      }}
      lines={(bill.sales_lines ?? []).map((l, i) => {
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
        } | null;
        const fields = {
          name: p?.name ?? "",
          size: p?.size ?? null,
          thickness: p?.thickness ?? null,
          specialFeature: p?.special_feature ?? null,
          finish: p?.finish ?? null,
          colour: p?.colour ?? null,
          material: p?.material ?? null,
          code: p?.code ?? null,
        };
        return {
          id: l.id,
          sr: i + 1,
          product: buildProductName(fields),
          description: buildProductDescription(fields),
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
