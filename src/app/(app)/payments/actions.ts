"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin, assertUser, requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import type { ActionResult } from "@/components/ui";

export type OpenBill = {
  bill_id: number;
  bill_no: string;
  bill_date: string;
  gross: number;
  paid: number;
  due: number;
  due_on: string;
  overdue: boolean;
};

/** Open bills for a customer, oldest first — the FIFO queue. */
export async function openBillsAction(
  customerId: number,
  editingPaymentId?: number,
): Promise<OpenBill[]> {
  const user = await requireUser();
  const scope = await getScope(user);
  if (!customerId) return [];

  const { data } = await db.rpc("fn_customer_open_bills", {
    p_customer: customerId,
    p_depot: scope.depotId,
  });
  const open = (data ?? []) as OpenBill[];

  // When editing, the bills this payment already closed have due = 0 and so
  // never come back from the query. Wind this payment's own money back out of
  // them and put them in the list, otherwise the form would look like it had
  // nothing to allocate against.
  if (editingPaymentId) {
    const { data: allocs } = await db
      .from("payment_allocations")
      .select(
        "bill_id, amount_paise, roundoff_paise, sales_bills!inner(id, bill_no, bill_date, gross_paise, paid_paise, due_paise)",
      )
      .eq("payment_id", editingPaymentId);

    for (const a of (allocs ?? []) as unknown as {
      bill_id: number;
      amount_paise: number;
      roundoff_paise: number;
      sales_bills: {
        bill_no: string;
        bill_date: string;
        gross_paise: number;
        paid_paise: number;
        due_paise: number;
      } | null;
    }[]) {
      const b = a.sales_bills;
      if (!b) continue;
      const restored = b.due_paise + a.amount_paise + a.roundoff_paise;
      const found = open.find((o) => o.bill_id === a.bill_id);
      if (found) {
        found.due = restored;
      } else {
        open.push({
          bill_id: a.bill_id,
          bill_no: b.bill_no,
          bill_date: b.bill_date,
          gross: b.gross_paise,
          paid: b.paid_paise - a.amount_paise,
          due: restored,
          due_on: b.bill_date,
          overdue: false,
        });
      }
    }
    open.sort((x, y) =>
      x.bill_date === y.bill_date
        ? x.bill_id - y.bill_id
        : x.bill_date < y.bill_date
          ? -1
          : 1,
    );
  }

  return open;
}

export type PaymentPayload = {
  id?: number;
  customer_id: number;
  pay_date: string;
  mode_id: number;
  amount_paise: number;
  roundoff_paise: number;
  strategy: "fifo" | "specific";
  bill_ids: number[];
  note: string;
};

export async function savePaymentAction(
  p: PaymentPayload,
): Promise<ActionResult> {
  try {
    const user = p.id ? await assertAdmin() : await assertUser();
    const scope = await getScope(user);

    if (!p.customer_id) return { ok: false, message: "Choose a customer." };
    if (!p.pay_date) return { ok: false, message: "Payment date is required." };
    if (!p.mode_id) return { ok: false, message: "Choose a payment mode." };
    if (p.amount_paise <= 0)
      return { ok: false, message: "Amount must be more than zero." };
    // a write-off bigger than the payment is legitimate (mostly-forgiven bill),
    // so there is nothing to block here beyond a positive amount

    const { data, error } = await db.rpc("fn_save_payment", {
      p_payment: {
        depot_id: scope.depotId,
        customer_id: p.customer_id,
        pay_date: p.pay_date,
        mode_id: p.mode_id,
        amount_paise: p.amount_paise,
        roundoff_paise: p.roundoff_paise,
        strategy: p.strategy,
        note: p.note,
        created_by: user.id,
      },
      p_bill_ids: p.strategy === "specific" ? p.bill_ids : [],
      p_payment_id: p.id ?? null,
    });

    if (error) return { ok: false, message: error.message };

    revalidatePath("/payments");
    revalidatePath("/customers");
    revalidatePath("/outgoing");
    return {
      ok: true,
      message: p.id ? "Payment updated." : "Payment saved.",
      id: Number(data),
    };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Could not save the payment.",
    };
  }
}

export async function deletePaymentAction(id: number): Promise<ActionResult> {
  try {
    const user = await assertAdmin();
    const scope = await getScope(user);

    const { data: pay } = await db
      .from("payments")
      .select("id, depot_id")
      .eq("id", id)
      .single();
    if (!pay || pay.depot_id !== scope.depotId)
      return { ok: false, message: "Payment not found in this depot." };

    // allocations cascade, which re-opens every bill this payment had closed
    const { error } = await db.from("payments").delete().eq("id", id);
    if (error) return { ok: false, message: error.message };

    revalidatePath("/payments");
    revalidatePath("/customers");
    revalidatePath("/outgoing");
    return { ok: true, message: "Payment deleted and the bills reopened." };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Could not delete.",
    };
  }
}
