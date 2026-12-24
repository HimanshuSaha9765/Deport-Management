"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Printer, Search, Trash2, Trophy } from "lucide-react";
import { Empty, Field, PageHeader, btnCls, btnGhostCls, inputCls } from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { saveOfferAction, deleteOfferAction } from "./actions";
import { formatPaise, toPaise } from "@/lib/money";
import { KpiRow } from "@/components/DateRange";
import PrintHeader from "@/components/PrintHeader";

type Row = {
  id: number;
  name: string;
  phone: string;
  beforeBilled: number;
  beforePaid: number;
  beforePending: number;
  windowBilled: number;
  windowPaid: number;
  windowPending: number;
  allClear: boolean;
};

type OfferTier = { id: number; amountPaise: number; colour: string };
type RankedTier = OfferTier & { label: string };

/** One customer's figures for ONE discount percent (fn_offer_winners_split). */
type Group = {
  customerId: number;
  name: string;
  phone: string;
  openingDue: number;
  pct: number;
  beforeBilled: number;
  beforeDue: number;
  winBilled: number;
  winDue: number;
};

/** Named colours, so a tier reads the same on screen, in print and in talk. */
const COLOURS: { id: string; label: string; swatch: string; row: string; text: string }[] = [
  { id: "green", label: "Green", swatch: "#15803d", row: "bg-pos-soft/50", text: "text-pos" },
  { id: "blue", label: "Blue", swatch: "#2563eb", row: "bg-brand-soft/60", text: "text-brand" },
  { id: "gold", label: "Gold", swatch: "#b45309", row: "bg-warn-soft/60", text: "text-warn" },
  { id: "purple", label: "Purple", swatch: "#7c3aed", row: "bg-bg", text: "text-ink" },
  { id: "red", label: "Red", swatch: "#dc2626", row: "bg-neg-soft/50", text: "text-neg" },
];

const RANGE_KEY = "offer-winner-range";

export default function OfferWinnerClient({
  groups,
  tiers,
  from,
  to,
  earliest,
  company,
}: {
  groups: Group[];
  tiers: OfferTier[];
  from: string;
  to: string;
  earliest: string;
  company: { name: string; address: string ; show?: boolean };
}) {
  const router = useRouter();

  const [dFrom, setDFrom] = useState(from);
  const [dTo, setDTo] = useState(to);
  const [restored, setRestored] = useState(false);
  const [q, setQ] = useState("");
  const [onlyWinners, setOnlyWinners] = useState(false);

  // tiers are a RECORD in the database (Request 20) — created by the admin,
  // shown on every device, kept until the admin removes it
  const [tAmount, setTAmount] = useState("");
  const [tColour, setTColour] = useState("green");
  const [pending, startTransition] = useTransition();

  // discount filter (Request 20): TICK a percent to EXCLUDE those discounted
  // bills from every figure. Tick nothing → everything counts, exactly as
  // before this filter existed.
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const discountPcts = useMemo(
    () =>
      Array.from(new Set(groups.map((g) => g.pct).filter((p) => p > 0))).sort((a, b) => a - b),
    [groups],
  );

  /**
   * Aggregate the per-discount groups into the familiar customer rows,
   * leaving out every ticked percent. billed − due = what actually landed on
   * those bills, so "paid in window" follows the ticks the same way the
   * bill amounts do — a payment counts only as far as it paid NON-excluded
   * bills.
   */
  const rows = useMemo<Row[]>(() => {
    const by = new Map<number, Row>();
    for (const g of groups) {
      if (skip.has(String(g.pct))) continue;
      let r = by.get(g.customerId);
      if (!r) {
        r = {
          id: g.customerId,
          name: g.name,
          phone: g.phone,
          beforeBilled: 0,
          beforePaid: 0,
          beforePending: g.openingDue,
          windowBilled: 0,
          windowPaid: 0,
          windowPending: 0,
          allClear: false,
        };
        by.set(g.customerId, r);
      }
      r.beforeBilled += g.beforeBilled;
      r.beforePending += g.beforeDue;
      r.windowBilled += g.winBilled;
      r.windowPending += g.winDue;
    }
    const out = [...by.values()];
    for (const r of out) {
      r.beforePaid = r.beforeBilled - r.beforePending;
      r.windowPaid = r.windowBilled - r.windowPending;
      r.allClear =
        r.windowPending === 0 && r.beforePending === 0 && r.windowBilled > 0;
    }
    return out;
  }, [groups, skip]);

  /**
   * Tiers AND the date range survive a reload, a navigation away and a return.
   * Re-entering the same offer period every time you glance at the page is
   * busywork — the window only changes when the user changes it.
   *
   * The range is restored by pushing it back into the URL, because the figures
   * are worked out on the server from the query string.
   */
  useEffect(() => {
    try {
      const rawRange = localStorage.getItem(RANGE_KEY);
      if (rawRange) {
        const saved = JSON.parse(rawRange) as { from?: string; to?: string };
        if (saved.from && saved.to && (saved.from !== from || saved.to !== to)) {
          setDFrom(saved.from);
          setDTo(saved.to);
          router.replace(`/offer-winner?from=${saved.from}&to=${saved.to}`);
          return;
        }
      }
    } catch {
      /* a broken draft is not worth crashing over */
    }
    setRestored(true);
    // run once on mount: this is a restore, not a sync
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // only remember a range the user actually applied
  useEffect(() => {
    if (!restored) return;
    localStorage.setItem(RANGE_KEY, JSON.stringify({ from, to }));
  }, [from, to, restored]);

  /** Highest tier the customer clears, or null. Ranked by amount, biggest first. */
  const ranked = useMemo<RankedTier[]>(
    () =>
      [...tiers]
        .sort((a, b) => b.amountPaise - a.amountPaise)
        .map((t) => ({
          ...t,
          label: COLOURS.find((c) => c.id === t.colour)?.label ?? t.colour,
        })),
    [tiers],
  );

  function tierFor(r: Row): RankedTier | null {
    if (!r.allClear) return null;
    return ranked.find((t) => r.windowBilled >= t.amountPaise) ?? null;
  }

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyWinners && !tierFor(r)) return false;
      if (!needle) return true;
      return r.name.toLowerCase().includes(needle) || r.phone.includes(needle);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, onlyWinners, ranked]);

  const winners = shown.filter((r) => tierFor(r));
  const windowTotal = shown.reduce((s, r) => s + r.windowBilled, 0);
  const stillOwed = shown.reduce((s, r) => s + r.windowPending + r.beforePending, 0);

  function apply() {
    localStorage.setItem(RANGE_KEY, JSON.stringify({ from: dFrom, to: dTo }));
    setRestored(true);
    router.push(`/offer-winner?from=${dFrom}&to=${dTo}`);
  }

  function addTier() {
    const paise = toPaise(tAmount || "0");
    if (paise <= 0) return;
    startTransition(async () => {
      await saveOfferAction({ amount_paise: paise, colour: tColour });
      router.refresh();
    });
    setTAmount("");
  }

  function removeTier(id: number) {
    startTransition(async () => {
      await deleteOfferAction(id);
      router.refresh();
    });
  }

  const colourOf = (id: string) => COLOURS.find((c) => c.id === id) ?? COLOURS[0];

  return (
    <div className="space-y-4">
      <div className="no-print space-y-4">
        <PageHeader
          title="Offer winner"
          subtitle="Who has earned the offer, on purchases and a clean account"
        >
          <button onClick={() => window.print()} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Printer size={14} /> Save as PDF
            </span>
          </button>
        </PageHeader>

        {/* ── window ─────────────────────────────────────────────────── */}
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface p-3">
          <Field label="Offer runs from">
            <input
              type="date"
              value={dFrom}
              onChange={(e) => setDFrom(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="to">
            <input
              type="date"
              value={dTo}
              onChange={(e) => setDTo(e.target.value)}
              className={inputCls}
            />
          </Field>
          <button onClick={apply} className={btnCls}>
            Apply
          </button>
          <p className="pb-2 text-[11px] text-ink-subtle">
            Earlier dues are counted from <strong>{earliest}</strong> — the start of the
            financial year this window begins in, so a window crossing 31 March still sees
            last year&rsquo;s bills.
          </p>
        </div>

        {/* ── tiers ──────────────────────────────────────────────────── */}
        <div className="rounded-lg border border-border bg-surface p-3">
          <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
            Offer tiers — saved here for everyone, on every device
          </h2>

          <div className="flex flex-wrap items-end gap-2">
            <Field label="Purchase at least ₹">
              <input
                value={tAmount}
                onChange={(e) => setTAmount(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addTier()}
                placeholder="50000"
                className={`${inputCls} w-32 text-right`}
              />
            </Field>
            <Field label="Colour">
              <select
                value={tColour}
                onChange={(e) => setTColour(e.target.value)}
                className={inputCls}
              >
                {COLOURS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <button onClick={addTier} disabled={!tAmount} className={btnCls}>
              <span className="inline-flex items-center gap-1.5">
                <Plus size={14} /> Add tier
              </span>
            </button>
          </div>

          {tiers.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {ranked.map((t) => (
                <span
                  key={t.id}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-bg px-2 py-1 text-[12px]"
                >
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm"
                    style={{ background: colourOf(t.colour).swatch }}
                  />
                  {t.label} from {formatPaise(t.amountPaise)}
                  <button
                    onClick={() => removeTier(t.id)}
                    disabled={pending}
                    className="text-ink-subtle hover:text-neg"
                  >
                    <Trash2 size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          {tiers.length === 0 && (
            <p className="mt-2 text-[11px] text-ink-subtle">
              Add at least one tier. A customer wins the highest tier their purchases in the
              window reach — but only if every bill in the window is paid and nothing is
              pending from before.
            </p>
          )}
        </div>

        <KpiRow
          items={[
            { label: "Customers", value: String(shown.length) },
            { label: "Winners", value: String(winners.length), tone: "text-pos" },
            { label: "Bought in window", value: formatPaise(windowTotal) },
            { label: "Still owed", value: formatPaise(stillOwed), tone: "text-neg" },
          ]}
        />

        <div className="flex flex-wrap items-end gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle"
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search customer"
              className={`${inputCls} pl-8`}
            />
          </div>
          <label className="flex items-center gap-1.5 pb-2 text-[12px] text-ink-muted">
            <input
              type="checkbox"
              checked={onlyWinners}
              onChange={(e) => setOnlyWinners(e.target.checked)}
            />
            winners only
          </label>
        </div>

        {discountPcts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface p-3">
            <span className="text-[11px] uppercase tracking-wide text-ink-subtle">
              Exclude discounted bills
            </span>
            {discountPcts.map((p) => {
              const on = skip.has(String(p));
              return (
                <button
                  key={p}
                  onClick={() =>
                    setSkip((s) => {
                      const n = new Set(s);
                      if (n.has(String(p))) n.delete(String(p));
                      else n.add(String(p));
                      return n;
                    })
                  }
                  className={`rounded-md border px-2.5 py-1 text-[12px] ${
                    on
                      ? "border-brand bg-brand-soft text-brand"
                      : "border-border text-ink-muted hover:bg-bg"
                  }`}
                >
                  {on ? "✓ " : ""}{p}%
                </button>
              );
            })}
            {skip.size > 0 && (
              <button
                onClick={() => setSkip(new Set())}
                className="text-[12px] text-ink-muted underline-offset-2 hover:underline"
              >
                clear
              </button>
            )}
            <span className="text-[11px] text-ink-subtle">
              a ticked % leaves those bills out of the amounts below
            </span>
          </div>
        )}

        {shown.length === 0 ? (
          <Empty title="Nobody bought in this window" hint="Widen the dates above." />
        ) : (
          <>
          <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
            <table className="w-full min-w-[1040px] text-[13px]">
              <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Customer</th>
                  <th className="px-3 py-2 text-right font-medium">Bought before</th>
                  <th className="px-3 py-2 text-right font-medium">Paid before</th>
                  <th className="px-3 py-2 text-right font-medium">Pending before</th>
                  <th className="px-3 py-2 text-right font-medium">Bought in window</th>
                  <th className="px-3 py-2 text-right font-medium">Paid in window</th>
                  <th className="px-3 py-2 text-right font-medium">Remaining</th>
                  <th className="px-3 py-2 font-medium">Offer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((r) => {
                  const tier = tierFor(r);
                  const c = tier ? colourOf(tier.colour) : null;
                  return (
                    <tr key={r.id} className={c ? c.row : "hover:bg-surface-2"}>
                      <td className="px-3 py-2">
                        <div className="font-medium">{r.name}</div>
                        {r.phone && (
                          <div className="text-[11px] text-ink-subtle">{r.phone}</div>
                        )}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-ink-muted">
                        {formatPaise(r.beforeBilled)}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-pos">
                        {formatPaise(r.beforePaid)}
                      </td>
                      <td
                        className={`tabular px-3 py-2 text-right ${
                          r.beforePending > 0 ? "font-medium text-neg" : "text-ink-subtle"
                        }`}
                      >
                        {r.beforePending ? formatPaise(r.beforePending) : "—"}
                      </td>
                      <td className="tabular px-3 py-2 text-right font-medium">
                        {formatPaise(r.windowBilled)}
                      </td>
                      <td className="tabular px-3 py-2 text-right text-pos">
                        {formatPaise(r.windowPaid)}
                      </td>
                      <td
                        className={`tabular px-3 py-2 text-right ${
                          r.windowPending > 0 ? "font-medium text-neg" : "text-ink-subtle"
                        }`}
                      >
                        {r.windowPending ? formatPaise(r.windowPending) : "—"}
                      </td>
                      <td className="px-3 py-2">
                        {tier ? (
                          <span
                            className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] font-semibold text-white"
                            style={{ background: c!.swatch }}
                          >
                            <Trophy size={11} /> {tier.label}
                          </span>
                        ) : (
                          <span className="text-[11px] text-ink-subtle">
                            {r.windowPending > 0 || r.beforePending > 0
                              ? "not cleared"
                              : tiers.length === 0
                                ? "set a tier"
                                : "below tier"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <CardList>

                {shown.map((r) => {
                  const tier = tierFor(r);
                  const c = tier ? colourOf(tier.colour) : null;
                  return (
                    <Card
                      key={r.id}
                      title={r.name}
                      subtitle={r.phone ?? ""}
                      right={formatPaise(r.windowBilled)}
                      rightSub={`remaining ${r.windowPending ? formatPaise(r.windowPending) : "—"}`}
                      className={c ? c.row : ""}
                      lines={
                        <>
                          {tier ? (
                            <span
                              className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] font-semibold text-white"
                              style={{ background: c!.swatch }}
                            >
                              <Trophy size={11} /> {tier.label}
                            </span>
                          ) : (
                            <span>no offer tier</span>
                          )}
                          <span>before: bought {formatPaise(r.beforeBilled)} · paid {formatPaise(r.beforePaid)}</span>
                          <span>
                            pending before {r.beforePending ? formatPaise(r.beforePending) : "—"} · paid in
                            window {formatPaise(r.windowPaid)}
                          </span>
                        </>
                      }
                    />
                  );
                })}
          </CardList>
          </>
        )}
      </div>

      {/* ── PDF ──────────────────────────────────────────────────────── */}
      <div className="print-area hidden">
        <PrintHeader company={{ ...company, show: company.show !== false }} />
        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>Offer winners</strong> · {from} to {to}
          </div>
          <div>
            {winners.length} winner{winners.length === 1 ? "" : "s"}
          </div>
        </div>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {[
                "Customer", "Bought before", "Pending before", "Bought in window",
                "Paid in window", "Remaining", "Offer",
              ].map((h) => (
                <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const tier = tierFor(r);
              return (
                <tr key={`p${r.id}`}>
                  <td className="border border-black px-1.5 py-1">{r.name}</td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(r.beforeBilled)}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(r.beforePending)}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(r.windowBilled)}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(r.windowPaid)}
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right">
                    {formatPaise(r.windowPending)}
                  </td>
                  <td className="border border-black px-1.5 py-1 font-semibold">
                    {tier ? tier.label : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
