import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import { printHeaderEnabled } from "@/lib/company";
import { buildProductDescription } from "@/lib/product-name";
import BulkPrint, { type PrintBill } from "@/components/BulkPrint";

export const dynamic = "force-dynamic";

export default async function OutgoingPrintPage({
  searchParams,
}: {
  searchParams: Promise<{ ids?: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const { ids } = await searchParams;

  const idList = (ids ?? "")
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);

  const [{ data: depot }, { data: bills }] = await Promise.all([
    db
      .from("depots")
      .select("name, company_name, address, phone")
      .eq("id", scope.depotId)
      .single(),
    db
      .from("sales_bills")
      .select(
        `id, depot_id, bill_no, bill_date, gross_paise, discount_pct, discount_paise,
         customers(name, phone),
         sales_lines(
           id, total_pieces, rate_paise, amount_paise,
           products(code, name, size, thickness, special_feature, finish, colour, material)
         )`,
      )
      .in("id", idList.length ? idList : [-1])
      .eq("depot_id", scope.depotId),
  ]);

  // keep the order the list sent them in, so print matches what was on screen
  const order = new Map(idList.map((id, i) => [id, i]));
  const sorted = [...(bills ?? [])].sort(
    (a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
  );

  const printBills: PrintBill[] = sorted.map((b) => {
    const sup = b.customers as unknown as { name: string; phone: string | null } | null;
    return {
      id: b.id,
      party: sup?.name ?? "—",
      partyPhone: sup?.phone ?? null,
      billNo: b.bill_no,
      billDate: b.bill_date,
      total: b.gross_paise,
      discountPct: Number(b.discount_pct) || 0,
      discountPaise: b.discount_paise ?? 0,
      lines: (b.sales_lines ?? []).map((l) => {
        const p = l.products as unknown as {
          code: string | null;
          name: string;
          size: string | null;
          thickness: string | null;
          special_feature: string | null;
          finish: string | null;
          colour: string | null;
          material: string | null;
        } | null;
        return {
          id: l.id,
          description: buildProductDescription({
            name: p?.name ?? "",
            size: p?.size ?? null,
            thickness: p?.thickness ?? null,
            specialFeature: p?.special_feature ?? null,
            finish: p?.finish ?? null,
            colour: p?.colour ?? null,
            material: p?.material ?? null,
            code: p?.code ?? null,
          }),
          pieces: l.total_pieces,
          rate: l.rate_paise,
          amount: l.amount_paise,
        };
      }),
    };
  });

  return (
    <BulkPrint
      company={{
        name: depot?.company_name || depot?.name || "",
        address: depot?.address ?? "",
        phone: depot?.phone ?? "",
        show: await printHeaderEnabled(),
      }}
      bills={printBills}
      heading="Outgoing bills"
      partyLabel="Customer"
    />
  );
}
