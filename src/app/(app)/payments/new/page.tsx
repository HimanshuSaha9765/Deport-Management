import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/supabase/admin";
import { getScope } from "@/lib/scope";
import PaymentForm from "./PaymentForm";

export const dynamic = "force-dynamic";

export default async function NewPaymentPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  const user = await requireUser();
  const scope = await getScope(user);
  const { edit } = await searchParams;

  let existing: {
    id: number;
    customer_id: number;
    pay_date: string;
    mode_id: number;
    amount_paise: number;
    roundoff_paise: number;
    strategy: string;
    note: string | null;
    depot_id: number;
    payment_allocations: { bill_id: number }[];
  } | null = null;

  if (edit) {
    const { data, error: recErr } = await db
      .from("payments")
      .select(
        "id, customer_id, pay_date, mode_id, amount_paise, roundoff_paise, strategy, note, depot_id, payment_allocations(bill_id)",
      )
      .eq("id", Number(edit))
      .single();
    if (recErr && recErr.code !== "PGRST116") throw new Error(recErr.message);
    if (!data || data.depot_id !== scope.depotId) notFound();
    existing = data;
  }

  const [custRes, modeRes, setRes, balRes] = await Promise.all([
      db
        .from("customers")
        .select("id, name, phone")
        .eq("depot_id", scope.depotId)
        .eq("is_active", true)
        .order("name"),
      db.from("payment_modes").select("id, name, kind").eq("is_active", true).order("name"),
      db.from("settings").select("roundoff_limit_paise").single(),
    db.from("customer_balances").select("customer_id, outstanding_paise, advance_paise"),
  ]);

  const loadError = custRes.error ?? modeRes.error ?? setRes.error ?? balRes.error ?? null;
  if (loadError) {
    return (
      <div className="rounded-lg border border-neg bg-neg-soft px-3 py-2 text-[13px] text-neg">
        <strong>Could not load the payment form.</strong>
        <div className="mt-1 font-mono text-[11px]">{loadError.message}</div>
      </div>
    );
  }

  const customers = custRes.data;
  const modes = modeRes.data;
  const settings = setRes.data;
  const balances = balRes.data;

  const dueBy = Object.fromEntries(
    (balances ?? []).map((b) => [b.customer_id, b.outstanding_paise]),
  );

  // credit already sitting with you — from an unrefunded return or an
  // overpayment. Without it on screen the user cannot tell why a customer
  // who "owes" nothing still has bills open.
  const advanceBy = Object.fromEntries(
    (balances ?? []).map((b) => [b.customer_id, b.advance_paise ?? 0]),
  );

  return (
    <PaymentForm
      depotName={scope.depotName}
      customers={(customers ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        outstanding: dueBy[c.id] ?? 0,
        advance: advanceBy[c.id] ?? 0,
      }))}
      modes={modes ?? []}
      roundoffLimit={settings?.roundoff_limit_paise ?? 2000}
      existing={
        existing && {
          id: existing.id,
          customerId: existing.customer_id,
          payDate: existing.pay_date,
          modeId: existing.mode_id,
          amount: (existing.amount_paise / 100).toFixed(2),
          roundoff: existing.roundoff_paise
            ? (existing.roundoff_paise / 100).toFixed(2)
            : "",
          strategy: existing.strategy as "fifo" | "specific",
          note: existing.note ?? "",
          billIds: (existing.payment_allocations ?? []).map((a) => a.bill_id),
        }
      }
    />
  );
}
