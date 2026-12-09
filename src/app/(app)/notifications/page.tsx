import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { getScope } from "@/lib/scope";
import NotificationsClient from "./NotificationsClient";

export const dynamic = "force-dynamic";

/**
 * Phase 11. Alerts are worked out on every load rather than stored, because an
 * overdue bill stops being overdue the moment it is paid — there is nothing
 * worth keeping. What IS stored is the user's reaction: snoozes and reminders.
 */
export default async function NotificationsPage() {
  const user = await requireUser();
  const scope = await getScope(user);

  // a snooze that expired a week ago is dead weight; the free tier has no cron,
  // so it is cleared here, on a page nobody loads in a hot loop
  await db.rpc("fn_prune_snoozes");

  // fetchAllRows — the alert list grows with usage; one request truncates
  // silently at 1000 rows
  let loadError: string | null = null;
  const [alerts, reminders, snoozed] = await Promise.all([
    fetchAllRows((r) => {
      const q = db.rpc("fn_notifications", { p_user: user.id, p_depot: scope.depotId });
      return r ? q.range(r[0], r[1]) : q;
    }).catch((e: unknown) => {
      loadError = e instanceof Error ? e.message : "Notifications could not be loaded.";
      return [];
    }),
    db.rpc("fn_reminder_list", {
      p_user: user.id,
      p_depot: scope.depotId,
      p_show_done: true,
    }),
    db.rpc("fn_snoozed_list", { p_user: user.id, p_depot: scope.depotId }),
  ]);

  const err = loadError ? { message: loadError } : (reminders.error ?? snoozed.error);
  if (err) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Notifications could not be loaded.</strong>
        <div className="mt-1 font-mono text-[11px]">{err.message}</div>
        <div className="mt-1 text-ink-muted">
          Run <code>24_notifications.sql</code> in Supabase.
        </div>
      </div>
    );
  }

  const r = <T,>(x: { data: unknown }) => (x.data ?? []) as T[];

  return (
    <NotificationsClient
      depotName={scope.depotName}
      alerts={(alerts as Record<string, unknown>[]).map((a) => ({
        key: String(a.alert_key ?? ""),
        kind: String(a.kind ?? ""),
        severity: String(a.severity ?? "info"),
        title: String(a.title ?? ""),
        body: String(a.body ?? ""),
        href: String(a.href ?? ""),
        whenAt: String(a.when_at ?? ""),
        days: Number(a.days ?? 0),
        amount: Number(a.amount_paise ?? 0),
      }))}
      reminders={r<Record<string, unknown>>(reminders).map((x) => ({
        id: Number(x.id ?? 0),
        title: String(x.title ?? ""),
        note: (x.note as string) ?? "",
        dueAt: String(x.due_at ?? ""),
        doneAt: (x.done_at as string) ?? null,
        overdue: Boolean(x.overdue),
      }))}
      snoozed={r<Record<string, unknown>>(snoozed).map((x) => ({
        key: String(x.alert_key ?? ""),
        label: String(x.label ?? ""),
        until: String(x.snooze_until ?? ""),
      }))}
    />
  );
}
