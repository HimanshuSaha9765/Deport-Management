import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { fyFromDate } from "@/lib/fy";
import { getAllowedDepots, getScope } from "@/lib/scope";
import AppShell from "@/components/layout/AppShell";
import { alertCountAction } from "./notifications/actions";

/**
 * Everything inside (app) requires a session. Depots and financial years come
 * from the database (decisions D16, D18) and the current selection comes from
 * cookies, so server components can filter by depot without a round trip.
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const [depots, scope, { data: fyRows }, { data: settings }, alerts] =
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
      alertCountAction(),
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
      idleMinutes={(settings?.idle_logout_minutes as number) ?? 30}
      alerts={alerts ?? { total: 0, high: 0 }}
      countAlerts={alertCountAction}
    >
      {children}
    </AppShell>
  );
}
