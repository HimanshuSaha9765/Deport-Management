"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { assertUser, assertDepotAccess } from "@/lib/auth";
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
