"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin, assertUser, requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { annotateLines, auditBlock, writeAudit } from "@/lib/audit";
import { formatPaise, formatQty } from "@/lib/money";
import { entryDateProblem } from "@/lib/date";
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
export async function customerBillsAction(customerId: number): Promise<BillOption[]> {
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
      own.set(r.sales_line_id as number, (own.get(r.sales_line_id as number) ?? 0) + (r.pieces as number));

    for (const l of lines) {
      const back = own.get(l.sales_line_id) ?? 0;
      l.returned_pieces -= back;
      l.returnable_pieces += back;
    }
  }

  return lines;
}

/* ------------------------------------------------------------------ RETURNS */

export async function saveReturnAction(
  payload: {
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
  },
): Promise<ActionResult> {
  try {
    const user = payload.id ? await assertAdmin() : await assertUser();
    const scope = await getScope(user);

    const lines = payload.lines.filter((l) => l.pieces > 0);
    if (lines.length === 0)
      return { ok: false, message: "Pick at least one product to return." };
    const returnDateErr = entryDateProblem(payload.return_date);
    if (returnDateErr) return { ok: false, message: returnDateErr };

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

    const returnId = data as number;

    // committed — the audit section can never fail this action
    revalidatePath("/returns");
    revalidatePath("/outgoing");
    revalidatePath("/products");
    revalidatePath("/cash");

    await auditBlock(async () => {
      // ── audit: which products came back, from whom, against which bill ───
      const [{ data: saved }, { data: cust }, { data: bill }] = await Promise.all([
        db
          .from("sales_returns")
          .select("total_paise, refund_paise, advance_paise, fy_start_year")
          .eq("id", returnId)
          .single(),
        db.from("customers").select("name").eq("id", payload.customer_id).single(),
        db.from("sales_bills").select("bill_no").eq("id", payload.bill_id).single(),
      ]);
      const custName = (cust?.name as string) ?? `customer #${payload.customer_id}`;
      await writeAudit({
        entity: "return",
        action: payload.id ? "update" : "create",
        actor: user.username,
        entityId: returnId,
        depotId: scope.depotId,
        fy: (saved?.fy_start_year as number) ?? null,
        summary: `${payload.id ? "Updated" : "Recorded"} return on bill ${
          (bill?.bill_no as string) ?? `#${payload.bill_id}`
        } · ${custName} · ${formatPaise((saved?.total_paise as number) ?? 0)} · ${
          lines.length
        } product${lines.length === 1 ? "" : "s"}, refund ${formatPaise(payload.refund_paise)}`,
        details: {
          return_date: payload.return_date,
          customer: custName,
          bill_no: bill?.bill_no ?? null,
          total_paise: saved?.total_paise ?? null,
          refund_paise: payload.refund_paise,
          advance_paise: saved?.advance_paise ?? null,
          note: payload.note,
          lines: await annotateLines(payload.lines),
        },
      });
    });

    return { ok: true, message: payload.id ? "Return updated." : "Return saved.", id: returnId };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not save the return." };
  }
}

export async function deleteReturnAction(id: number): Promise<ActionResult> {
  const user = await assertAdmin();
  const scope = await getScope(user);

  const { data: row } = await db
    .from("sales_returns")
    .select("bill_id, customer_id, total_paise, refund_paise, fy_start_year, customers(name), sales_bills(bill_no)")
    .eq("id", id)
    .single();

  // lines and their stock movements cascade, so the stock unwinds itself
  const { error } = await db.from("sales_returns").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  if (row?.bill_id)
    await db.rpc("fn_recache_bill_totals", { p_bill: row.bill_id as number });

  // the deleted return's credit, and every payment advance, re-spreads over
  // the bills that just reopened
  if (row?.customer_id)
    await db.rpc("fn_reallocate_customer_credit", { p_cust: row.customer_id as number });

  const custName =
    ((row?.customers as unknown as { name: string } | null)?.name as string) ??
    `customer #${row?.customer_id ?? "?"}`;
  // the return is already deleted — an audit failure must not surface as an
  // error now that the money has already moved
  await auditBlock(async () => {
    await writeAudit({
      entity: "return",
      action: "delete",
      actor: user.username,
      entityId: id,
      depotId: scope.depotId,
      fy: (row?.fy_start_year as number) ?? null,
      summary: `Deleted return on bill ${
        ((row?.sales_bills as unknown as { bill_no: string } | null)?.bill_no as string) ??
        (row?.bill_id ? `#${row.bill_id}` : "?")
      } · ${custName} · was ${formatPaise((row?.total_paise as number) ?? 0)}`,
      details: {
        customer: custName,
        bill_no:
          ((row?.sales_bills as unknown as { bill_no: string } | null)?.bill_no as string) ?? null,
        total_paise: row?.total_paise ?? null,
        refund_paise: row?.refund_paise ?? null,
      },
    });
  });

  revalidatePath("/returns");
  revalidatePath("/outgoing");
  return { ok: true, message: "Return deleted and stock put back." };
}

/* ------------------------------------------------------------------- DAMAGE */

export async function saveDamageAction(
  payload: {
    id?: number;
    product_id: number;
    entry_date: string;
    pieces: number;
    rate_paise: string;
    reason: "damage" | "loss" | "theft" | "expiry" | "other";
    note: string;
  },
): Promise<ActionResult> {
  const user = payload.id ? await assertAdmin() : await assertUser();
  const scope = await getScope(user);

  if (!payload.product_id) return { ok: false, message: "Pick a product." };
  if (payload.pieces <= 0) return { ok: false, message: "Pieces must be more than zero." };
  if (payload.reason === "other" && !payload.note.trim())
    return { ok: false, message: "Reason 'Other' needs a note." };
  const entryDateErr = entryDateProblem(payload.entry_date);
  if (entryDateErr) return { ok: false, message: entryDateErr };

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

  const entryId = data as number;

  // ── audit: which product, how many pieces, what it cost ────────────────
  // the entry is already saved — an audit failure must not surface as an error
  await auditBlock(async () => {
    const [{ data: saved }, { data: prod }] = await Promise.all([
      db
        .from("damage_entries")
        .select("value_paise, fy_start_year")
        .eq("id", entryId)
        .single(),
      db.from("products").select("name").eq("id", payload.product_id).single(),
    ]);
    const prodName = (prod?.name as string) ?? `product #${payload.product_id}`;
    const REASONS: Record<string, string> = {
      damage: "damage",
      loss: "loss",
      theft: "theft",
      expiry: "expiry",
      other: "other",
    };
    await writeAudit({
      entity: "damage",
      action: payload.id ? "update" : "create",
      actor: user.username,
      entityId: entryId,
      depotId: scope.depotId,
      fy: (saved?.fy_start_year as number) ?? null,
      summary: `${payload.id ? "Updated" : "Recorded"} ${REASONS[payload.reason] ?? payload.reason}: ${formatQty(
        payload.pieces,
      )} pcs ${prodName} · ${formatPaise((saved?.value_paise as number) ?? 0)}`,
      details: {
        entry_date: payload.entry_date,
        product: prodName,
        pieces: payload.pieces,
        rate_paise: Number(payload.rate_paise) || 0,
        value_paise: saved?.value_paise ?? null,
        reason: payload.reason,
        note: payload.note,
      },
    });
  });

  revalidatePath("/damage");
  revalidatePath("/products");
  return { ok: true, message: payload.id ? "Entry updated." : "Entry saved.", id: entryId };
}

export async function deleteDamageAction(id: number): Promise<ActionResult> {
  const user = await assertAdmin();
  const scope = await getScope(user);

  const { data: row } = await db
    .from("damage_entries")
    .select("product_id, pieces, value_paise, reason, entry_date, fy_start_year, products(name)")
    .eq("id", id)
    .single();

  const { error } = await db.from("damage_entries").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  const prodName =
    ((row?.products as unknown as { name: string } | null)?.name as string) ??
    `product #${row?.product_id ?? "?"}`;
  // the entry is already deleted — an audit failure must not surface as an error
  await auditBlock(async () => {
    await writeAudit({
      entity: "damage",
      action: "delete",
      actor: user.username,
      entityId: id,
      depotId: scope.depotId,
      fy: (row?.fy_start_year as number) ?? null,
      summary: `Deleted ${String(row?.reason ?? "damage")} entry: ${formatQty(
        (row?.pieces as number) ?? 0,
      )} pcs ${prodName} · ${formatPaise((row?.value_paise as number) ?? 0)}`,
      details: {
        entry_date: row?.entry_date ?? null,
        product: prodName,
        pieces: row?.pieces ?? null,
        value_paise: row?.value_paise ?? null,
        reason: row?.reason ?? null,
      },
    });
  });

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
    return { ok: false, message: "Add at least one product with a non-zero change." };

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

  const pairId = data as number;

  // ── audit: which products moved, and which way ─────────────────────────
  // the correction is already saved — an audit failure must not surface as an error
  await auditBlock(async () => {
    const named = await annotateLines(payload.lines);
    await writeAudit({
      entity: "correction",
      action: payload.pairId ? "update" : "create",
      actor: user.username,
      entityId: pairId,
      depotId: scope.depotId,
      summary: `Stock correction on ${payload.correct_date}: ${named
        .map((l) => `${l.product} ${l.pieces > 0 ? "+" : ""}${l.pieces}`)
        .join(", ")}`,
      details: {
        correct_date: payload.correct_date,
        note: payload.note,
        lines: named,
      },
    });
  });

  revalidatePath("/damage");
  revalidatePath("/products");
  revalidatePath("/product-record");
  return {
    ok: true,
    message: payload.pairId ? "Correction updated." : "Stock corrected.",
    id: pairId,
  };
}

export async function deleteCorrectionAction(id: number): Promise<ActionResult> {
  const user = await assertAdmin();
  const scope = await getScope(user);

  // corrections are single rows now; a "pair" is two rows sharing pair_id
  const { data: oldRows } = await db
    .from("stock_corrections")
    .select("id, product_id, pieces, correct_date, note, fy_start_year, products(name)")
    .or(`id.eq.${id},pair_id.eq.${id}`);

  const { error } = await db.rpc("fn_delete_correction", { p_pair: id });
  if (error) return { ok: false, message: error.message };

  const rows = ((oldRows ?? []) as unknown as {
    product_id: number;
    pieces: number;
    correct_date: string;
    note: string | null;
    fy_start_year: number;
    products: { name: string }[] | null;
  }[]);
  // the correction is already deleted — an audit failure must not surface as an error
  await auditBlock(async () => {
    const named = await annotateLines(
      rows.map((r) => ({ product_id: r.product_id, pieces: r.pieces })),
    );

    await writeAudit({
      entity: "correction",
      action: "delete",
      actor: user.username,
      entityId: id,
      depotId: scope.depotId,
      fy: rows[0]?.fy_start_year ?? null,
      summary: `Deleted stock correction of ${rows[0]?.correct_date ?? "?"}: ${named
        .map((l) => `${l.product} ${l.pieces > 0 ? "+" : ""}${l.pieces}`)
        .join(", ")}`,
      details: {
        correct_date: rows[0]?.correct_date ?? null,
        note: rows[0]?.note ?? null,
        lines: named,
      },
    });
  });

  revalidatePath("/damage");
  revalidatePath("/products");
  return { ok: true, message: "Correction removed and stock put back as it was." };
}
