import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import SettingsClient from "./SettingsClient";

export default async function SettingsPage() {
  await requireAdmin();

  const [
    { data: users },
    { data: depots },
    { data: links },
    { data: settings },
    { data: modes },
    { data: expCats },
  ] = await Promise.all([
    db
      .from("app_users")
      .select("id, username, full_name, role, is_active")
      .order("username"),
    db.from("depots").select("*").order("name"),
    db.from("user_depots").select("user_id, depot_id"),
    db.from("settings").select("*").eq("id", true).single(),
    db.from("payment_modes").select("*").order("id"),
    db.from("expense_categories").select("*").order("name"),
  ]);

  const depotsByUser: Record<string, number[]> = {};
  for (const l of links ?? []) {
    (depotsByUser[l.user_id] ??= []).push(l.depot_id);
  }

  return (
    <SettingsClient
      users={(users ?? []).map((u) => ({
        ...u,
        depotIds: depotsByUser[u.id] ?? [],
      }))}
      depots={depots ?? []}
      settings={settings}
      modes={modes ?? []}
      expenseCategories={expCats ?? []}
    />
  );
}
