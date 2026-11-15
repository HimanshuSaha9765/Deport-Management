import { db } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { buildFyList } from "@/lib/fy";
import ExportClient from "./ExportClient";

export const dynamic = "force-dynamic";

export default async function ExportPage() {
  const user = await requireAdmin();
  const scope = await getScope(user);

  const { data: fyRows } = await db
    .from("financial_years")
    .select("start_year")
    .order("start_year", { ascending: false });

  // buildFyList already folds in today's financial year, so a brand-new year
  // is exportable from the first day of April without anyone touching Settings
  const years = buildFyList((fyRows ?? []).map((r) => r.start_year as number));

  return (
    <ExportClient
      years={years.map((y) => ({ start: y.startYear, label: y.label }))}
      current={scope.fy}
      depotName={scope.depotName}
    />
  );
}
