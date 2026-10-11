"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin, assertUser, requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { writeAudit } from "@/lib/audit";
import { formatPaise } from "@/lib/money";
import type { ActionResult } from "@/components/ui";

export type OpenPurchaseBill = {
  bill_id: number;
  bill_no: string;
  bill_date: string;
  gross: number;
  paid: number;
  due: number;
};

/** Unpaid purchase bills, oldest first — the FIFO queue for a supplier. */
export async function supplierOpenBillsAction(
  supplierId: number,
  editingPaymentId?: number,
): Promise<OpenPurchaseBill[]> {
  const user = await requireUser();
  const scope = await getScope(user);
  if (!supplierId) return [];

  const { data } = await db.rpc("fn_supplier_open_bills", {
    p_supplier: supplierId,
    p_depot: scope.depotId,
  });
  const open = (data ?? []) as OpenPurchaseBill[];

  // Same trap as customer payments: bills this payment already closed have
  // due = 0 and vanish. Put this payment's own money back so they reappear.
  if (editingPaymentId) {
    const { data: allocs } = await db
      .from("supplier_payment_allocations")
      .select("bill_id, amount_paise, roundoff_paise")
      .eq("payment_id", editingPaymentId);

    for (const a of allocs ?? []) {
      const back = (a.amount_paise as number) + -(a.roundoff_paise as number);
      const found = open.find((b) => b.bill_id === a.bill_id);
      if (found) {
        found.due += back;
        found.paid -= back;
      } else {
        const { data: bill } = await db
          .from("purchase_bills")
          .select(
            "id, supplier_bill_no, arrival_date, total_paise, adjust_paise",
          )
          .eq("id", a.bill_id as number)
          .single();
        if (bill)
          open.push({
            bill_id: bill.id as number,
            bill_no: (bill.supplier_bill_no as string) || String(bill.id),
            bill_date: bill.arrival_date as string,
            gross:
              (bill.total_paise as number) -
              ((bill.adjust_paise as number) ?? 0),
            paid: 0,
            due: back,
          });
      }
    }
    open.sort(
      (a, b) => a.bill_date.localeCompare(b.bill_date) || a.bill_id - b.bill_id,
    );
  }

  return open;
}

export async function saveSupplierPaymentAction(payload: {
  id?: number;
  supplier_id: number;
  pay_date: string;
  mode_id: number | null;
  amount_paise: number;
  roundoff_paise: number;
  note: string;
  bill_ids: number[];
  /** 'owner' = settled personally by the owner; depot cash must not move. */
  paid_by: "depot" | "owner";
}): Promise<ActionResult> {
  const user = payload.id ? await assertAdmin() : await assertUser();
  const scope = await getScope(user);

  if (!payload.supplier_id) return { ok: false, message: "Pick a supplier." };
  if (payload.amount_paise <= 0)
    return { ok: false, message: "Amount must be more than zero." };
  if (payload.roundoff_paise > 0)
    return {
      ok: false,
      message:
        "A supplier round-off can only be a compromise — use a negative number.",
    };

  const { data, error } = await db.rpc("fn_save_supplier_payment", {
    p_head: {
      depot_id: scope.depotId,
      supplier_id: payload.supplier_id,
      pay_date: payload.pay_date,
      mode_id: payload.mode_id ? String(payload.mode_id) : "",
      amount_paise: payload.amount_paise,
      roundoff_paise: payload.roundoff_paise,
      note: payload.note,
      paid_by: payload.paid_by === "owner" ? "owner" : "depot",
      created_by: user.id,
    },
    p_bill_ids: payload.bill_ids,
    p_payment_id: payload.id ?? null,
  });

  if (error) return { ok: false, message: error.message };

  revalidatePath("/supplier-payments");
  revalidatePath("/suppliers");
  revalidatePath("/cash");
  revalidatePath("/");
  return {
    ok: true,
    message: payload.id ? "Payment updated." : "Payment recorded.",
    id: data as number,
  };
}

export async function deleteSupplierPaymentAction(
  id: number,
): Promise<ActionResult> {
  await assertAdmin();
  const { error } = await db.rpc("fn_delete_supplier_payment", { p_id: id });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/supplier-payments");
  revalidatePath("/cash");
  revalidatePath("/");
  return { ok: true, message: "Payment deleted and the bills re-opened." };
}
