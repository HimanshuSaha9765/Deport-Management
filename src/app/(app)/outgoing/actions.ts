"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin, assertDepotAccess, assertUser, requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { annotateLines, writeAudit, auditBlock } from "@/lib/audit";
import { formatPaise } from "@/lib/money";
import { entryDateProblem } from "@/lib/date";
import type { ActionResult } from "@/components/ui";

export type SaleLinePayload = {
  product_id: number;
  boxes: number;
  pieces_per_box: number;
  loose_pieces: number;
  cartons: number | null;
  carton_group: number | null;
  rate_paise: number;
  amount_paise: number;
};

export type SaleBillPayload = {
  id?: number;
  customer_id: number;
  bill_no: string;
  bill_date: string;
  note: string;
  /** whole-bill concession percent; fn_recompute_sales_bill turns it into paise */
  discount_pct: number;
  lines: SaleLinePayload[];
};

export async function saveSalesBillAction(payload: SaleBillPayload): Promise<ActionResult> {
  try {
    // manager may create; only admin may edit an existing bill
    const user = payload.id ? await assertAdmin() : await assertUser();
    const scope = await getScope(user);
    assertDepotAccess(user, scope.depotId);

    if (!payload.customer_id) return { ok: false, message: "Choose a customer." };
    if (!payload.bill_no.trim()) return { ok: false, message: "Bill number is required." };
    if (!payload.bill_date) return { ok: false, message: "Bill date is required." };
    const dateErr = entryDateProblem(payload.bill_date);
    if (dateErr) return { ok: false, message: dateErr };

    const lines = payload.lines.filter(
      (l) => l.product_id && l.boxes * l.pieces_per_box + l.loose_pieces > 0,
    );
    if (lines.length === 0) return { ok: false, message: "Add at least one product line." };
    if (lines.some((l) => l.rate_paise < 0 || l.amount_paise < 0))
      return { ok: false, message: "Rate and amount cannot be negative." };

    const { data, error } = await db.rpc("fn_save_sales_bill", {
      p_bill: {
        depot_id: scope.depotId,
        customer_id: payload.customer_id,
        bill_no: payload.bill_no.trim(),
        bill_date: payload.bill_date,
        note: payload.note,
        // THE WHOLE-BILL CONCESSION — without this key the SQL function reads
        // NULL and quietly stores a 0% bill (D153 root cause)
        discount_pct: payload.discount_pct,
        created_by: user.id,
      },
      p_lines: lines,
      p_bill_id: payload.id ?? null,
    });

    if (error) {
      // bill_no is unique per depot per financial year
      if (error.message.includes("sales_billno_uniq")) {
        return {
          ok: false,
          message: `Bill number ${payload.bill_no} already exists in this depot for this year.`,
        };
      }
      return { ok: false, message: error.message };
    }

    const billId = Number(data);

    // ── audit: the whole bill, every line, with product names ─────────────
    // The bill is already saved at this point — an audit hiccup must never
    // turn a successful save into an error message (the user would re-enter
    // the bill and create a duplicate).
    await auditBlock(async () => {
      const [{ data: saved }, { data: cust }] = await Promise.all([
        db
          .from("sales_bills")
          .select("bill_no, bill_date, gross_paise, due_paise, fy_start_year")
          .eq("id", billId)
          .single(),
        db.from("customers").select("name").eq("id", payload.customer_id).single(),
      ]);
      const custName = (cust?.name as string) ?? `customer #${payload.customer_id}`;
      await writeAudit({
        entity: "sales_bill",
        action: payload.id ? "update" : "create",
        actor: user.username,
        entityId: billId,
        depotId: scope.depotId,
        fy: (saved?.fy_start_year as number) ?? null,
        summary: `${payload.id ? "Updated" : "Created"} bill ${payload.bill_no.trim()} · ${custName} · ${formatPaise(
          (saved?.gross_paise as number) ?? 0,
        )} · ${lines.length} item${lines.length === 1 ? "" : "s"}`,
        details: {
          bill: {
            bill_no: payload.bill_no.trim(),
            bill_date: payload.bill_date,
            customer: custName,
            gross_paise: saved?.gross_paise ?? null,
            due_paise: saved?.due_paise ?? null,
            note: payload.note,
          },
          lines: await annotateLines(lines),
        },
      });
    });

    revalidatePath("/outgoing");
    revalidatePath("/customers");
    revalidatePath("/products");
    return { ok: true, message: payload.id ? "Bill updated." : "Bill saved.", id: Number(data) };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not save the bill." };
  }
}

export async function deleteSalesBillAction(id: number): Promise<ActionResult> {
  try {
    const user = await assertAdmin();
    const scope = await getScope(user);

    const { data: bill } = await db
      .from("sales_bills")
      .select("id, depot_id, bill_no, paid_paise, gross_paise, fy_start_year, customer_id, customers(name)")
      .eq("id", id)
      .single();
    if (!bill || bill.depot_id !== scope.depotId)
      return { ok: false, message: "Bill not found in this depot." };

    const no = (bill.bill_no as string) || String(id);

    // A bill with returns or adjustments hanging off it used to blow up with a
    // raw foreign-key error from Postgres. Those records are real entries in
    // their own right, so say plainly what has to go first instead.
    const [{ count: returns }, { count: adjusts }] = await Promise.all([
      db
        .from("sales_returns")
        .select("id", { count: "exact", head: true })
        .eq("bill_id", id),
      db
        .from("bill_adjustments")
        .select("id", { count: "exact", head: true })
        .eq("sales_bill_id", id),
    ]);

    if (returns && returns > 0)
      return {
        ok: false,
        message:
          `Bill ${no} has ${returns} return${returns === 1 ? "" : "s"} recorded against it. ` +
          `Delete the return${returns === 1 ? "" : "s"} on the Returns page first, then come ` +
          `back and delete this bill.`,
      };

    if (adjusts && adjusts > 0)
      return {
        ok: false,
        message:
          `Bill ${no} has ${adjusts} adjustment${adjusts === 1 ? "" : "s"} against it. ` +
          `Remove ${adjusts === 1 ? "it" : "them"} before deleting the bill.`,
      };

    // a bill that has money against it must be unallocated first, otherwise
    // the payment would be left pointing at nothing
    if (bill.paid_paise > 0)
      return {
        ok: false,
        message:
          `Bill ${no} already has money received against it. Delete that payment on the ` +
          `Payments page first — the bill will then be free to remove.`,
      };

    const { error } = await db.from("sales_bills").delete().eq("id", id);
    if (error)
      return {
        ok: false,
        message: error.message.includes("violates foreign key")
          ? `Bill ${no} is still referenced by another entry — a return, adjustment or ` +
            `payment. Remove that entry first.`
          : error.message,
      };

    revalidatePath("/outgoing");
    revalidatePath("/customers");
    revalidatePath("/products");
    return { ok: true, message: "Bill deleted and stock restored." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not delete." };
  }
}

/**
 * Stock as it stood on the bill date, for the active depot — same date-wise
 * rule as incoming. Selling needs it even more, because it is what tells you
 * whether the sale will push a product negative.
 */
export async function salesStockAsOfAction(
  dateISO: string,
  excludeBillId?: number,
): Promise<Record<number, number>> {
  const user = await requireUser();
  const scope = await getScope(user);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return {};

  const { data } = await db.rpc("fn_stock_snapshot", {
    p_depot: scope.depotId,
    p_date: dateISO,
  });

  const out: Record<number, number> = {};
  for (const r of (data ?? []) as unknown as { product_id: number; pieces: number }[]) {
    out[r.product_id] = r.pieces;
  }

  if (excludeBillId) {
    // this bill's own lines already pulled stock down; add them back so the
    // preview shows the position before the bill, not after it
    const { data: own } = await db
      .from("sales_lines")
      .select("product_id, total_pieces, sales_bills!inner(bill_date)")
      .eq("bill_id", excludeBillId);
    for (const l of (own ?? []) as unknown as {
      product_id: number;
      total_pieces: number;
      sales_bills: { bill_date: string } | null;
    }[]) {
      if ((l.sales_bills?.bill_date ?? "") <= dateISO) {
        out[l.product_id] = (out[l.product_id] ?? 0) + l.total_pieces;
      }
    }
  }
  return out;
}

/** Last rate this customer paid for each product, for the rate suggestion. */
export async function customerLastRatesAction(
  customerId: number,
): Promise<Record<number, number>> {
  const user = await requireUser();
  const scope = await getScope(user);
  if (!customerId) return {};

  const { data } = await db.rpc("fn_customer_last_rates", {
    p_customer: customerId,
    p_depot: scope.depotId,
  });

  const out: Record<number, number> = {};
  for (const r of (data ?? []) as unknown as { product_id: number; rate_paise: number }[]) {
    out[r.product_id] = r.rate_paise;
  }
  return out;
}
