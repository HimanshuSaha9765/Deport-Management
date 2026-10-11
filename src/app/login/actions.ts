"use server";

import { redirect } from "next/navigation";
import { createAuthClient } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";
import { usernameToEmail, getSessionUser } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";

export type LoginState = { error: string | null };

/**
 * Deliberately vague error text.
 *
 * "No such user" and "wrong password" must read identically, or the login page
 * becomes a tool for discovering which usernames exist. The throttle counts
 * failures against the typed username whether or not that account is real, for
 * the same reason.
 */
const VAGUE = "Incorrect username or password.";

function waitMessage(seconds: number): string {
  const mins = Math.ceil(seconds / 60);
  return mins <= 1
    ? "Too many failed attempts. Try again in about a minute."
    : `Too many failed attempts. Try again in about ${mins} minutes.`;
}

export async function loginAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!username || !password) {
    return { error: "Enter your username and password." };
  }

  // ── 1. throttle check, before a password is ever tested ────────────────
  // The free tier has no cron, so the cleanup rides along here. It touches
  // only rows older than a day and runs on a page nobody loads in a loop.
  await db.rpc("fn_prune_login_attempts");

  const { data: gateRows, error: gateError } = await db.rpc("fn_login_gate", {
    p_username: username,
  });

  // If the throttle itself is broken, fail CLOSED on nothing: we still allow
  // the login, because locking everybody out of their own business over a
  // missing migration is the worse failure. The attempt is still recorded.
  if (!gateError) {
    const gate = (
      gateRows as { locked: boolean; seconds_left: number }[] | null
    )?.[0];
    if (gate?.locked) {
      return { error: waitMessage(Number(gate.seconds_left ?? 900)) };
    }
  }

  // ── 2. the actual attempt ──────────────────────────────────────────────
  const auth = await createAuthClient();
  const { data, error } = await auth.auth.signInWithPassword({
    email: usernameToEmail(username),
    password,
  });

  if (error || !data.user) {
    await db.rpc("fn_login_failed", { p_username: username });
    return { error: VAGUE };
  }

  // ── 3. a valid password is not yet a valid session ─────────────────────
  const { data: row } = await db
    .from("app_users")
    .select("is_active")
    .eq("id", data.user.id)
    .single();

  if (!row || !row.is_active) {
    await auth.auth.signOut();
    // A disabled account that keeps being tried is worth throttling too.
    await db.rpc("fn_login_failed", { p_username: username });
    return { error: "This account has been disabled. Contact the admin." };
  }

  // ── 4. clean slate ─────────────────────────────────────────────────────
  await db.rpc("fn_login_ok", { p_username: username });

  // the idle clock starts now — without this, a user who signed in and then
  // left the browser untouched would be judged from their PREVIOUS session's
  // last_seen_at, which could be days old
  const { error: seenErr } = await db
    .from("app_users")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", data.user.id);
  if (seenErr)
    console.error("[login] could not reset last_seen_at:", seenErr.message);

  redirect("/");
}

export async function logoutAction() {
  const user = await getSessionUser();
  if (user) {
    await writeAudit({
      entity: "auth",
      action: "logout",
      actor: user.username,
      summary: `Signed out (${user.username})`,
    });
  }
  const auth = await createAuthClient();
  await auth.auth.signOut();
  redirect("/login");
}

/**
 * Called by the browser's idle timer at the moment it gives up. Ends the REAL
 * session server-side — the old code only navigated to /login, which left the
 * Supabase cookie valid, so the "locked" app was one back-button away.
 */
export async function idleSignOutAction() {
  const user = await getSessionUser();
  if (!user) return; // already gone — nothing to end
  await writeAudit({
    entity: "auth",
    action: "logout_idle",
    actor: user.username,
    summary: "Signed out automatically — idle timeout reached",
  });
  const auth = await createAuthClient();
  await auth.auth.signOut();
}
