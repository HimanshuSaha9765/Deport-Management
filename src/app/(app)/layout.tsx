import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { fyFromDate } from "@/lib/fy";
import { getAllowedDepots, getScope } from "@/lib/scope";
import AppShell from "@/components/layout/AppShell";
import { alertCountAction } from "./notifications/actions";

/**
 * Everything inside (app) requires a session.
 *
 * SPEED NOTE — this layout runs before ANY page can paint, so everything here
 * is felt on every navigation. One rule: nothing goes in here that the chrome
 * does not strictly need in order to draw.
 *
 * The notification badge used to be awaited here, which meant the entire
 * sidebar and topbar waited on a derived alerts query before a single pixel
 * appeared. The Topbar already fetches that count itself on mount, so it was
 * being fetched twice and the blocking copy was pure waste. It now fills
 * itself in a moment after paint.
 *
 * The four remaining reads run together, not one after another, so the cost
 * is one round trip rather than four.
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();

  const [depots, scope, { data: fyRows }, { data: settings }] =
    await Promise.all([
      getAllowedDepots(user),
      getScope(user),
      db
        .from("financial_years")
        .select("start_year")
        .order("start_year", { ascending: false }),
      db
        .from("settings")
        .select("idle_logout_minutes")
        .eq("id", true)
        .maybeSingle(),
    ]);

  const years = new Set<number>((fyRows ?? []).map((r) => r.start_year));
  years.add(fyFromDate());

  return (
    <AppShell
      user={{
        username: user.username,
        fullName: user.fullName,
        role: user.role,
      }}
      depots={depots.map((d) => ({ id: d.id, name: d.name }))}
      fys={[...years].sort((a, b) => b - a)}
      depotId={scope.depotId}
      fy={scope.fy}
      idleMinutes={(settings?.idle_logout_minutes as number) ?? 720}
      /* alerts deliberately omitted — the Topbar fetches it after paint */
      countAlerts={alertCountAction}
    >
      {children}
    </AppShell>
  );
}
