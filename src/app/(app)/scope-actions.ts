"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { assertUser, assertDepotAccess } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { DEPOT_COOKIE, FY_COOKIE } from "@/lib/scope";

const YEAR = 60 * 60 * 24 * 365;

export async function setDepotAction(depotId: number) {
  const user = await assertUser();
  assertDepotAccess(user, depotId);
  const store = await cookies();
  store.set(DEPOT_COOKIE, String(depotId), {
    path: "/",
    maxAge: YEAR,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
}

export async function setFyAction(fy: number) {
  await assertUser();
  const store = await cookies();
  store.set(FY_COOKIE, String(fy), {
    path: "/",
    maxAge: YEAR,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
}

/**
 * "I am actually working" ping from IdleLogout.
 *
 * The browser component only sends this when there was REAL input (click,
 * key, scroll) and at most once every 45 seconds, so an open-but-abandoned
 * tab cannot keep the session alive — that is the server's job to judge
 * (see enforceIdleLimit in lib/auth.ts).
 */
export async function heartbeatAction() {
  const user = await assertUser();
  await db
    .from("app_users")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", user.id);
}
