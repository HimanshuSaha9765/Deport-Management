"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin, assertDepotAccess, assertUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { toPaise, formatPaise } from "@/lib/money";
import { writeAudit, auditBlock } from "@/lib/audit";
import type { ActionResult } from "@/components/ui";

function fail(e: unknown): ActionResult {
  return {
    ok: false,
    message: e instanceof Error ? e.message : "Something went wrong.",
  };
}

export async function saveSupplierAction(fd: FormData): Promise<ActionResult> {
  try {
    const id = String(fd.get("id") ?? "");
    const user = id ? await assertAdmin() : await assertUser();
    const scope = await getScope(user);
    assertDepotAccess(user, scope.depotId);

    const name = String(fd.get("name") ?? "").trim();
    if (!name) throw new Error("Supplier or transport name is required.");

    const kind = String(fd.get("kind") ?? "external");
    if (kind !== "own" && kind !== "external")
      throw new Error("Invalid source type.");

    const row = {
      name,
      kind,
      phone: String(fd.get("phone") ?? "").trim() || null,
      // your own factory never carries a payable
      opening_payable:
        kind === "own"
          ? 0
          : toPaise(String(fd.get("opening_payable") ?? "0") || "0"),
    };

    let supplierId = Number(id);
    if (id) {
      const { error } = await db
        .from("suppliers")
        .update(row)
        .eq("id", Number(id));
      if (error) {
        throw new Error(
          error.message.includes("suppliers_identity_uniq") ||
            error.message.includes("suppliers_depot_name_uniq")
            ? "This depot already has a supplier with that exact name, phone and type. Change the type — supplier or transport, own or external — or the phone, and it will save."
            : error.message,
        );
      }
    } else {
      const { data: created, error } = await db
        .from("suppliers")
        .insert({ ...row, depot_id: scope.depotId })
        .select("id")
        .single();
      if (error) {
        throw new Error(
          error.message.includes("suppliers_identity_uniq") ||
            error.message.includes("suppliers_depot_name_uniq")
            ? "This depot already has a supplier with that exact name, phone and type. Change the type — supplier or transport, own or external — or the phone, and it will save."
            : error.message,
        );
      }
      supplierId = Number(created?.id ?? 0);
    }

    // the supplier is already saved — an audit failure must not turn a
    // successful save into an error message
    await auditBlock(async () => {
      await writeAudit({
        entity: "supplier",
        action: id ? "update" : "create",
        actor: user.username,
        entityId: supplierId,
        depotId: scope.depotId,
        summary: `${id ? "Updated" : "Created"} ${kind === "own" ? "own firm" : "supplier/transport"} "${name}"${
          row.opening_payable
            ? ` · opening payable ${formatPaise(row.opening_payable)}`
            : ""
        }`,
        details: {
          name,
          kind,
          phone: row.phone,
          opening_payable_paise: row.opening_payable,
        },
      });
    });

    revalidatePath("/suppliers");
    return {
      ok: true,
      message: id ? "Supplier updated." : "Supplier created.",
    };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteSupplierAction(
  fd: FormData,
): Promise<ActionResult> {
  try {
    const user = await assertAdmin();
    const id = Number(fd.get("id"));

    const { count } = await db
      .from("purchase_bills")
      .select("id", { count: "exact", head: true })
      .eq("supplier_id", id);
    if ((count ?? 0) > 0) {
      throw new Error(
        "This supplier has purchase bills, so they cannot be deleted. Mark inactive instead.",
      );
    }

    const { data: gone } = await db
      .from("suppliers")
      .select("name, kind, phone")
      .eq("id", id)
      .single();

    const { error } = await db.from("suppliers").delete().eq("id", id);
    if (error) throw new Error(error.message);

    // the supplier is already deleted — an audit failure must not surface
    await auditBlock(async () => {
      await writeAudit({
        entity: "supplier",
        action: "delete",
        actor: user.username,
        entityId: id,
        summary: `Deleted ${(gone?.kind as string) === "own" ? "own firm" : "supplier/transport"} "${
          (gone?.name as string) ?? id
        }"`,
        details: {
          name: gone?.name ?? null,
          kind: gone?.kind ?? null,
          phone: gone?.phone ?? null,
        },
      });
    });

    revalidatePath("/suppliers");
    return { ok: true, message: "Supplier deleted." };
  } catch (e) {
    return fail(e);
  }
}

export async function setSupplierActiveAction(
  fd: FormData,
): Promise<ActionResult> {
  try {
    const user = await assertAdmin();
    const sid = Number(fd.get("id"));
    const active = String(fd.get("active")) === "true";

    const { data: row } = await db
      .from("suppliers")
      .select("name")
      .eq("id", sid)
      .single();

    const { error } = await db
      .from("suppliers")
      .update({ is_active: active })
      .eq("id", sid);
    if (error) throw new Error(error.message);

    // the flag is already written — an audit failure must not surface
    await auditBlock(async () => {
      await writeAudit({
        entity: "supplier",
        action: "update",
        actor: user.username,
        entityId: sid,
        summary: `Supplier "${(row?.name as string) ?? sid}" marked ${active ? "active" : "inactive"}`,
        details: { name: row?.name ?? null, is_active: active },
      });
    });

    revalidatePath("/suppliers");
    return { ok: true, message: "Updated." };
  } catch (e) {
    return fail(e);
  }
}
