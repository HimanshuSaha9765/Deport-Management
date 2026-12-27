"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin, assertUser, requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { writeAudit, auditBlock } from "@/lib/audit";
import { formatPaise } from "@/lib/money";
import { entryDateProblem } from "@/lib/date";
import type { ActionResult } from "@/components/ui";

export type OpenBill = {
  bill_id: number;
  bill_no: string;
  bill_date: string;
  gross: number;
  /** gross − discount − returns − adjustments */
  net: number;
  discountPct: number;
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

  const { data, error: openErr } = await db.rpc("fn_customer_open_bills", {
    p_customer: customerId,
    p_depot: scope.depotId,
  });
  if (openErr) throw new Error(openErr.message);
  // EXPLICIT mapping — the RPC returns snake_case (discount_pct) while the
  // form reads camelCase (discountPct). A blind cast leaves the % undefined
  // and the chip would silently never render (the D153 lesson: read every
  // wire, never trust a cast).
  const open = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    bill_id: Number(r.bill_id),
    bill_no: String(r.bill_no ?? ""),
    bill_date: String(r.bill_date ?? ""),
    gross: Number(r.gross ?? 0),
    net: Number(r.net ?? 0),
    discountPct: Number(r.discount_pct ?? 0),
    paid: Number(r.paid ?? 0),
    due: Number(r.due ?? 0),
    due_on: String(r.due_on ?? ""),
    overdue: Boolean(r.overdue),
  }));

  // When editing, the bills this payment already closed have due = 0 and so
  // never come back from the query. Wind this payment's own money back out of
  // them and put them in the list, otherwise the form would look like it had
  // nothing to allocate against.
  if (editingPaymentId) {
    const { data: allocs } = await db
      .from("payment_allocations")
      .select(
        "bill_id, amount_paise, roundoff_paise, sales_bills!inner(id, bill_no, bill_date, gross_paise, discount_paise, paid_paise, due_paise)",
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
        discount_paise: number;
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
          net: b.gross_paise - b.discount_paise,
          discountPct: b.gross_paise > 0
            ? Math.round((b.discount_paise / b.gross_paise) * 100)
            : 0,
          paid: b.paid_paise - a.amount_paise,
          due: restored,
          due_on: b.bill_date,
          overdue: false,
        });
      }
    }
    open.sort((x, y) => (x.bill_date === y.bill_date ? x.bill_id - y.bill_id : x.bill_date < y.bill_date ? -1 : 1));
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

export async function savePaymentAction(p: PaymentPayload): Promise<ActionResult> {
  try {
    const user = p.id ? await assertAdmin() : await assertUser();
    const scope = await getScope(user);

    if (!p.customer_id) return { ok: false, message: "Choose a customer." };
    if (!p.pay_date) return { ok: false, message: "Payment date is required." };
    const dateErr = entryDateProblem(p.pay_date);
    if (dateErr) return { ok: false, message: dateErr };
    if (!p.mode_id) return { ok: false, message: "Choose a payment mode." };
    if (p.amount_paise <= 0) return { ok: false, message: "Amount must be more than zero." };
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

    const paymentId = Number(data);

    // ── audit: to whom, how much, which mode, what it settled ─────────────
    // The payment is already saved — an audit hiccup must never turn a
    // successful save into an error message.
    await auditBlock(async () => {
      const [{ data: saved }, { data: cust }, { data: mode }] = await Promise.all([
        db
          .from("payments")
          .select("advance_paise, fy_start_year")
          .eq("id", paymentId)
          .single(),
        db.from("customers").select("name").eq("id", p.customer_id).single(),
        db.from("payment_modes").select("name").eq("id", p.mode_id).single(),
      ]);
      const custName = (cust?.name as string) ?? `customer #${p.customer_id}`;
      const adv = (saved?.advance_paise as number) ?? 0;
      await writeAudit({
        entity: "payment",
        action: p.id ? "update" : "create",
        actor: user.username,
        entityId: paymentId,
        depotId: scope.depotId,
        fy: (saved?.fy_start_year as number) ?? null,
        summary: `Received ${formatPaise(p.amount_paise)} from ${custName} · ${
          (mode?.name as string) ?? "payment"
        }${adv > 0 ? ` · ${formatPaise(adv)} held as advance` : ""}`,
        details: {
          pay_date: p.pay_date,
          customer: custName,
          mode: mode?.name ?? null,
          amount_paise: p.amount_paise,
          roundoff_paise: p.roundoff_paise,
          advance_paise: adv,
          bills_chosen: p.strategy === "specific" ? p.bill_ids : "fifo (oldest first)",
          note: p.note,
        },
      });
    });

    revalidatePath("/payments");
    revalidatePath("/customers");
    revalidatePath("/outgoing");
    return { ok: true, message: p.id ? "Payment updated." : "Payment saved.", id: Number(data) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not save the payment." };
  }
}

export async function deletePaymentAction(id: number): Promise<ActionResult> {
  try {
    const user = await assertAdmin();
    const scope = await getScope(user);

    const { data: pay } = await db
      .from("payments")
      .select("id, depot_id, customer_id, pay_date, amount_paise, roundoff_paise, advance_paise, customers(name), payment_modes(name)")
      .eq("id", id)
      .single();
    if (!pay || pay.depot_id !== scope.depotId)
      return { ok: false, message: "Payment not found in this depot." };

    // allocations cascade, which re-opens every bill this payment had closed
    const { error } = await db.from("payments").delete().eq("id", id);
    if (error) return { ok: false, message: error.message };

    // the money this payment was holding re-spreads across the customer's
    // remaining bills (or sits as advance on another payment) instead of
    // silently vanishing with the deleted row
    await db.rpc("fn_reallocate_customer_credit", { p_cust: pay.customer_id as number });

    const custName =
      ((pay.customers as unknown as { name: string } | null)?.name as string) ??
      `customer #${pay.customer_id}`;
    // the payment is already deleted and credit re-spread — an audit failure
    // must not surface as an error now that the money has already moved
    await auditBlock(async () => {
      await writeAudit({
        entity: "payment",
        action: "delete",
        actor: user.username,
        entityId: id,
        depotId: scope.depotId,
        summary: `Deleted payment of ${formatPaise((pay.amount_paise as number) ?? 0)} from ${custName}`,
        details: {
          pay_date: pay.pay_date,
          customer: custName,
          mode:
            ((pay.payment_modes as unknown as { name: string } | null)?.name as string) ?? null,
          amount_paise: pay.amount_paise,
          roundoff_paise: pay.roundoff_paise,
          advance_paise: pay.advance_paise,
        },
      });
    });

    revalidatePath("/payments");
    revalidatePath("/customers");
    revalidatePath("/outgoing");
    return { ok: true, message: "Payment deleted and the bills reopened." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not delete." };
  }
}
