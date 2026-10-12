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

    let customerId = Number(id);
    if (id) {
      const { error } = await db
        .from("customers")
        .update(row)
        .eq("id", Number(id));
      if (error) throw new Error(friendly(error.message));
    } else {
      // customer_balances is written by the customers_balance_sync trigger
      // (migration 06), so the opening balance shows up immediately.
      const { data: created, error } = await db
        .from("customers")
        .insert({ ...row, depot_id: scope.depotId })
        .select("id")
        .single();
      if (error) throw new Error(friendly(error.message));
      customerId = Number(created?.id ?? 0);
    }

    // the customer is already saved — an audit failure must not turn a
    // successful save into an error message
    await auditBlock(async () => {
      await writeAudit({
        entity: "customer",
        action: id ? "update" : "create",
        actor: user.username,
        entityId: customerId,
        depotId: scope.depotId,
        summary: `${id ? "Updated" : "Created"} customer "${name}"${
          row.opening_due
            ? ` · opening due ${formatPaise(row.opening_due)}`
            : ""
        }${row.opening_advance ? ` · opening advance ${formatPaise(row.opening_advance)}` : ""}`,
        details: {
          name,
          phone: row.phone,
          credit_days: row.credit_days,
          opening_due_paise: row.opening_due,
          opening_advance_paise: row.opening_advance,
        },
      });
    });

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
    const user = await assertAdmin();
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

    const { data: gone } = await db
      .from("customers")
      .select("name, phone, opening_due, opening_advance")
      .eq("id", id)
      .single();

    await db.from("customer_balances").delete().eq("customer_id", id);
    const { error } = await db.from("customers").delete().eq("id", id);
    if (error) throw new Error(error.message);

    // the customer is already deleted — an audit failure must not surface
    await auditBlock(async () => {
      await writeAudit({
        entity: "customer",
        action: "delete",
        actor: user.username,
        entityId: id,
        summary: `Deleted customer "${(gone?.name as string) ?? id}"`,
        details: {
          name: gone?.name ?? null,
          phone: gone?.phone ?? null,
          opening_due_paise: gone?.opening_due ?? null,
          opening_advance_paise: gone?.opening_advance ?? null,
        },
      });
    });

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
    const user = await assertAdmin();
    const cid = Number(fd.get("id"));
    const active = String(fd.get("active")) === "true";

    const { data: row } = await db
      .from("customers")
      .select("name")
      .eq("id", cid)
      .single();

    const { error } = await db
      .from("customers")
      .update({ is_active: active })
      .eq("id", cid);
    if (error) throw new Error(error.message);

    // the flag is already written — an audit failure must not surface
    await auditBlock(async () => {
      await writeAudit({
        entity: "customer",
        action: "update",
        actor: user.username,
        entityId: cid,
        summary: `Customer "${(row?.name as string) ?? cid}" marked ${active ? "active" : "inactive"}`,
        details: { name: row?.name ?? null, is_active: active },
      });
    });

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
