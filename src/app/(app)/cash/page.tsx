import { db } from "@/lib/supabase/admin";
import { fetchAllRows } from "@/lib/fetchAll";
import { requireUser } from "@/lib/auth";
import { getScope } from "@/lib/scope";
import { printHeaderEnabled } from "@/lib/company";
import { makeFY } from "@/lib/fy";
import CashClient from "./CashClient";

export const dynamic = "force-dynamic";

export default async function CashPage() {
  const user = await requireUser();
  const scope = await getScope(user);
  // scope.fy is just the start YEAR; makeFY turns it into start/end/label
  const fy = makeFY(scope.fy);

  // fetchAllRows — the cash book grows without bound; one request truncates
  // silently at 1000 movements and the newest rows lose their running balance
  let loadError: string | null = null;
  const [book, { data: summary }, { data: depot }, { data: cash }] = await Promise.all([
      fetchAllRows((r) => {
        const q = db.rpc("fn_cash_book", {
          p_depot: scope.depotId,
          p_from: fy.start,
          p_to: fy.end,
        });
        return r ? q.range(r[0], r[1]) : q;
      }).catch((e: unknown) => {
        loadError = e instanceof Error ? e.message : "Could not load the cash book.";
        return [];
      }),
      db.rpc("fn_cash_summary", {
        p_depot: scope.depotId,
        p_from: fy.start,
        p_to: fy.end,
      }),
      db
        .from("depots")
        .select("name, company_name, address, phone")
        .eq("id", scope.depotId)
        .single(),
      db.from("depot_cash").select("opening_paise").eq("depot_id", scope.depotId).single(),
    ]);

  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load the cash book.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError}</div>
        <div className="mt-1 text-ink-muted">
          If this mentions a missing function, run migration 19 in Supabase.
        </div>
      </div>
    );
  }

  const s = (summary as Record<string, number>[] | null)?.[0];

  return (
    <CashClient
      rows={(book ?? []).map((r: Record<string, unknown>) => ({
        date: r.entry_date as string,
        kind: r.kind as "opening" | "receipt" | "expense",
        mode: (r.mode as string) ?? "",
        party: (r.party as string) ?? "",
        detail: (r.detail as string) ?? "",
        inPaise: Number(r.in_paise ?? 0),
        outPaise: Number(r.out_paise ?? 0),
        running: Number(r.running_paise ?? 0),
        refId: Number(r.ref_id ?? 0),
      }))}
      summary={{
        opening: Number(s?.opening_paise ?? 0),
        cash: Number(s?.cash_recv_paise ?? 0),
        online: Number(s?.online_recv_paise ?? 0),
        tips: Number(s?.tips_paise ?? 0),
        writeoffs: Number(s?.writeoff_paise ?? 0),
        expenses: Number(s?.expense_paise ?? 0),
        closing: Number(s?.closing_paise ?? 0),
      }}
      openingSetting={Number(cash?.opening_paise ?? 0)}
      company={{
        name: (depot?.company_name as string) || (depot?.name as string) || "",
        address: (depot?.address as string) ?? "",
        phone: (depot?.phone as string) ?? "",
        show: await printHeaderEnabled(),
      }}
      isAdmin={user.role === "admin"}
      fyLabel={fy.label}
    />
  );
}
