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

export async function saveCustomerAction(fd: FormData): Promise<ActionResult> {
  try {
    const id = String(fd.get("id") ?? "");
    const user = id ? await assertAdmin() : await assertUser();
    const scope = await getScope(user);
    assertDepotAccess(user, scope.depotId);

    const name = String(fd.get("name") ?? "").trim();
    if (!name) throw new Error("Customer name is required.");

    const phoneRaw = String(fd.get("phone") ?? "").trim();
    if (phoneRaw && !/^[0-9+\-\s]{6,20}$/.test(phoneRaw)) {
      throw new Error("Phone number looks wrong.");
    }

    const creditRaw = String(fd.get("credit_days") ?? "").trim();
    const row = {
      name,
      phone: phoneRaw || null,
      credit_days: creditRaw === "" ? null : Math.trunc(Number(creditRaw)),
      opening_due: toPaise(String(fd.get("opening_due") ?? "0") || "0"),
      opening_advance: toPaise(String(fd.get("opening_advance") ?? "0") || "0"),
    };
    if (row.opening_due > 0 && row.opening_advance > 0) {
      throw new Error(
        "A customer cannot have both an opening due and an opening advance.",
      );
    }

    if (id) {
      const { error } = await db
        .from("customers")
        .update(row)
        .eq("id", Number(id));
      if (error) throw new Error(friendly(error.message));
    } else {
      // customer_balances is written by the customers_balance_sync trigger
      // (migration 06), so the opening balance shows up immediately.
      const { error } = await db
        .from("customers")
        .insert({ ...row, depot_id: scope.depotId });
      if (error) throw new Error(friendly(error.message));
    }

    revalidatePath("/customers");
    return {
      ok: true,
      message: id ? "Customer updated." : "Customer created.",
    };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteCustomerAction(
  fd: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const id = Number(fd.get("id"));

    const { count } = await db
      .from("sales_bills")
      .select("id", { count: "exact", head: true })
      .eq("customer_id", id);
    if ((count ?? 0) > 0) {
      throw new Error(
        "This customer has bills, so they cannot be deleted. Mark them inactive instead.",
      );
    }

    await db.from("customer_balances").delete().eq("customer_id", id);
    const { error } = await db.from("customers").delete().eq("id", id);
    if (error) throw new Error(error.message);

    revalidatePath("/customers");
    return { ok: true, message: "Customer deleted." };
  } catch (e) {
    return fail(e);
  }
}

export async function setCustomerActiveAction(
  fd: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const { error } = await db
      .from("customers")
      .update({ is_active: String(fd.get("active")) === "true" })
      .eq("id", Number(fd.get("id")));
    if (error) throw new Error(error.message);
    revalidatePath("/customers");
    return { ok: true, message: "Updated." };
  } catch (e) {
    return fail(e);
  }
}

function friendly(msg: string): string {
  if (msg.includes("customers_depot_name_uniq")) {
    return "This depot already has a customer with that name AND that phone number. The same name is fine as long as the phone number is different.";
  }
  return msg;
}
