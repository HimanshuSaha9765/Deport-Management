import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { makeFY } from "@/lib/fy";
import ReturnsClient from "./ReturnsClient";

export const dynamic = "force-dynamic";

export default async function ReturnsPage() {
  const user = await requireUser();
  const scope = await getScope(user);
  // scope.fy is just the start YEAR; makeFY turns it into start/end/label
  const fy = makeFY(scope.fy);

  // fetchAllRows — a growing year of returns pages through the 1000-row cap
  let loadError: string | null = null;
  const data = await fetchAllRows((r) => {
    const q = db
      .from("v_return_list")
      .select("*")
      .eq("depot_id", scope.depotId)
      .gte("return_date", fy.start)
      .lte("return_date", fy.end)
      .order("return_date", { ascending: false })
      .order("id", { ascending: false });
    return r ? q.range(r[0], r[1]) : q;
  }).catch((e: unknown) => {
    loadError = e instanceof Error ? e.message : "Could not load this page.";
    return [];
  });

  const rows = (data ?? []).map((r) => ({
    id: r.id as number,
    returnDate: r.return_date as string,
    customer: (r.customer_name as string) ?? "",
    customerId: r.customer_id as number,
    billNo: (r.bill_no as string) ?? "",
    billDate: r.bill_date as string,
    total: (r.total_paise as number) ?? 0,
        refund: (r.refund_paise as number) ?? 0,
        credit: (r.credit_paise as number) ?? 0,
    pieces: (r.pieces as number) ?? 0,
    lineCount: (r.line_count as number) ?? 0,
    note: (r.note as string) ?? "",
  }));

  const customers = Array.from(new Set(rows.map((r) => r.customer))).sort();

  // A missing view or function used to come back as an empty list, which
  // looked exactly like "no entries yet". Say so instead.
  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load this page.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError}</div>
        <div className="mt-1 text-ink-muted">
          If this mentions a missing relation, run the latest SQL migration in Supabase.
        </div>
      </div>
    );
  }

  return (
    <ReturnsClient
      rows={rows}
      customers={customers}
      isAdmin={user.role === "admin"}
      fyLabel={fy.label}
    />
  );
}
