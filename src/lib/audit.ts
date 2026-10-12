import "server-only";
import { db } from "@/lib/supabase/admin";
import { buildProductName } from "@/lib/product-name";

/**
 * The audit trail, written from the app.
 *
 * WHY NOT TRIGGERS: the database connects with one service role, so a trigger
 * has no idea WHICH human pressed the button. Every server action here knows
 * the username, the depot scope and the full payload (bill lines with product
 * names, owner-paid switches) — which is exactly what the log must carry.
 *
 * FAIL-OPEN ON PURPOSE: the log is written AFTER the business change has
 * committed. If the audit insert itself fails, the payment that DID reach the
 * database must not be reported to the user as a failure — that would invite
 * double entry. It is logged to the console instead, so a broken log table
 * shows up in Vercel logs rather than in the shop's workflow.
 */
export type AuditInput = {
  /** sales_bill | purchase_bill | payment | supplier_payment | expense |
   *  return | damage | correction | customer | supplier | auth */
  entity: string;
  action:
    | "create"
    | "update"
    | "delete"
    | "login"
    | "logout"
    | "logout_idle"
    | "login_failed";
  summary: string;
  actor?: string | null;
  entityId?: number | null;
  depotId?: number | null;
  fy?: number | null;
  details?: unknown;
};

export async function writeAudit(input: AuditInput): Promise<void> {
  try {
    const { error } = await db.from("audit_log").insert({
      entity: input.entity,
      entity_id: input.entityId ?? null,
      action: input.action,
      actor: input.actor ?? null,
      depot_id: input.depotId ?? null,
      fy_start_year: input.fy ?? null,
      summary: input.summary,
      details: (input.details ?? null) as never,
    });
    if (error) console.error("[audit] insert failed:", error.message);
  } catch (e) {
    console.error("[audit] insert threw:", e);
  }
}

/**
 * Runs a whole audit section — the prefetch queries AND the write — without
 * ever letting a failure escape.
 *
 * WHY THIS EXISTS: the audit section runs AFTER the business change has
 * committed. If anything in it throws (a network blip is enough), the server
 * action dies after the fact, the client never hears "success", the page
 * never refreshes — and the user, seeing nothing happen, enters the bill or
 * expense AGAIN. The log is important; a doubled expense is worse. Whatever
 * happens in here ends up in the server logs, never in the user's way.
 */
export async function auditBlock(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    console.error("[audit] section failed (business change already saved):", e);
  }
}

/** Full display name of one product, the way the app shows it everywhere. */
type ProductAttrs = {
  id: number;
  name: string;
  size: string | null;
  thickness: string | null;
  special_feature: string | null;
  finish: string | null;
  colour: string | null;
  material: string | null;
  code: string | null;
};

export async function productNames(
  ids: number[],
): Promise<Record<number, string>> {
  const unique = [...new Set(ids)].filter((n) => Number.isFinite(n));
  if (unique.length === 0) return {};
  const { data, error } = await db
    .from("products")
    .select(
      "id, name, size, thickness, special_feature, finish, colour, material, code",
    )
    .in("id", unique);
  const out: Record<number, string> = {};
  if (error) return out;
  for (const p of (data ?? []) as unknown as ProductAttrs[]) {
    out[p.id] =
      buildProductName({
        name: p.name,
        size: p.size,
        thickness: p.thickness,
        specialFeature: p.special_feature,
        finish: p.finish,
        colour: p.colour,
        material: p.material,
        code: p.code,
      }) || p.name;
  }
  return out;
}

/** Lines annotated with product names, ready for the details JSON. */
export async function annotateLines<T extends { product_id: number }>(
  lines: T[],
): Promise<(T & { product?: string })[]> {
  const names = await productNames(lines.map((l) => l.product_id));
  return lines.map((l) => ({
    ...l,
    product: names[l.product_id] ?? `#${l.product_id}`,
  }));
}
