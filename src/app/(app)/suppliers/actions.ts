"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin, assertDepotAccess, assertUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { toPaise } from "@/lib/money";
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

    const { error } = id
      ? await db.from("suppliers").update(row).eq("id", Number(id))
      : await db.from("suppliers").insert({ ...row, depot_id: scope.depotId });
    if (error) {
      throw new Error(
        error.message.includes("suppliers_identity_uniq") ||
          error.message.includes("suppliers_depot_name_uniq")
          ? "This depot already has a supplier with that exact name, phone and type. Change the type — supplier or transport, own or external — or the phone, and it will save."
          : error.message,
      );
    }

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
    await assertAdmin();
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

    const { error } = await db.from("suppliers").delete().eq("id", id);
    if (error) throw new Error(error.message);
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
    await assertAdmin();
    const { error } = await db
      .from("suppliers")
      .update({ is_active: String(fd.get("active")) === "true" })
      .eq("id", Number(fd.get("id")));
    if (error) throw new Error(error.message);
    revalidatePath("/suppliers");
    return { ok: true, message: "Updated." };
  } catch (e) {
    return fail(e);
  }
}
