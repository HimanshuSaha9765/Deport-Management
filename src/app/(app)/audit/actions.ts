"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin } from "@/lib/auth";
import type { ActionResult } from "@/components/ui";

/**
 * Admin-only log clearing. Deleting log rows is deliberately NOT itself
 * logged — a log that writes a row for every deleted row can never be
 * cleared. The popup confirmation in the UI is the guard.
 */
export async function deleteAuditEntriesAction(
  ids: number[],
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const clean = [...new Set(ids.filter((n) => Number.isFinite(n)))].map(
      Number,
    );
    if (clean.length === 0) return { ok: false, message: "Nothing selected." };

    const { error, count } = await db
      .from("audit_log")
      .delete({ count: "exact" })
      .in("id", clean);
    if (error) return { ok: false, message: error.message };

    revalidatePath("/audit");
    const n = count ?? clean.length;
    return {
      ok: true,
      message: `${n} audit entr${n === 1 ? "y" : "ies"} deleted.`,
    };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Could not delete.",
    };
  }
}
