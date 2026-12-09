"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Pencil, Plus, Printer, Search, Tags, Trash2, X } from "lucide-react";
import {
  Banner,
  Empty,
  Field,
  PageHeader,
  Pill,
  btnCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { CardList, Card } from "@/components/MobileCards";
import { formatPaise, toPaise } from "@/lib/money";
import { DateRange, KpiRow, inRange } from "@/components/DateRange";
import Pie, { PieLegend, Bars } from "@/components/Pie";
import PrintHeader from "@/components/PrintHeader";
import {
  deleteCategoryAction,
  deleteExpenseAction,
  saveCategoryAction,
  saveExpenseAction,
  toggleCategoryAction,
} from "./actions";

type Row = {
  id: number;
  date: string;
  categoryId: number;
  category: string;
  amount: number;
  note: string;
  /** 'owner' = settled from the owner's own money; depot cash did not move. */
  paidBy: "depot" | "owner";
  /**
   * Cash in hand immediately after this expense, taken from the cash book.
   * null for an owner-settled expense: no till movement, so there is no
   * balance to report and a repeated number would only mislead.
   */
  balanceAfter: number | null;
};

type Cat = { id: number; name: string; needsNote: boolean; active: boolean };

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export default function ExpensesClient({
  rows,
  company,
  categories,
  moneyInHand,
  isCurrentFY,
  openingPaise,
  isAdmin,
  fyLabel,
  today,
}: {
  rows: Row[];
  company: { name: string; address: string ; show?: boolean };
  categories: Cat[];
  moneyInHand: number;
  /** true = KPI is the live till balance; false = the (past) year's closing balance. */
  isCurrentFY: boolean;
  /** Cash in hand at the start of the year. */
  openingPaise: number;
  isAdmin: boolean;
  fyLabel: string;
  today: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [month, setMonth] = useState("");
  const [ownerOnly, setOwnerOnly] = useState(false);

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [fCat, setFCat] = useState(0);
  const [fDate, setFDate] = useState(today);
  const [fAmount, setFAmount] = useState("");
  const [fNote, setFNote] = useState("");
  const [fPaidBy, setFPaidBy] = useState<"depot" | "owner">("depot");

  // the page should open on the numbers and the register, not on charts —
  // they are a monthly review tool, not something you need on every visit
  const [charts, setCharts] = useState(false);
  const [catPanel, setCatPanel] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [newNeedsNote, setNewNeedsNote] = useState(false);

  const activeCats = categories.filter((c) => c.active);
  const months = useMemo(
    () => Array.from(new Set(rows.map((r) => r.date.slice(0, 7)))).sort().reverse(),
    [rows],
  );

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (cat && r.category !== cat) return false;
        if (ownerOnly && r.paidBy !== "owner") return false;
        if (month && !r.date.startsWith(month)) return false;
        if (!inRange(r.date, from, to)) return false;
        if (!needle) return true;
        return (
          r.category.toLowerCase().includes(needle) || r.note.toLowerCase().includes(needle)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  }, [rows, q, cat, month, from, to, ownerOnly]);

  /**
   * The register reads oldest-first, because a balance only means anything in
   * date order. The column shows the cash LEFT after each entry, not the
   * total spent: ₹3,000 in hand, spend ₹1,000 and the row reads ₹2,000; spend
   * ₹1,500 the next day and it reads ₹500.
   *
   * The list on screen still shows newest first, so the balance is worked out
   * separately and looked up by id.
   */
  const ordered = useMemo(
    () => [...shown].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id),
    [shown],
  );

  const total = shown.reduce((s2, r) => s2 + r.amount, 0);

  /**
   * Nothing about cash is worked out here any more.
   *
   * This page used to derive its own running balance from `openingPaise`
   * minus the expenses on screen. That quietly ignored receipts, supplier
   * payouts and refunds, so "Balance left" and "Money in hand" showed two
   * different numbers on the same screen and neither matched the Cash Book.
   * Both figures now come from the cash book, which is the only thing
   * entitled to say what cash in hand is.
   */
  const ownerPaidTotal = shown.reduce(
    (s2, r) => (r.paidBy === "owner" ? s2 + r.amount : s2),
    0,
  );

  /** Date of the oldest row on screen — a label for the printed sheet only. */
  const earliestShown = ordered[0]?.date ?? "";

  const biggest = shown.reduce((m, r) => (r.amount > m ? r.amount : m), 0);

  // pie by category, over whatever is currently on screen
  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of shown) m.set(r.category, (m.get(r.category) ?? 0) + r.amount);
    return [...m.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [shown]);

  // the whole year, month by month — independent of the filters above
  const byMonth = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.date.slice(0, 7), (m.get(r.date.slice(0, 7)) ?? 0) + r.amount);
    return [...m.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([ym, value]) => ({
        label: `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`,
        value,
      }));
  }, [rows]);

  function reset() {
    setEditId(null);
    setFCat(0);
    setFDate(today);
    setFAmount("");
    setFNote("");
  }

  function edit(r: Row) {
    setEditId(r.id);
    setFCat(r.categoryId);
    setFDate(r.date);
    setFAmount((r.amount / 100).toString());
    setFNote(r.note);
    setFPaidBy(r.paidBy);
    setOpen(true);
  }

  const chosenCat = categories.find((c) => c.id === fCat);
  const noteMissing = Boolean(chosenCat?.needsNote) && !fNote.trim();

  function save() {
    start(async () => {
      // a thrown action (network blip) must never look like "nothing
      // happened" — the user would re-enter and double the expense
      let res: ActionResult;
      try {
        res = await saveExpenseAction({
          id: editId ?? undefined,
          category_id: fCat,
          paid_by: fPaidBy,
          expense_date: fDate,
          amount_paise: toPaise(fAmount || "0"),
          note: fNote,
        });
      } catch (e) {
        res = {
          ok: false,
          message:
            e instanceof Error
              ? e.message
              : "Could not reach the server. Check your connection, then check the list before entering again.",
        };
      }
      setResult(res);
      if (res.ok) {
        setOpen(false);
        reset();
        router.refresh();
      }
    });
  }

  function remove(r: Row) {
    if (!confirm(`Delete this ${formatPaise(r.amount)} expense?\n\nMoney in hand will go back up.`))
      return;
    start(async () => {
      const res = await deleteExpenseAction(r.id);
      setResult(res);
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-4 [&>*:not(.print-area)]:print:hidden">
      <PageHeader title="Expenses" subtitle={`Everything paid out · ${fyLabel}`}>
        <button onClick={() => window.print()} className={btnGhostCls}>
          <span className="inline-flex items-center gap-1.5">
            <Printer size={14} /> Print register
          </span>
        </button>
        {isAdmin && (
          <button onClick={() => setCatPanel((v) => !v)} className={btnGhostCls}>
            <span className="inline-flex items-center gap-1.5">
              <Tags size={14} /> Categories
            </span>
          </button>
        )}
        <button
          onClick={() => {
            reset();
            setOpen(true);
          }}
          className={btnCls}
        >
          <span className="inline-flex items-center gap-1.5">
            <Plus size={14} /> New expense
          </span>
        </button>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      <KpiRow
        items={[
          { label: "Entries", value: String(shown.length) },
          { label: "Total spent", value: formatPaise(total), tone: "text-neg" },
          { label: "Largest single", value: formatPaise(biggest) },
          ...(ownerPaidTotal
            ? [{ label: "Paid by owner", value: formatPaise(ownerPaidTotal), tone: "text-warn" }]
            : []),
          {
            label: isCurrentFY ? "Money in hand" : "FY closing cash",
            value: formatPaise(moneyInHand),
            tone: moneyInHand < 0 ? "text-neg" : "",
          },
        ]}
      />
      <p className="text-[11px] text-ink-subtle">
        {isCurrentFY
          ? "Money in hand is the live till balance right now — the same number the dashboard shows. Switching years and coming back cannot change it. Owner-paid spending does not move it."
          : `${fyLabel} is over — this is the till balance at its close, not today's cash. Owner-paid spending does not move it.`}
      </p>

      {moneyInHand < 0 && (
        <div className="rounded-lg border border-border bg-warn-soft px-3 py-2 text-[12px] text-warn">
          Money in hand is negative. That is allowed — it usually means an opening balance has
          not been entered yet, or money was spent before it was collected.
        </div>
      )}

      {/* ── entry panel ───────────────────────────────────────────────── */}
      {open && (
        <div className="rounded-lg border border-border bg-surface p-3">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold">
              {editId ? "Edit expense" : "Record an expense"}
            </h2>
            <button onClick={() => setOpen(false)} className={btnGhostCls}>
              <X size={14} />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Category *">
              <select
                value={fCat || ""}
                onChange={(e) => setFCat(Number(e.target.value))}
                className={inputCls}
              >
                <option value="">Select…</option>
                {activeCats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Paid from *"
              hint={fPaidBy === "owner" ? "cash in hand does not move" : "out of the depot till"}
            >
              <select
                value={fPaidBy}
                onChange={(e) => setFPaidBy(e.target.value as "depot" | "owner")}
                className={inputCls}
              >
                <option value="depot">Depot cash</option>
                <option value="owner">Owner&rsquo;s own money</option>
              </select>
            </Field>

            <Field label="Date *">
              <input
                type="date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className={inputCls}
              />
            </Field>

            <Field label="Amount ₹ *" hint="cash out — expenses have no payment mode">
              <input
                value={fAmount}
                onChange={(e) => setFAmount(e.target.value)}
                placeholder="0"
                className={`${inputCls} text-right`}
              />
            </Field>

            <Field
              label={chosenCat?.needsNote ? "Note *" : "Note"}
              hint={chosenCat?.needsNote ? "required for this category" : "optional"}
            >
              <input
                value={fNote}
                onChange={(e) => setFNote(e.target.value)}
                className={inputCls}
              />
            </Field>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <span className="text-[11px] text-ink-subtle">
              {fAmount
                ? `Money in hand will fall to ${formatPaise(
                    moneyInHand - toPaise(fAmount) + (editId ? 0 : 0),
                  )}.`
                : "Every expense is cash out of the drawer."}
            </span>
            <div className="flex gap-2">
              <button onClick={() => setOpen(false)} className={btnGhostCls}>
                Cancel
              </button>
              <button
                onClick={save}
                disabled={pending || !fCat || !fAmount || noteMissing}
                className={btnCls}
              >
                {pending ? "Saving…" : editId ? "Update" : "Save expense"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── category master ───────────────────────────────────────────── */}
      {catPanel && isAdmin && (
        <div className="rounded-lg border border-border bg-surface p-3">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[13px] font-semibold">Expense categories</h2>
            <button onClick={() => setCatPanel(false)} className={btnGhostCls}>
              <X size={14} />
            </button>
          </div>

          <div className="mb-3 flex flex-wrap items-end gap-2">
            <Field label="New category">
              <input
                value={newCat}
                onChange={(e) => setNewCat(e.target.value)}
                placeholder="e.g. Loading charges"
                className={inputCls}
              />
            </Field>
            <label className="flex items-center gap-1.5 pb-2 text-[12px] text-ink-muted">
              <input
                type="checkbox"
                checked={newNeedsNote}
                onChange={(e) => setNewNeedsNote(e.target.checked)}
              />
              note required
            </label>
            <button
              onClick={() =>
                start(async () => {
                  const res = await saveCategoryAction(newCat, newNeedsNote);
                  setResult(res);
                  if (res.ok) {
                    setNewCat("");
                    setNewNeedsNote(false);
                    router.refresh();
                  }
                })
              }
              disabled={pending || !newCat.trim()}
              className={btnCls}
            >
              Add
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {categories.map((c) => (
              <span
                key={c.id}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] ${
                  c.active ? "border-border bg-bg" : "border-dashed border-border opacity-60"
                }`}
              >
                {c.name}
                {c.needsNote && <span className="text-[10px] text-ink-subtle">note</span>}
                <button
                  onClick={() =>
                    start(async () => {
                      const res = await toggleCategoryAction(c.id, !c.active);
                      setResult(res);
                      if (res.ok) router.refresh();
                    })
                  }
                  className="text-ink-subtle hover:text-brand"
                  title={c.active ? "Hide from entry" : "Use again"}
                >
                  {c.active ? "hide" : "use"}
                </button>
                <button
                  onClick={() =>
                    start(async () => {
                      const res = await deleteCategoryAction(c.id);
                      setResult(res);
                      if (res.ok) router.refresh();
                    })
                  }
                  className="text-ink-subtle hover:text-neg"
                  title="Delete"
                >
                  <Trash2 size={12} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* ── charts, folded away until asked for ──────────────────────── */}
      <div className="rounded-lg border border-border bg-surface">
        <button
          onClick={() => setCharts((v) => !v)}
          className="flex w-full items-center justify-between px-3 py-2 text-left"
        >
          <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
            Charts
            <span className="ml-1 font-normal normal-case text-ink-subtle">
              · where the money went, and month by month
            </span>
          </span>
          <ChevronDown
            size={14}
            className={`text-ink-subtle transition-transform ${charts ? "rotate-180" : ""}`}
          />
        </button>

        {charts && (
          <div className="grid gap-3 border-t border-border p-3 lg:grid-cols-2">
            <div>
              <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
                Where the money went
                <span className="ml-1 font-normal normal-case text-ink-subtle">
                  · matches the filters below
                </span>
              </h2>
              {byCategory.length === 0 ? (
                <Empty text="Nothing to split up yet." />
              ) : (
                <div className="flex flex-wrap items-center gap-4">
                  <Pie slices={byCategory} format={formatPaise} />
                  <PieLegend slices={byCategory} format={formatPaise} />
                </div>
              )}
            </div>

            <div>
              <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
                Month by month
                <span className="ml-1 font-normal normal-case text-ink-subtle">
                  · the whole of {fyLabel}
                </span>
              </h2>
              {byMonth.length === 0 ? (
                <Empty text="No expenses recorded this year yet." />
              ) : (
                <Bars rows={byMonth.map((m) => ({ ...m, tone: "bg-neg" }))} format={formatPaise} />
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── filters ───────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-end gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-subtle"
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search category or note"
            className={`${inputCls} pl-8`}
          />
        </div>

        <select value={cat} onChange={(e) => setCat(e.target.value)} className={inputCls}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>

        <select value={month} onChange={(e) => setMonth(e.target.value)} className={inputCls}>
          <option value="">All months</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {MONTHS[Number(m.slice(5, 7)) - 1]} {m.slice(0, 4)}
            </option>
          ))}
        </select>

        <DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />

        <label className="flex cursor-pointer select-none items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-[12px] text-ink-muted hover:bg-bg">
          <input
            type="checkbox"
            checked={ownerOnly}
            onChange={(e) => setOwnerOnly(e.target.checked)}
            className="h-3.5 w-3.5 accent-brand"
          />
          Owner-paid only
        </label>
      </div>

      {shown.length === 0 ? (
        <Empty title="No expenses" hint="Record one with the button above." />
      ) : (
        <>
        <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
          <table className="w-full min-w-[760px] text-[13px]">
            <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Category</th>
                <th className="px-3 py-2 font-medium">Note</th>
                <th className="px-3 py-2 text-right font-medium">Amount</th>
                <th className="px-3 py-2 text-right font-medium">Cash in hand</th>
                <th className="px-3 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((r) => (
                <tr key={r.id} className="hover:bg-surface-2">
                  <td className="tabular whitespace-nowrap px-3 py-2">{r.date}</td>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1.5">
                      {r.category}
                      {r.paidBy === "owner" && <Pill tone="warn">Owner</Pill>}
                    </span>
                  </td>
                  <td className="max-w-[280px] truncate px-3 py-2 text-ink-muted">
                    {r.note || "—"}
                  </td>
                  <td className="tabular px-3 py-2 text-right font-medium text-neg">
                    {formatPaise(r.amount)}
                  </td>
                  <td
                    className={`tabular px-3 py-2 text-right ${
                      (r.balanceAfter ?? 0) < 0 ? "text-neg" : "text-ink-muted"
                    }`}
                    title={r.balanceAfter === null ? "Paid by owner from own pocket — the till never had this money, so it does not appear here" : ""}
                  >
                    {r.balanceAfter === null ? "owner" : formatPaise(r.balanceAfter)}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {isAdmin && (
                        <>
                          <button onClick={() => edit(r)} className={btnGhostCls} title="Edit">
                            <Pencil size={14} />
                          </button>
                          <button
                            onClick={() => remove(r)}
                            disabled={pending}
                            className={btnGhostCls}
                            title="Delete"
                          >
                            <Trash2 size={14} className="text-neg" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border bg-surface-2 text-[12px] font-medium">
              <tr>
                <td colSpan={3} className="px-3 py-2">
                  {shown.length} entr{shown.length === 1 ? "y" : "ies"}
                </td>
                <td className="tabular px-3 py-2 text-right text-neg">{formatPaise(total)}</td>
                <td
                  className={`tabular px-3 py-2 text-right ${
                    moneyInHand < 0 ? "text-neg" : ""
                  }`}
                >
                  {formatPaise(moneyInHand)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <CardList>

            {shown.map((r) => (
              <Card
                key={r.id}
                title={
                  <>
                    {r.category}
                    {r.paidBy === "owner" && <Pill tone="warn">Owner</Pill>}
                  </>
                }
                subtitle={`${r.date}${r.note ? ` · ${r.note}` : ""}`}
                right={formatPaise(r.amount)}
                rightTone="text-neg"
                rightSub={
                  r.balanceAfter === null
                    ? "paid by owner — no till movement"
                    : `cash ${formatPaise(r.balanceAfter)}`
                }
                actions={
                  isAdmin && (
                    <div className="ml-auto flex gap-1">
                      <button onClick={() => edit(r)} className={btnGhostCls} title="Edit">
                        <Pencil size={14} />
                      </button>
                      <button onClick={() => remove(r)} disabled={pending} className={btnGhostCls} title="Delete">
                        <Trash2 size={14} className="text-neg" />
                      </button>
                    </div>
                  )
                }
              />
            ))}
        </CardList>
        </>
      )}

      {/* ── printed expense register ────────────────────────────────── */}
      <div className="print-area hidden">
        <PrintHeader company={{ ...company, show: company.show !== false }} />

        <div className="mb-2 flex justify-between border-y border-black py-1.5 text-[12px]">
          <div>
            <strong>Expense register</strong> ·{" "}
            {from || earliestShown || fyLabel}
            {to ? ` to ${to}` : from ? " onwards" : ` · ${fyLabel}`}
            {cat ? ` · ${cat}` : ""}
          </div>
          <div>
            Total: <strong>{formatPaise(total)}</strong>
          </div>
        </div>

        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr>
              {["Sr", "Date", "Category", "Note", "Amount", "Cash in hand"].map((h) => (
                <th key={h} className="border border-black px-1.5 py-1 text-left font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-black px-1.5 py-1" />
              <td className="border border-black px-1.5 py-1">{earliestShown}</td>
              <td colSpan={3} className="border border-black px-1.5 py-1 font-semibold">
                Opening balance in hand
              </td>
              <td className="border border-black px-1.5 py-1 text-right font-semibold">
                {formatPaise(openingPaise)}
              </td>
            </tr>
            {ordered.map((r, i) => (
              <tr key={`p${r.id}`}>
                <td className="border border-black px-1.5 py-1">{i + 1}</td>
                <td className="border border-black px-1.5 py-1">{r.date}</td>
                <td className="border border-black px-1.5 py-1">
                  {r.paidBy === "owner" ? `${r.category} (owner)` : r.category}
                </td>
                <td className="border border-black px-1.5 py-1">{r.note}</td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {formatPaise(r.amount)}
                </td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {r.balanceAfter === null ? "—" : formatPaise(r.balanceAfter)}
                </td>
              </tr>
            ))}
            <tr>
              <td colSpan={4} className="border border-black px-1.5 py-1 font-semibold">
                Total for this range
              </td>
              <td className="border border-black px-1.5 py-1 text-right font-semibold">
                {formatPaise(total)}
              </td>
              <td className="border border-black px-1.5 py-1 text-right font-semibold">
                {formatPaise(moneyInHand)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
