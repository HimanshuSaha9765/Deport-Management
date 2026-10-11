import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import { getCompany } from "@/lib/company";
import AuditClient, { type AuditRow } from "./AuditClient";

export const dynamic = "force-dynamic";

const isDate = (s: string | undefined) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/**
 * WHO did WHAT, WHEN — admin only (requireAdmin; managers never see this in
 * the nav and the page itself bounces them).
 *
 * Filtering happens HERE, on the server, so the printout and the screen can
 * never disagree: whatever combination of type + date range + search is in
 * the URL is exactly what both show. Latest 500 matches, newest first.
 */
export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAdmin();
  const scope = await getScope(user);
  const sp = await searchParams;

  const one = (k: string) => {
    const v = sp[k];
    return typeof v === "string" ? v : Array.isArray(v) ? (v[0] ?? "") : "";
  };

  const entity = one("entity");
  const from = isDate(one("from")) ? one("from") : "";
  const to = isDate(one("to")) ? one("to") : "";
  const q = one("q").trim().slice(0, 60);

  let query = db
    .from("audit_log")
    .select(
      "id, at, entity, entity_id, action, actor, depot_id, fy_start_year, summary, details",
    )
    .order("at", { ascending: false })
    .order("id", { ascending: false })
    .limit(500);

  if (entity) query = query.eq("entity", entity);
  // IST day bounds — the log is written in UTC instants, but the user thinks
  // in Indian days, same rule as every other date in the app
  if (from) query = query.gte("at", `${from}T00:00:00+05:30`);
  if (to) query = query.lte("at", `${to}T23:59:59+05:30`);
  if (q) {
    const safe = q.replace(/[%,()]/g, "").trim();
    if (safe) query = query.or(`summary.ilike.%${safe}%,actor.ilike.%${safe}%`);
  }

  const [{ data }, company] = await Promise.all([
    query,
    getCompany((await getScope(await requireAdmin())).depotId),
  ]);

  return (
    <AuditClient
      rows={(data ?? []) as unknown as AuditRow[]}
      filters={{ entity, from, to, q }}
      company={company}
    />
  );
}
