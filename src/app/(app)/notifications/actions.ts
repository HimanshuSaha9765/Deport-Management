"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase/admin";
import { assertUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import type { ActionResult } from "@/components/ui";

/**
 * Alerts belong to the person looking at them, so every call here passes the
 * signed-in user's id and the RPC filters on it. Nobody can snooze or finish
 * somebody else's reminder, and that is enforced in SQL rather than by trusting
 * the form that was posted.
 */

export async function snoozeAlertAction(
  key: string,
  untilIso: string,
): Promise<ActionResult> {
  const user = await assertUser();

  if (!key) return { ok: false, message: "Nothing to snooze." };
  if (!untilIso) return { ok: false, message: "Pick a date and time first." };

  const until = new Date(untilIso);
  if (Number.isNaN(until.getTime()))
    return { ok: false, message: "That date and time could not be read." };
  if (until.getTime() <= Date.now())
    return {
      ok: false,
      message: "Pick a time in the future to be reminded again.",
    };

  const { error } = await db.rpc("fn_snooze_alert", {
    p_user: user.id,
    p_key: key,
    p_until: until.toISOString(),
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: `Hidden until ${until.toLocaleString("en-IN")}.`,
  };
}

export async function unsnoozeAlertAction(key: string): Promise<ActionResult> {
  const user = await assertUser();

  const { error } = await db.rpc("fn_unsnooze_alert", {
    p_user: user.id,
    p_key: key,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true, message: "Back on the list." };
}

export type ReminderPayload = {
  id?: number;
  title: string;
  note: string;
  /** "YYYY-MM-DDTHH:mm" straight out of a datetime-local input. */
  dueAt: string;
};

export async function saveReminderAction(
  payload: ReminderPayload,
): Promise<ActionResult> {
  const user = await assertUser();
  const scope = await getScope(user);

  if (!payload.title.trim())
    return { ok: false, message: "Write what the reminder is about." };
  if (!payload.dueAt)
    return { ok: false, message: "Pick the date and time to be reminded." };

  const due = new Date(payload.dueAt);
  if (Number.isNaN(due.getTime()))
    return { ok: false, message: "That date and time could not be read." };

  const { data, error } = await db.rpc("fn_save_reminder", {
    p_user: user.id,
    p_depot: scope.depotId,
    p_id: payload.id ?? null,
    p_title: payload.title,
    p_note: payload.note,
    p_due_at: due.toISOString(),
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: payload.id ? "Reminder updated." : "Reminder set.",
    id: data as number,
  };
}

export async function completeReminderAction(
  id: number,
  done: boolean,
): Promise<ActionResult> {
  const user = await assertUser();

  const { error } = await db.rpc("fn_complete_reminder", {
    p_user: user.id,
    p_id: id,
    p_done: done,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true, message: done ? "Marked done." : "Reopened." };
}

/**
 * A reminder is the user's own note, so deleting it is not the admin-only
 * delete the rest of the app enforces — a manager may remove something he
 * wrote himself. The RPC still refuses to touch anyone else's row.
 */
export async function deleteReminderAction(id: number): Promise<ActionResult> {
  const user = await assertUser();

  const { error } = await db.rpc("fn_delete_reminder", {
    p_user: user.id,
    p_id: id,
  });
  if (error) return { ok: false, message: error.message };

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true, message: "Reminder deleted." };
}

/** Polled by the bell in the topbar. Deliberately tiny. */
export async function alertCountAction(): Promise<{
  total: number;
  high: number;
}> {
  try {
    const user = await assertUser();
    const scope = await getScope(user);

    const { data, error } = await db.rpc("fn_notification_count", {
      p_user: user.id,
      p_depot: scope.depotId,
    });
    if (error) return { total: 0, high: 0 };

    const row = (data as { total: number; high: number }[] | null)?.[0];
    return { total: Number(row?.total ?? 0), high: Number(row?.high ?? 0) };
  } catch {
    // a signed-out poll must fail quietly, not throw into the shell
    return { total: 0, high: 0 };
  }
}
