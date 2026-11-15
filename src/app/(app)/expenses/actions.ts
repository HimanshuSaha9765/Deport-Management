"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertAdmin, assertUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { writeAudit, auditBlock } from "@/lib/audit";
import { formatPaise } from "@/lib/money";
import { entryDateProblem } from "@/lib/date";
import type { ActionResult } from "@/components/ui";

export async function saveExpenseAction(payload: {
  id?: number;
  category_id: number;
  expense_date: string;
  amount_paise: number;
  note: string;
  /** 'owner' = settled from the owner's own money; depot cash must not move. */
  paid_by: "depot" | "owner";
}): Promise<ActionResult> {
  try {
    const user = payload.id ? await assertAdmin() : await assertUser();
    const scope = await getScope(user);

    if (!payload.category_id) return { ok: false, message: "Pick a category." };
    if (payload.amount_paise <= 0)
      return { ok: false, message: "Amount must be more than zero." };
    if (!payload.expense_date) return { ok: false, message: "Date is required." };
    const dateErr = entryDateProblem(payload.expense_date);
    if (dateErr) return { ok: false, message: dateErr };

    const { data, error } = await db.rpc("fn_save_expense", {
      p_head: {
        depot_id: scope.depotId,
        category_id: payload.category_id,
        expense_date: payload.expense_date,
        amount_paise: payload.amount_paise,
        note: payload.note,
        paid_by: payload.paid_by === "owner" ? "owner" : "depot",
        created_by: user.id,
      },
      p_expense_id: payload.id ?? null,
    });

    if (error) return { ok: false, message: error.message };
    const expenseId = data as number;

    // the expense is COMMITTED at this point — nothing below may fail the
    // action, or the user would enter it a second time (the "silently not
    // recorded" bug was exactly this shape)
    revalidatePath("/expenses");
    revalidatePath("/cash");
    revalidatePath("/");

    await auditBlock(async () => {
      const [{ data: saved }, { data: cat }] = await Promise.all([
        db.from("expenses").select("fy_start_year").eq("id", expenseId).single(),
        db.from("expense_categories").select("name").eq("id", payload.category_id).single(),
      ]);
      const catName = (cat?.name as string) ?? `category #${payload.category_id}`;
      const owner = payload.paid_by === "owner";
      await writeAudit({
        entity: "expense",
        action: payload.id ? "update" : "create",
        actor: user.username,
        entityId: expenseId,
        depotId: scope.depotId,
        fy: (saved?.fy_start_year as number) ?? null,
        summary: `${payload.id ? "Updated" : "Recorded"} expense ${formatPaise(
          payload.amount_paise,
        )} · ${catName} · ${owner ? "paid by OWNER (cash untouched)" : "paid from depot cash"}`,
        details: {
          expense_date: payload.expense_date,
          category: catName,
          amount_paise: payload.amount_paise,
          paid_by: payload.paid_by,
          note: payload.note,
        },
      });
    });

    return { ok: true, message: payload.id ? "Expense updated." : "Expense saved.", id: expenseId };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not save the expense." };
  }
}

export async function deleteExpenseAction(id: number): Promise<ActionResult> {
  try {
    const user = await assertAdmin();
    const scope = await getScope(user);

    // details for the audit row, read before the delete takes them away
    const { data: row } = await db
      .from("expenses")
      .select("expense_date, amount_paise, note, paid_by, fy_start_year, expense_categories(name)")
      .eq("id", id)
      .single();

    const { error } = await db.rpc("fn_delete_expense", { p_id: id });
    if (error) return { ok: false, message: error.message };

    revalidatePath("/expenses");
    revalidatePath("/cash");
    revalidatePath("/");

    await auditBlock(async () => {
      const catName =
        ((row?.expense_categories as unknown as { name: string } | null)?.name as string) ?? null;
      await writeAudit({
        entity: "expense",
        action: "delete",
        actor: user.username,
        entityId: id,
        depotId: scope.depotId,
        fy: (row?.fy_start_year as number) ?? null,
        summary: `Deleted expense ${formatPaise((row?.amount_paise as number) ?? 0)} · ${
          catName ?? "expense"
        }${row?.paid_by === "owner" ? " (was paid by owner)" : ""}`,
        details: {
          expense_date: row?.expense_date ?? null,
          category: catName,
          amount_paise: row?.amount_paise ?? null,
          paid_by: row?.paid_by ?? null,
          note: row?.note ?? null,
        },
      });
    });

    return { ok: true, message: "Expense deleted and cash corrected." };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not delete." };
  }
}

/* ------------------------------------------------------- category master */

export async function saveCategoryAction(
  name: string,
  needsNote: boolean,
  id?: number,
): Promise<ActionResult> {
  await assertAdmin();
  const clean = name.trim();
  if (!clean) return { ok: false, message: "Give the category a name." };

  const { error } = id
    ? await db.from("expense_categories").update({ name: clean, needs_note: needsNote }).eq("id", id)
    : await db.from("expense_categories").insert({ name: clean, needs_note: needsNote });

  if (error)
    return {
      ok: false,
      message: error.message.includes("duplicate")
        ? `"${clean}" already exists.`
        : error.message,
    };

  revalidatePath("/expenses");
  return { ok: true, message: id ? "Category renamed." : "Category added." };
}

export async function deleteCategoryAction(id: number): Promise<ActionResult> {
  await assertAdmin();

  const { count } = await db
    .from("expenses")
    .select("id", { count: "exact", head: true })
    .eq("category_id", id);

  if (count && count > 0)
    return {
      ok: false,
      message: `${count} expense(s) still use this category. Deactivate it instead.`,
    };

  const { error } = await db.from("expense_categories").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/expenses");
  return { ok: true, message: "Category deleted." };
}

export async function toggleCategoryAction(id: number, active: boolean): Promise<ActionResult> {
  await assertAdmin();
  const { error } = await db.from("expense_categories").update({ is_active: active }).eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/expenses");
  return { ok: true, message: active ? "Category back in use." : "Category hidden from entry." };
}

/** Opening cash for a depot — the one number the cash book cannot derive. */
export async function setOpeningCashAction(paise: number): Promise<ActionResult> {
  const user = await assertAdmin();
  const scope = await getScope(user);

  const { error } = await db
    .from("depot_cash")
    .upsert({ depot_id: scope.depotId, opening_paise: paise }, { onConflict: "depot_id" });

  if (error) return { ok: false, message: error.message };

  await db.rpc("fn_recompute_depot_cash", { p_depot: scope.depotId });
  revalidatePath("/cash");
  revalidatePath("/");
  return { ok: true, message: "Opening balance set." };
}
