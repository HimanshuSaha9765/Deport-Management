import { notFound } from "next/navigation";
import { db } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import ReturnForm from "./ReturnForm";

export const dynamic = "force-dynamic";

export default async function NewReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string; bill?: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const sp = await searchParams;

  const { data: customers } = await db
    .from("customers")
    .select("id, name")
    .eq("depot_id", scope.depotId)
    .eq("is_active", true)
    .order("name");

  // ── edit mode ─────────────────────────────────────────────────────────
  let existing = null;
  const editId = sp.edit ? Number(sp.edit) : 0;

  if (editId) {
    const { data: head, error: recErr } = await db
      .from("sales_returns")
      .select("id, depot_id, customer_id, bill_id, return_date, refund_paise, note")
      .eq("id", editId)
      .single();

    if (recErr && recErr.code !== "PGRST116") throw new Error(recErr.message);
    if (!head || head.depot_id !== scope.depotId) notFound();

    const { data: lines } = await db
      .from("sales_return_lines")
      .select("sales_line_id, product_id, pieces, rate_paise")
      .eq("return_id", editId);

    existing = {
      id: head.id as number,
      customerId: head.customer_id as number,
      billId: head.bill_id as number,
      returnDate: head.return_date as string,
      refundPaise: (head.refund_paise as number) ?? 0,
      note: (head.note as string) ?? "",
      lines: (lines ?? []).map((l) => ({
        salesLineId: l.sales_line_id as number,
        productId: l.product_id as number,
        pieces: l.pieces as number,
        ratePaise: l.rate_paise as number,
      })),
    };
  }

  return (
    <ReturnForm
      customers={(customers ?? []).map((c) => ({ id: c.id as number, name: c.name as string }))}
      existing={existing}
      presetBillId={sp.bill ? Number(sp.bill) : 0}
      today={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}
    />
  );
}
