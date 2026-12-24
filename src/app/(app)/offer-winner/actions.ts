"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { writeAudit } from "@/lib/audit";
import type { ActionResult } from "@/components/ui";

/**
 * Offer tiers (Request 20): a tier is a RECORD now, not a per-browser
 * preference. The admin creates it with an amount and a colour; it shows for
 * everyone, on every device, until the admin removes it. Guards live here —
 * the page is admin-only anyway, but the actions carry the real check (D8).
 */

function fail(e: unknown): ActionResult {
  return { ok: false, message: e instanceof Error ? e.message : "Something went wrong." };
}

const COLOUR_IDS = ["green", "blue", "gold", "purple", "red"];

export async function saveOfferAction(input: {
  amount_paise: number;
  colour: string;
}): Promise<ActionResult> {
  try {
    const user = await assertAdmin();
    const scope = await getScope(user);
    const amount = Math.trunc(Number(input.amount_paise));
    const colour = String(input.colour);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, message: "Enter a purchase amount above zero." };
    }
    if (!COLOUR_IDS.includes(colour)) {
      return { ok: false, message: "Pick a colour for the tier." };
    }
    const { data, error } = await db
      .from("offers")
      .insert({ depot_id: scope.depotId, amount_paise: amount, colour, created_by: user.id })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    await writeAudit({
      entity: "offer",
      action: "create",
      actor: user.username,
      depotId: scope.depotId,
      entityId: Number(data?.id ?? 0),
      summary: `Offer tier created: purchases of ${amount} paise or more get the ${colour} badge`,
    });
    revalidatePath("/offer-winner");
    return { ok: true, message: "Tier saved.", id: Number(data?.id ?? 0) };
  } catch (e) {
    return fail(e);
  }
}

/** The offer period is a RECORD: one row per depot, saved for everyone. */
export async function saveOfferWindowAction(input: {
  from: string;
  to: string;
}): Promise<ActionResult> {
  try {
    const user = await assertAdmin();
    const scope = await getScope(user);
    const from = String(input.from ?? "");
    const to = String(input.to ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to))
      return { ok: false, message: "Pick both dates for the offer period." };
    if (from > to)
      return { ok: false, message: "The offer period must end on or after it starts." };
    await db.from("offer_windows").upsert(
      {
        depot_id: scope.depotId,
        date_from: from,
        date_to: to,
        updated_by: user.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "depot_id" },
    );
    await writeAudit({
      entity: "offer",
      action: "update",
      actor: user.username,
      depotId: scope.depotId,
      summary: `Offer period saved for everyone: ${from} to ${to}`,
    });
    revalidatePath("/offer-winner");
    return { ok: true, message: "Offer period saved for everyone." };
  } catch (e) {
    return fail(e);
  }
}

/** Removing the period sends the offer page back to the financial year. */
export async function clearOfferWindowAction(): Promise<ActionResult> {
  try {
    const user = await assertAdmin();
    const scope = await getScope(user);
    await db.from("offer_windows").delete().eq("depot_id", scope.depotId);
    await writeAudit({
      entity: "offer",
      action: "delete",
      actor: user.username,
      depotId: scope.depotId,
      summary: "Offer period removed — the offer page falls back to the financial year",
    });
    revalidatePath("/offer-winner");
    return { ok: true, message: "Offer period removed." };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteOfferAction(id: number): Promise<ActionResult> {
  try {
    const user = await assertAdmin();
    const scope = await getScope(user);
    const { error } = await db.from("offers").delete().eq("id", Number(id));
    if (error) throw new Error(error.message);
    await writeAudit({
      entity: "offer",
      action: "delete",
      actor: user.username,
      depotId: scope.depotId,
      entityId: Number(id),
      summary: `Offer tier removed (#${id})`,
    });
    revalidatePath("/offer-winner");
    return { ok: true, message: "Tier removed." };
  } catch (e) {
    return fail(e);
  }
}
