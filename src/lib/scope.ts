import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { fyFromDate } from "@/lib/fy";
import { db } from "@/lib/supabase/admin";
import type { SessionUser } from "@/lib/auth";

/**
 * The "scope" is which depot and which financial year the user is looking at.
 * It is kept in cookies so SERVER components can filter by it — that is the
 * only way a page can load depot-correct data without a round trip.
 *
 * Depot scoping is strict: customers, suppliers, bills, payments, expenses and
 * stock all belong to exactly one depot and never leak across (migration 07).
 */

export const DEPOT_COOKIE = "dm_depot";
export const FY_COOKIE = "dm_fy";

export type Scope = {
  depotId: number;
  depotName: string;
  fy: number;
};

/**
 * Depots this user may switch between.
 *
 * Wrapped in React's cache() because the layout needs this list AND getScope
 * needs it to validate the depot cookie. Without the wrapper that is two
 * identical queries on every single page load. cache() is per-request only:
 * it dedupes within one render and is thrown away afterwards, so there is no
 * staleness to reason about.
 */
export const getAllowedDepots = cache(async (user: SessionUser) => {
  const base = db.from("depots").select("id, name").eq("is_active", true);
  const { data } =
    user.role === "admin"
      ? await base.order("name")
      : await base
          .in("id", user.depotIds.length ? user.depotIds : [-1])
          .order("name");
  return data ?? [];
});

/** Resolves the scope, falling back to the user's first allowed depot. */
export async function getScope(user: SessionUser): Promise<Scope> {
  const store = await cookies();

  const allowed = await getAllowedDepots(user);
  const wanted = Number(store.get(DEPOT_COOKIE)?.value);
  const chosen = allowed.find((d) => d.id === wanted) ?? allowed[0];

  const fyRaw = Number(store.get(FY_COOKIE)?.value);
  const fy = Number.isInteger(fyRaw) && fyRaw > 2000 ? fyRaw : fyFromDate();

  return {
    depotId: chosen?.id ?? 0,
    depotName: chosen?.name ?? "No depot",
    fy,
  };
}
