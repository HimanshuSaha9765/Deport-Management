"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin, assertUser, requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import type { ActionResult } from "@/components/ui";

/* ===========================================================================
   Returns, adjustments and damage are three different things and are kept
   apart on purpose (decision D10). They share this file only because they
   share the same scope + role plumbing.
   =========================================================================== */

export type BillOption = {
  id: number;
  bill_no: string;
  bill_date: string;
  gross: number;
};

export type ReturnableLine = {
  sales_line_id: number;
  product_id: number;
  product_name: string;
  rate_paise: number;
  sold_pieces: number;
  returned_pieces: number;
  adjusted_pieces: number;
  returnable_pieces: number;
};

/** Every bill this customer has, newest first — the picker on the return form. */
export async function customerBillsAction(
  customerId: number,
): Promise<BillOption[]> {
  const user = await requireUser();
  const scope = await getScope(user);
  if (!customerId) return [];

  const { data } = await db
    .from("sales_bills")
    .select("id, bill_no, bill_date, gross_paise")
    .eq("depot_id", scope.depotId)
    .eq("customer_id", customerId)
    .order("bill_date", { ascending: false })
    .order("id", { ascending: false });

  return (data ?? []).map((b) => ({
    id: b.id as number,
    bill_no: (b.bill_no as string) ?? "",
    bill_date: b.bill_date as string,
    gross: (b.gross_paise as number) ?? 0,
  }));
}

/**
 * What can still come back on a bill: sold, less what was already returned,
 * less what was adjusted away. The form caps every row at this number, so a
 * customer can never return more than they actually bought.
 */
export async function returnableLinesAction(
  billId: number,
  editingReturnId?: number,
): Promise<ReturnableLine[]> {
  const user = await requireUser();
  await getScope(user);
  if (!billId) return [];

  const { data } = await db.rpc("fn_bill_returnable", { p_bill: billId });
  const lines = (data ?? []) as ReturnableLine[];

  // When editing, this return's own pieces are already counted as returned,
  // so they would wrongly shrink the cap. Add them back.
  if (editingReturnId) {
    const { data: mine } = await db
      .from("sales_return_lines")
      .select("sales_line_id, pieces")
      .eq("return_id", editingReturnId);

    const own = new Map<number, number>();
    for (const r of mine ?? [])
      own.set(
        r.sales_line_id as number,
        (own.get(r.sales_line_id as number) ?? 0) + (r.pieces as number),
      );

    for (const l of lines) {
      const back = own.get(l.sales_line_id) ?? 0;
      l.returned_pieces -= back;
      l.returnable_pieces += back;
    }
  }

  return lines;
}

/* ------------------------------------------------------------------ RETURNS */

export async function saveReturnAction(payload: {
  id?: number;
  customer_id: number;
  bill_id: number;
  return_date: string;
  refund_paise: number;
  note: string;
  lines: {
    sales_line_id: number;
    product_id: number;
    pieces: number;
    rate_paise: number;
  }[];
}): Promise<ActionResult> {
  const user = payload.id ? await assertAdmin() : await assertUser();
  const scope = await getScope(user);

  const lines = payload.lines.filter((l) => l.pieces > 0);
  if (lines.length === 0)
    return { ok: false, message: "Pick at least one product to return." };

  const { data, error } = await db.rpc("fn_save_return", {
    p_head: {
      depot_id: scope.depotId,
      customer_id: payload.customer_id,
      bill_id: payload.bill_id,
      return_date: payload.return_date,
      refund_paise: payload.refund_paise,
      note: payload.note,
      created_by: user.id,
    },
    p_lines: lines,
    p_return_id: payload.id ?? null,
  });

  if (error) return { ok: false, message: error.message };

  revalidatePath("/returns");
  revalidatePath("/outgoing");
  revalidatePath("/products");
  revalidatePath("/cash");
  return {
    ok: true,
    message: payload.id ? "Return updated." : "Return saved.",
    id: data as number,
  };
}

export async function deleteReturnAction(id: number): Promise<ActionResult> {
  await assertAdmin();

  const { data: row } = await db
    .from("sales_returns")
    .select("bill_id")
    .eq("id", id)
    .single();

  // lines and their stock movements cascade, so the stock unwinds itself
  const { error } = await db.from("sales_returns").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  if (row?.bill_id)
    await db.rpc("fn_recache_bill_totals", { p_bill: row.bill_id as number });

  revalidatePath("/returns");
  revalidatePath("/outgoing");
  return { ok: true, message: "Return deleted and stock put back." };
}

/* ------------------------------------------------------------------- DAMAGE */

export async function saveDamageAction(payload: {
  id?: number;
  product_id: number;
  entry_date: string;
  pieces: number;
  rate_paise: string;
  reason: "damage" | "loss" | "theft" | "expiry" | "other";
  note: string;
}): Promise<ActionResult> {
  const user = payload.id ? await assertAdmin() : await assertUser();
  const scope = await getScope(user);

  if (!payload.product_id) return { ok: false, message: "Pick a product." };
  if (payload.pieces <= 0)
    return { ok: false, message: "Pieces must be more than zero." };
  if (payload.reason === "other" && !payload.note.trim())
    return { ok: false, message: "Reason 'Other' needs a note." };

  const { data, error } = await db.rpc("fn_save_damage", {
    p_head: {
      depot_id: scope.depotId,
      product_id: payload.product_id,
      entry_date: payload.entry_date,
      pieces: payload.pieces,
      rate_paise: payload.rate_paise,
      reason: payload.reason,
      note: payload.note,
      created_by: user.id,
    },
    p_damage_id: payload.id ?? null,
  });

  if (error) return { ok: false, message: error.message };

  revalidatePath("/damage");
  revalidatePath("/products");
  return {
    ok: true,
    message: payload.id ? "Entry updated." : "Entry saved.",
    id: data as number,
  };
}

export async function deleteDamageAction(id: number): Promise<ActionResult> {
  await assertAdmin();
  const { error } = await db.from("damage_entries").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/damage");
  revalidatePath("/products");
  return { ok: true, message: "Entry deleted and stock put back." };
}

/* -------------------------------------------------------- STOCK CORRECTIONS */

/**
 * The wrong item left the godown. Nothing was bought, sold, returned or
 * damaged — the shelf and the system simply disagree. One call fixes both
 * halves of a swap at once, so the record reads as the single event it was.
 */
export async function saveCorrectionAction(payload: {
  pairId?: number;
  correct_date: string;
  note: string;
  lines: { product_id: number; pieces: number }[];
}): Promise<ActionResult> {
  const user = payload.pairId ? await assertAdmin() : await assertUser();
  const scope = await getScope(user);

  const lines = payload.lines.filter((l) => l.product_id && l.pieces !== 0);
  if (lines.length === 0)
    return {
      ok: false,
      message: "Add at least one product with a non-zero change.",
    };

  const { data, error } = await db.rpc("fn_save_correction", {
    p_head: {
      depot_id: scope.depotId,
      correct_date: payload.correct_date,
      note: payload.note,
      created_by: user.id,
    },
    p_lines: lines,
    p_pair_id: payload.pairId ?? null,
  });

  if (error) return { ok: false, message: error.message };

  revalidatePath("/damage");
  revalidatePath("/products");
  revalidatePath("/product-record");
  return {
    ok: true,
    message: payload.pairId ? "Correction updated." : "Stock corrected.",
    id: data as number,
  };
}

export async function deleteCorrectionAction(
  id: number,
): Promise<ActionResult> {
  await assertAdmin();
  // one correction is one row now, so the "pair" is just itself
  const { error } = await db.rpc("fn_delete_correction", { p_pair: id });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/damage");
  revalidatePath("/products");
  return {
    ok: true,
    message: "Correction removed and stock put back as it was.",
  };
}
