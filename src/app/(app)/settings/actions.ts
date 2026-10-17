"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { createAuthClient } from "@/lib/supabase/server";
import {
  assertAdmin,
  assertUser,
  generatePassword,
  usernameToEmail,
} from "@/lib/auth";

export type ActionResult = {
  ok: boolean;
  message: string;
  /** Shown ONCE after a create or reset, so the admin can copy it. Never stored. */
  password?: string;
};

function fail(e: unknown): ActionResult {
  return {
    ok: false,
    message: e instanceof Error ? e.message : "Something went wrong.",
  };
}

/* ───────────────────────── users ───────────────────────── */

export async function createUserAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();

    const username = String(formData.get("username") ?? "")
      .trim()
      .toLowerCase();
    const fullName = String(formData.get("full_name") ?? "").trim() || null;
    const role = String(formData.get("role") ?? "manager") as
      | "admin"
      | "manager";
    const typed = String(formData.get("password") ?? "").trim();

    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      throw new Error(
        "Username: 3–30 characters, lowercase letters, numbers, . _ - only.",
      );
    }
    if (typed && typed.length < 8)
      throw new Error("Password must be at least 8 characters.");

    const password = typed || generatePassword();

    const { data: created, error: authErr } = await db.auth.admin.createUser({
      email: usernameToEmail(username),
      password,
      email_confirm: true,
      user_metadata: { username },
    });
    if (authErr || !created.user) {
      throw new Error(
        authErr?.message.includes("already")
          ? "That username is already taken."
          : (authErr?.message ?? "Could not create the account."),
      );
    }

    const { error: rowErr } = await db.from("app_users").insert({
      id: created.user.id,
      username,
      full_name: fullName,
      role,
    });
    if (rowErr) {
      // keep auth and app_users in step
      await db.auth.admin.deleteUser(created.user.id);
      throw new Error(rowErr.message);
    }

    const depotIds = formData.getAll("depot_ids").map(Number).filter(Boolean);
    if (depotIds.length) {
      await db
        .from("user_depots")
        .insert(
          depotIds.map((depot_id) => ({ user_id: created.user!.id, depot_id })),
        );
    }

    revalidatePath("/settings");
    return {
      ok: true,
      message: `User "${username}" created. Copy the password now — it cannot be shown again.`,
      password,
    };
  } catch (e) {
    return fail(e);
  }
}

/** Set a new password for any user. Shown once, then hashed (decision D1). */
export async function resetPasswordAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const userId = String(formData.get("user_id") ?? "");
    const typed = String(formData.get("password") ?? "").trim();
    if (!userId) throw new Error("No user selected.");
    if (typed && typed.length < 8)
      throw new Error("Password must be at least 8 characters.");

    const password = typed || generatePassword();
    const { error } = await db.auth.admin.updateUserById(userId, { password });
    if (error) throw new Error(error.message);

    revalidatePath("/settings");
    return {
      ok: true,
      message: "Password changed. Copy it now — it cannot be shown again.",
      password,
    };
  } catch (e) {
    return fail(e);
  }
}

export async function setUserActiveAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    const admin = await assertAdmin();
    const userId = String(formData.get("user_id") ?? "");
    const active = String(formData.get("active") ?? "") === "true";
    if (userId === admin.id)
      throw new Error("You cannot disable your own account.");

    const { error } = await db
      .from("app_users")
      .update({ is_active: active })
      .eq("id", userId);
    if (error) throw new Error(error.message);

    revalidatePath("/settings");
    return { ok: true, message: active ? "User enabled." : "User disabled." };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteUserAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    const admin = await assertAdmin();
    const userId = String(formData.get("user_id") ?? "");
    if (userId === admin.id)
      throw new Error("You cannot delete your own account.");

    await db.from("app_users").delete().eq("id", userId);
    const { error } = await db.auth.admin.deleteUser(userId);
    if (error) throw new Error(error.message);

    revalidatePath("/settings");
    return { ok: true, message: "User deleted." };
  } catch (e) {
    return fail(e);
  }
}

export async function setUserDepotsAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const userId = String(formData.get("user_id") ?? "");
    const depotIds = formData.getAll("depot_ids").map(Number).filter(Boolean);

    await db.from("user_depots").delete().eq("user_id", userId);
    if (depotIds.length) {
      const { error } = await db
        .from("user_depots")
        .insert(depotIds.map((depot_id) => ({ user_id: userId, depot_id })));
      if (error) throw new Error(error.message);
    }

    revalidatePath("/settings");
    return { ok: true, message: "Depot access updated." };
  } catch (e) {
    return fail(e);
  }
}

/** Change your own password — current password must be correct. */
export async function changeOwnPasswordAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    const me = await assertUser();
    const current = String(formData.get("current_password") ?? "");
    const next = String(formData.get("new_password") ?? "");
    if (next.length < 8)
      throw new Error("New password must be at least 8 characters.");

    const auth = await createAuthClient();
    const { error: checkErr } = await auth.auth.signInWithPassword({
      email: usernameToEmail(me.username),
      password: current,
    });
    if (checkErr) throw new Error("Your current password is not correct.");

    const { error } = await db.auth.admin.updateUserById(me.id, {
      password: next,
    });
    if (error) throw new Error(error.message);

    return { ok: true, message: "Your password has been changed." };
  } catch (e) {
    return fail(e);
  }
}

/* ───────────────────────── depots ───────────────────────── */

export async function saveDepotAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const id = String(formData.get("id") ?? "");
    const row = {
      code: String(formData.get("code") ?? "")
        .trim()
        .toUpperCase(),
      name: String(formData.get("name") ?? "").trim(),
      company_name: String(formData.get("company_name") ?? "").trim(),
      address: String(formData.get("address") ?? "").trim() || null,
      phone: String(formData.get("phone") ?? "").trim() || null,
    };
    if (!row.code || !row.name || !row.company_name) {
      throw new Error("Code, depot name and company name are required.");
    }

    if (id) {
      const { error } = await db
        .from("depots")
        .update(row)
        .eq("id", Number(id));
      if (error) throw new Error(error.message);
    } else {
      const { data, error } = await db
        .from("depots")
        .insert(row)
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      await db.from("depot_cash").insert({ depot_id: data.id }).select();
    }

    revalidatePath("/settings");
    return { ok: true, message: id ? "Depot updated." : "Depot created." };
  } catch (e) {
    return fail(e);
  }
}

export async function setDepotActiveAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const id = Number(formData.get("id"));
    const active = String(formData.get("active") ?? "") === "true";
    const { error } = await db
      .from("depots")
      .update({ is_active: active })
      .eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    return { ok: true, message: active ? "Depot enabled." : "Depot disabled." };
  } catch (e) {
    return fail(e);
  }
}

/* ───────────────────────── settings ───────────────────────── */

export async function saveSettingsAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const creditDays = Number(formData.get("default_credit_days"));
    const roundoffRupees = Number(formData.get("roundoff_limit"));
    const idleMinutes = Number(formData.get("idle_logout_minutes"));
    const printHeader = formData.get("print_company_header") === "on";
    if (!Number.isInteger(creditDays) || creditDays < 0)
      throw new Error("Credit days must be a whole number.");
    if (!(roundoffRupees >= 0))
      throw new Error("Round-off limit must be zero or more.");
    if (!Number.isInteger(idleMinutes) || idleMinutes < 1 || idleMinutes > 720)
      throw new Error(
        "Idle sign-out must be between 1 and 720 minutes (12 hours).",
      );

    const { error } = await db
      .from("settings")
      .update({
        default_credit_days: creditDays,
        roundoff_limit_paise: Math.round(roundoffRupees * 100),
        idle_logout_minutes: idleMinutes,
        print_company_header: printHeader,
        updated_at: new Date().toISOString(),
      })
      .eq("id", true);
    if (error) throw new Error(error.message);

    revalidatePath("/settings", "layout");
    return { ok: true, message: "Settings saved." };
  } catch (e) {
    return fail(e);
  }
}

/* ───────────────────────── lists ───────────────────────── */

export async function savePaymentModeAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const id = String(formData.get("id") ?? "");
    const name = String(formData.get("name") ?? "").trim();
    const kind = String(formData.get("kind") ?? "cash");
    if (!name) throw new Error("Name is required.");
    if (kind !== "cash" && kind !== "online")
      throw new Error("Type must be cash or online.");

    const { error } = id
      ? await db
          .from("payment_modes")
          .update({ name, kind })
          .eq("id", Number(id))
      : await db.from("payment_modes").insert({ name, kind });
    if (error) {
      throw new Error(
        error.message.includes("payment_modes_name_key")
          ? "That payment mode already exists."
          : error.message,
      );
    }
    revalidatePath("/settings");
    return {
      ok: true,
      message: id ? "Payment mode updated." : "Payment mode added.",
    };
  } catch (e) {
    return fail(e);
  }
}

export async function deletePaymentModeAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const id = Number(formData.get("id"));
    const { count } = await db
      .from("payments")
      .select("id", { count: "exact", head: true })
      .eq("mode_id", id);
    if ((count ?? 0) > 0)
      throw new Error(
        "This mode is used by existing payments. Disable it instead.",
      );

    const { error } = await db.from("payment_modes").delete().eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    return { ok: true, message: "Payment mode deleted." };
  } catch (e) {
    return fail(e);
  }
}

export async function saveExpenseCategoryAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const id = String(formData.get("id") ?? "");
    const name = String(formData.get("name") ?? "").trim();
    const needsNote = formData.get("needs_note") !== null;
    if (!name) throw new Error("Name is required.");

    // which group this category belongs to on the True Profit page
    const COST_TYPES = [
      "rent",
      "transport",
      "salary",
      "electricity",
      "misc",
      "other",
    ] as const;
    const rawType = String(formData.get("cost_type") ?? "other");
    const costType = (COST_TYPES as readonly string[]).includes(rawType)
      ? rawType
      : "other";

    // "Given to owner" = drawings: recorded, leaves the till, but NOT a cost
    const kind =
      String(formData.get("kind") ?? "expense") === "given_to_owner"
        ? "given_to_owner"
        : "expense";

    const { error } = id
      ? await db
          .from("expense_categories")
          .update({ name, needs_note: needsNote, cost_type: costType, kind })
          .eq("id", Number(id))
      : await db
          .from("expense_categories")
          .insert({ name, needs_note: needsNote, cost_type: costType, kind });
    if (error) {
      throw new Error(
        error.message.includes("expense_categories_name_key")
          ? "That expense category already exists."
          : error.message,
      );
    }
    revalidatePath("/settings");
    return { ok: true, message: id ? "Category updated." : "Category added." };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteExpenseCategoryAction(
  formData: FormData,
): Promise<ActionResult> {
  try {
    await assertAdmin();
    const id = Number(formData.get("id"));
    const { count } = await db
      .from("expenses")
      .select("id", { count: "exact", head: true })
      .eq("category_id", id);
    if ((count ?? 0) > 0)
      throw new Error(
        "This category is used by existing expenses. Disable it instead.",
      );

    const { error } = await db.from("expense_categories").delete().eq("id", id);
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    return { ok: true, message: "Category deleted." };
  } catch (e) {
    return fail(e);
  }
}
