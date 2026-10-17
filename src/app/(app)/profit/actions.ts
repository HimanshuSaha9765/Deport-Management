"use server";

import { db } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";

/**
 * Lazy loading for the profit tables — called ONLY on a real user action
 * (search, sort change, "Load more"), never on a timer. Read-only, so no
 * audit rows. Manager role is blocked at the page level (admin-only report).
 */
export type ProfitRow = {
  id: number;
  name: string;
  extra: string;
  gross: number;
  returns: number;
  net: number;
  cogs: number;
  margin: number;
  pct: string;
};

export type ProfitRowsResult = {
  ok: boolean;
  message?: string;
  rows: ProfitRow[];
  hasMore: boolean;
};

export async function loadProfitRowsAction(input: {
  tab: "customers" | "products";
  q: string;
  sort: string;
  offset: number;
  all: boolean;
}): Promise<ProfitRowsResult> {
  try {
    const user = await requireUser();
    if (user.role !== "admin")
      return { ok: false, message: "Admin only.", rows: [], hasMore: false };
    const scope = await getScope(user);
    const { fyFromDate } = await import("@/lib/fy");
    const startYear = fyFromDate();
    const pFrom = input.all ? "2000-01-01" : `${scope.fy}-04-01`;
    const pTo = input.all ? `${startYear + 1}-03-31` : `${scope.fy + 1}-03-31`;
    const limit = 25;

    if (input.tab === "customers") {
      const { data, error } = await db.rpc("fn_profit_customers", {
        p_depot: scope.depotId,
        p_from: pFrom,
        p_to: pTo,
        p_q: input.q ?? "",
        p_sort: input.sort ?? "margin",
        p_limit: limit + 1,
        p_offset: input.offset,
      });
      if (error) throw new Error(error.message);
      const list = (data ?? []) as Record<string, unknown>[];
      return {
        ok: true,
        rows: list.slice(0, limit).map((r) => ({
          id: Number(r.customer_id),
          name: String(r.customer ?? "—"),
          extra: "",
          gross: Number(r.gross_paise ?? 0),
          returns: Number(r.returns_paise ?? 0),
          net: Number(r.net_paise ?? 0),
          cogs: Number(r.cogs_paise ?? 0),
          margin: Number(r.margin_paise ?? 0),
          pct: r.margin_pct === null ? "—" : String(r.margin_pct),
        })),
        hasMore: list.length > limit,
      };
    }

    const { data, error } = await db.rpc("fn_profit_products", {
      p_depot: scope.depotId,
      p_from: pFrom,
      p_to: pTo,
      p_q: input.q ?? "",
      p_sort: input.sort ?? "margin",
      p_limit: limit + 1,
      p_offset: input.offset,
    });
    if (error) throw new Error(error.message);
    const list = (data ?? []) as Record<string, unknown>[];
    return {
      ok: true,
      rows: list.slice(0, limit).map((r) => ({
        id: Number(r.product_id),
        name: String(r.product ?? "—"),
        extra: String(r.category ?? "—"),
        gross: Number(r.gross_paise ?? 0),
        returns: Number(r.returns_paise ?? 0),
        net: Number(r.net_paise ?? 0),
        cogs: Number(r.cogs_paise ?? 0),
        margin: Number(r.margin_paise ?? 0),
        pct: r.margin_pct === null ? "—" : String(r.margin_pct),
      })),
      hasMore: list.length > limit,
    };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : "Could not load the list.",
      rows: [],
      hasMore: false,
    };
  }
}
