import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createAuthClient } from "@/lib/supabase/server";
import { db } from "@/lib/supabase/admin";
import { writeAudit } from "@/lib/audit";
import type { Role } from "@/lib/nav";

/**
 * THE ROLE GUARD.
 *
 * With RLS switched off (decision D8) this file is the only thing standing
 * between a manager and a delete. Every server action that writes or deletes
 * MUST start with requireUser() or requireAdmin(). Hiding a button is not
 * security.
 */

export type SessionUser = {
  id: string;
  username: string;
  fullName: string | null;
  role: Role;
  depotIds: number[];
};

/** Current user, or null. Cached per request so repeated calls are free. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const auth = await createAuthClient();
  const {
    data: { user },
  } = await auth.auth.getUser();
  if (!user) return null;

  const { data: row } = await db
    .from("app_users")
    .select("id, username, full_name, role, is_active, last_seen_at")
    .eq("id", user.id)
    .single();

  if (!row || !row.is_active) return null;

  // redirects to /login?reason=idle if the session has gone stale
  await enforceIdleLimit(auth, row.id, row.username, row.last_seen_at);

  const { data: depots } = await db
    .from("user_depots")
    .select("depot_id")
    .eq("user_id", user.id);

  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role as Role,
    depotIds: (depots ?? []).map((d) => d.depot_id),
  };
});

/**
 * THE IDLE GATE — server side, where no browser can argue with it.
 *
 * The old idle sign-out lived only in the page: a timer that throttles,
 * freezes in background tabs, dies with the tab, and never invalidated the
 * real session anyway. The Supabase refresh token does not age out on its
 * own, so the next morning the server still accepted the cookie and the
 * admin page came straight back (request 17, item 5).
 *
 * The score is now kept HERE:
 *   - last_seen_at (app_users, migration 33) is refreshed by the heartbeat
 *     in IdleLogout while the user is genuinely active, and by this very
 *     function on every request, throttled to one write a minute.
 *   - If it is older than settings.idle_logout_minutes, the session is
 *     destroyed server-side and the user is dropped on /login?reason=idle,
 *     which shows a toast explaining why.
 *
 * Runs once per request because getSessionUser is React-cached.
 */
async function enforceIdleLimit(
  auth: Awaited<ReturnType<typeof createAuthClient>>,
  userId: string,
  username: string,
  lastSeenAt: string | null,
): Promise<void> {
  const { data: settings } = await db
    .from("settings")
    .select("idle_logout_minutes")
    .eq("id", true)
    .maybeSingle();
  const limitMin = (settings?.idle_logout_minutes as number) || 30;

  const now = Date.now();
  const last = lastSeenAt ? new Date(lastSeenAt).getTime() : 0;

  if (last && now - last > limitMin * 60_000) {
    await writeAudit({
      entity: "auth",
      action: "logout_idle",
      actor: username,
      summary: `Signed out automatically — no activity for over ${limitMin} minutes`,
    });
    // kill the real session, not just the page
    await auth.auth.signOut();
    redirect("/login?reason=idle");
  }

  // throttle the write: at most one UPDATE per minute per user
  if (!last || now - last > 60_000) {
    await db
      .from("app_users")
      .update({ last_seen_at: new Date(now).toISOString() })
      .eq("id", userId);
  }
}

/** Any logged-in user. Redirects to /login if not. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/** Admin only. Managers get bounced. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/?denied=1");
  return user;
}

/**
 * For server actions: throws instead of redirecting, so the form can show
 * the message rather than silently navigating away.
 */
export async function assertAdmin(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new Error("Not signed in.");
  if (user.role !== "admin") throw new Error("Admin access required.");
  return user;
}

export async function assertUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new Error("Not signed in.");
  return user;
}

/** Managers may only touch depots assigned to them. Admin may touch any. */
export function assertDepotAccess(user: SessionUser, depotId: number): void {
  if (user.role === "admin") return;
  if (!user.depotIds.includes(depotId)) {
    throw new Error("You do not have access to this depot.");
  }
}

/* ───────────────────────────────────────────────
   Username <-> email bridge
   Supabase Auth keys on email; you wanted usernames. We map one to the other
   with a fixed internal domain. The user never sees or types an email.
   ─────────────────────────────────────────────── */
export const INTERNAL_DOMAIN = "depot.local";

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${INTERNAL_DOMAIN}`;
}

/** Readable, unambiguous password. No O/0/I/l confusion when read aloud. */
export function generatePassword(length = 10): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out = "";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < length; i++) out += chars[bytes[i] % chars.length];
  return out;
}
