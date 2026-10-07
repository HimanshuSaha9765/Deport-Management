"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import {
  assertAdmin,
  assertDepotAccess,
  assertUser,
  requireUser,
} from "@/lib/auth";
import { getScope } from "@/lib/scope";
import type { ActionResult } from "@/components/ui";

export type LinePayload = {
  product_id: number;
  boxes: number;
  pieces_per_box: number;
  loose_pieces: number;
  cartons: number | null;
  carton_group: number | null;
  rate_paise: number;
  amount_paise: number;
};

export type BillPayload = {
  id?: number;
  supplier_id: number;
  supplier_bill_no: string;
  dispatch_date: string;
  arrival_date: string;
  note: string;
  lines: LinePayload[];
};

function fail(e: unknown): ActionResult {
  return {
    ok: false,
    message: e instanceof Error ? e.message : "Something went wrong.",
  };
}

/**
 * Saves the header, every line and every stock movement in ONE database call,
 * inside one transaction (see fn_save_purchase_bill). Built for bills with
 * thousands of lines.
 */
export async function savePurchaseBillAction(
  payload: BillPayload,
): Promise<ActionResult & { billId?: number }> {
  try {
    const user = payload.id ? await assertAdmin() : await assertUser();
    const scope = await getScope(user);
    assertDepotAccess(user, scope.depotId);

    if (!payload.supplier_id)
      throw new Error("Choose a supplier or transport.");
    if (!payload.arrival_date) throw new Error("Arrival date is required.");
    if (payload.dispatch_date && payload.dispatch_date > payload.arrival_date) {
      throw new Error("Arrival date cannot be before the dispatch date.");
    }

    const lines = payload.lines.filter(
      (l) => l.product_id && l.boxes * l.pieces_per_box + l.loose_pieces > 0,
    );
    if (lines.length === 0)
      throw new Error("Add at least one product line with a quantity.");

    const bad = lines.find((l) => l.rate_paise < 0 || l.amount_paise < 0);
    if (bad) throw new Error("Rate and amount cannot be negative.");

    const { data, error } = await db.rpc("fn_save_purchase_bill", {
      p_bill: {
        depot_id: scope.depotId,
        supplier_id: payload.supplier_id,
        supplier_bill_no: payload.supplier_bill_no,
        dispatch_date: payload.dispatch_date,
        arrival_date: payload.arrival_date,
        note: payload.note,
        created_by: user.id,
      },
      p_lines: lines,
      p_bill_id: payload.id ?? null,
    });
    if (error) throw new Error(error.message);

    revalidatePath("/incoming");
    revalidatePath("/products");
    return {
      ok: true,
      message: payload.id ? "Purchase bill updated." : "Purchase bill saved.",
      billId: data as number,
    };
  } catch (e) {
    return fail(e);
  }
}

export async function deletePurchaseBillAction(
  fd: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const id = Number(fd.get("id"));
    // lines and their stock movements go with it, by cascade
    const { error } = await db.from("purchase_bills").delete().eq("id", id);
    if (error) throw new Error(error.message);

    revalidatePath("/incoming");
    revalidatePath("/products");
    return { ok: true, message: "Purchase bill deleted and stock reversed." };
  } catch (e) {
    return fail(e);
  }
}

/** Current stock of one product at the active depot — for the live hint. */
export async function getStockAction(productId: number): Promise<number> {
  const user = await assertUser();
  const scope = await getScope(user);
  const { data } = await db
    .from("product_stock")
    .select("pieces")
    .eq("product_id", productId)
    .eq("depot_id", scope.depotId)
    .maybeSingle();
  return data?.pieces ?? 0;
}

/**
 * Stock for every product AS IT STOOD on a given date, for the active depot.
 *
 * The entry form calls this whenever the arrival date changes. Stock must be
 * read by DATE, not by entry order: if today's stock is 350 and you then
 * back-date a bill to the 2nd, the form has to show the position on the 2nd
 * (150 -> 250), not today's running figure (350 -> 450).
 *
 * `excludeBillId` is passed while editing so the bill's own quantities — which
 * are already inside the figures above — are not counted twice.
 */
export async function stockAsOfAction(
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
  for (const r of (data ?? []) as unknown as {
    product_id: number;
    pieces: number;
  }[]) {
    out[r.product_id] = r.pieces;
  }

  if (excludeBillId) {
    const { data: own } = await db
      .from("purchase_lines")
      .select("product_id, total_pieces, purchase_bills!inner(arrival_date)")
      .eq("bill_id", excludeBillId);
    for (const l of (own ?? []) as unknown as {
      product_id: number;
      total_pieces: number;
      purchase_bills: { arrival_date: string } | null;
    }[]) {
      // only subtract if this bill is actually inside the snapshot window
      if ((l.purchase_bills?.arrival_date ?? "") <= dateISO) {
        out[l.product_id] = (out[l.product_id] ?? 0) - l.total_pieces;
      }
    }
  }
  return out;
}
