"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  Banner,
  Empty,
  Field,
  PageHeader,
  Pill,
  btnCls,
  btnDangerCls,
  btnGhostCls,
  inputCls,
  type ActionResult,
} from "@/components/ui";
import { formatPaise } from "@/lib/money";
import {
  completeReminderAction,
  deleteReminderAction,
  saveReminderAction,
  snoozeAlertAction,
  unsnoozeAlertAction,
} from "./actions";

type Alert = {
  key: string;
  kind: string;
  severity: string;
  title: string;
  body: string;
  href: string;
  whenAt: string;
  days: number;
  amount: number;
};

type Reminder = {
  id: number;
  title: string;
  note: string;
  dueAt: string;
  doneAt: string | null;
  overdue: boolean;
};

type Snoozed = { key: string; label: string; until: string };

const KIND_LABEL: Record<string, string> = {
  overdue: "overdue bill",
  due_soon: "due soon",
  reminder: "reminder",
  low_stock: "low stock",
  negative_cash: "cash",
};

const TONE: Record<string, "neg" | "warn" | "brand"> = {
  high: "neg",
  warn: "warn",
  info: "brand",
};

/** A datetime-local input wants local wall-clock, not a UTC ISO string. */
function toLocalInput(d: Date) {
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function when(iso: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Quick snooze buttons, so the common case never needs the date picker. */
const QUICK: { label: string; add: () => Date }[] = [
  {
    label: "Tomorrow 9am",
    add: () => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d;
    },
  },
  {
    label: "In 3 days",
    add: () => {
      const d = new Date();
      d.setDate(d.getDate() + 3);
      d.setHours(9, 0, 0, 0);
      return d;
    },
  },
  {
    label: "Next week",
    add: () => {
      const d = new Date();
      d.setDate(d.getDate() + 7);
      d.setHours(9, 0, 0, 0);
      return d;
    },
  },
];

export default function NotificationsClient({
  depotName,
  alerts,
  reminders,
  snoozed,
}: {
  depotName: string;
  alerts: Alert[];
  reminders: Reminder[];
  snoozed: Snoozed[];
}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);

  const [tab, setTab] = useState<"alerts" | "reminders" | "snoozed">("alerts");
  const [filter, setFilter] = useState("all");

  // which alert has its snooze panel open, and what time is typed into it
  const [snoozing, setSnoozing] = useState<string | null>(null);
  const [snoozeAt, setSnoozeAt] = useState("");

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [fTitle, setFTitle] = useState("");
  const [fNote, setFNote] = useState("");
  const [fDue, setFDue] = useState("");
  const [showDone, setShowDone] = useState(false);

  const kinds = useMemo(() => {
    const seen = new Map<string, number>();
    for (const a of alerts) seen.set(a.kind, (seen.get(a.kind) ?? 0) + 1);
    return [...seen.entries()];
  }, [alerts]);

  const shown = useMemo(
    () => (filter === "all" ? alerts : alerts.filter((a) => a.kind === filter)),
    [alerts, filter],
  );

  const openReminders = reminders.filter((r) => !r.doneAt);
  const listedReminders = showDone ? reminders : openReminders;

  const high = alerts.filter((a) => a.severity === "high").length;
  const owed = alerts
    .filter((a) => a.kind === "overdue")
    .reduce((s, a) => s + a.amount, 0);

  function run(fn: () => Promise<ActionResult>, after?: () => void) {
    start(async () => {
      const res = await fn();
      setResult(res);
      if (res.ok) {
        after?.();
        router.refresh();
      }
    });
  }

  function doSnooze(key: string, at: Date) {
    run(
      () => snoozeAlertAction(key, toLocalInput(at)),
      () => {
        setSnoozing(null);
        setSnoozeAt("");
      },
    );
  }

  function openNew() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
    setEditId(null);
    setFTitle("");
    setFNote("");
    setFDue(toLocalInput(d));
    setOpen(true);
  }

  function openEdit(r: Reminder) {
    setEditId(r.id);
    setFTitle(r.title);
    setFNote(r.note);
    setFDue(toLocalInput(new Date(r.dueAt)));
    setOpen(true);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notifications"
        subtitle={`${depotName} · ${alerts.length} wanting attention, ${openReminders.length} reminder${
          openReminders.length === 1 ? "" : "s"
        } open`}
      >
        <button onClick={openNew} className={btnCls}>
          <span className="inline-flex items-center gap-1.5">
            <Plus size={14} /> New reminder
          </span>
        </button>
      </PageHeader>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      {/* ── headline numbers ──────────────────────────────────────────── */}
      <div className="grid gap-px overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-3">
        {[
          { label: "Needs attention", value: String(alerts.length), tone: "" },
          {
            label: "Urgent",
            value: String(high),
            tone: high > 0 ? "text-neg" : "",
          },
          {
            label: "Overdue money",
            value: formatPaise(owed),
            tone: owed > 0 ? "text-neg" : "",
          },
        ].map((c) => (
          <div key={c.label} className="bg-surface px-3 py-2.5">
            <div className="text-[11px] uppercase tracking-wide text-ink-subtle">
              {c.label}
            </div>
            <div className={`tabular mt-1 text-[17px] font-semibold ${c.tone}`}>
              {c.value}
            </div>
          </div>
        ))}
      </div>

      {/* ── tabs ──────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-1.5 border-b border-border">
        {(
          [
            ["alerts", `Alerts (${alerts.length})`],
            ["reminders", `My reminders (${openReminders.length})`],
            ["snoozed", `Snoozed (${snoozed.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={
              tab === id
                ? "-mb-px border-b-2 border-brand px-3 py-2 text-[13px] font-medium text-brand"
                : "-mb-px border-b-2 border-transparent px-3 py-2 text-[13px] text-ink-muted hover:text-ink"
            }
          >
            {label}
          </button>
        ))}
      </div>

      {/* ═══ ALERTS ═══════════════════════════════════════════════════════ */}
      {tab === "alerts" && (
        <div className="space-y-3">
          {kinds.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setFilter("all")}
                className={
                  filter === "all"
                    ? "rounded-md border border-brand bg-brand px-2.5 py-1 text-[12px] font-medium text-white"
                    : "rounded-md border border-border bg-surface px-2.5 py-1 text-[12px] text-ink-muted hover:border-brand"
                }
              >
                Everything
              </button>
              {kinds.map(([k, count]) => (
                <button
                  key={k}
                  onClick={() => setFilter(k)}
                  className={
                    filter === k
                      ? "rounded-md border border-brand bg-brand px-2.5 py-1 text-[12px] font-medium text-white"
                      : "rounded-md border border-border bg-surface px-2.5 py-1 text-[12px] text-ink-muted hover:border-brand"
                  }
                >
                  {KIND_LABEL[k] ?? k} ({count})
                </button>
              ))}
            </div>
          )}

          {shown.length === 0 ? (
            <Empty
              title="Nothing needs you"
              hint="No overdue bills, no low stock, no reminders due. Alerts appear here on their own."
            />
          ) : (
            <div className="space-y-2">
              {shown.map((a) => (
                <div
                  key={a.key}
                  className={`rounded-lg border bg-surface p-3 ${
                    a.severity === "high" ? "border-neg" : "border-border"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {a.severity === "high" ? (
                          <AlertTriangle size={14} className="text-neg" />
                        ) : (
                          <Bell size={14} className="text-ink-subtle" />
                        )}
                        <span className="text-[13px] font-medium">
                          {a.title}
                        </span>
                        <Pill tone={TONE[a.severity] ?? "brand"}>
                          {KIND_LABEL[a.kind] ?? a.kind}
                        </Pill>
                      </div>
                      <div className="mt-1 text-[12px] text-ink-muted">
                        {a.body}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {a.href && a.href !== "/notifications" && (
                        <Link href={a.href} className={btnGhostCls}>
                          Open
                        </Link>
                      )}
                      <button
                        onClick={() => {
                          const d = new Date();
                          d.setDate(d.getDate() + 1);
                          d.setHours(9, 0, 0, 0);
                          setSnoozing(snoozing === a.key ? null : a.key);
                          setSnoozeAt(toLocalInput(d));
                        }}
                        className={btnGhostCls}
                        disabled={busy}
                      >
                        Snooze
                      </button>
                    </div>
                  </div>

                  {/* snooze panel — quick choices first, exact time if wanted */}
                  {snoozing === a.key && (
                    <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
                      {QUICK.map((q) => (
                        <button
                          key={q.label}
                          onClick={() => doSnooze(a.key, q.add())}
                          className={btnGhostCls}
                          disabled={busy}
                        >
                          {q.label}
                        </button>
                      ))}
                      <label className="block">
                        <span className="mb-1 block text-[11px] text-ink-muted">
                          Or pick a time
                        </span>
                        <input
                          type="datetime-local"
                          value={snoozeAt}
                          onChange={(e) => setSnoozeAt(e.target.value)}
                          className={inputCls}
                        />
                      </label>
                      <button
                        onClick={() =>
                          run(
                            () => snoozeAlertAction(a.key, snoozeAt),
                            () => {
                              setSnoozing(null);
                              setSnoozeAt("");
                            },
                          )
                        }
                        className={btnCls}
                        disabled={busy || !snoozeAt}
                      >
                        Hide until then
                      </button>
                      <button
                        onClick={() => setSnoozing(null)}
                        className={btnGhostCls}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ═══ REMINDERS ════════════════════════════════════════════════════ */}
      {tab === "reminders" && (
        <div className="space-y-3">
          {open && (
            <div className="rounded-lg border border-border bg-surface p-3">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[13px] font-semibold">
                  {editId ? "Edit reminder" : "New reminder"}
                </h2>
                <button onClick={() => setOpen(false)} className={btnGhostCls}>
                  <X size={14} />
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="About *">
                  <input
                    value={fTitle}
                    onChange={(e) => setFTitle(e.target.value)}
                    placeholder="Call Samir Hardware"
                    className={inputCls}
                  />
                </Field>
                <Field label="Remind me at *" hint="Date and time, your clock">
                  <input
                    type="datetime-local"
                    value={fDue}
                    onChange={(e) => setFDue(e.target.value)}
                    className={inputCls}
                  />
                </Field>
                <Field label="Note">
                  <input
                    value={fNote}
                    onChange={(e) => setFNote(e.target.value)}
                    placeholder="Anything worth writing down"
                    className={inputCls}
                  />
                </Field>
              </div>

              <div className="mt-3 flex gap-2">
                <button
                  onClick={() =>
                    run(
                      () =>
                        saveReminderAction({
                          id: editId ?? undefined,
                          title: fTitle,
                          note: fNote,
                          dueAt: fDue,
                        }),
                      () => setOpen(false),
                    )
                  }
                  className={btnCls}
                  disabled={busy || !fTitle.trim() || !fDue}
                >
                  {editId ? "Save changes" : "Set reminder"}
                </button>
                <button onClick={() => setOpen(false)} className={btnGhostCls}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-[12px] text-ink-muted">
            <input
              type="checkbox"
              checked={showDone}
              onChange={(e) => setShowDone(e.target.checked)}
            />
            Show finished reminders
          </label>

          {listedReminders.length === 0 ? (
            <Empty
              title="No reminders"
              hint="Write yourself a note with a date and time, and it will show up as an alert when it is due."
            />
          ) : (
            <div className="space-y-2">
              {listedReminders.map((r) => (
                <div
                  key={r.id}
                  className={`rounded-lg border bg-surface p-3 ${
                    r.doneAt
                      ? "border-border opacity-60"
                      : r.overdue
                        ? "border-warn"
                        : "border-border"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[13px] font-medium ${
                            r.doneAt ? "line-through text-ink-muted" : ""
                          }`}
                        >
                          {r.title}
                        </span>
                        {r.doneAt ? (
                          <Pill tone="muted">done</Pill>
                        ) : r.overdue ? (
                          <Pill tone="warn">due</Pill>
                        ) : null}
                      </div>
                      <div className="mt-1 text-[12px] text-ink-muted">
                        {when(r.dueAt)}
                        {r.note ? ` · ${r.note}` : ""}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        onClick={() =>
                          run(() => completeReminderAction(r.id, !r.doneAt))
                        }
                        className={btnGhostCls}
                        disabled={busy}
                        title={r.doneAt ? "Reopen" : "Mark done"}
                      >
                        {r.doneAt ? (
                          <RotateCcw size={14} />
                        ) : (
                          <Check size={14} />
                        )}
                      </button>
                      <button
                        onClick={() => openEdit(r)}
                        className={btnGhostCls}
                        disabled={busy}
                        title="Edit"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`Delete the reminder "${r.title}"?`))
                            run(() => deleteReminderAction(r.id));
                        }}
                        className={btnDangerCls}
                        disabled={busy}
                        title="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ═══ SNOOZED ══════════════════════════════════════════════════════ */}
      {tab === "snoozed" && (
        <div className="space-y-3">
          <p className="text-[12px] text-ink-muted">
            Hidden for now, and coming back on their own. Nothing is ever lost —
            bring one back early if you want it in front of you again.
          </p>

          {snoozed.length === 0 ? (
            <Empty
              title="Nothing snoozed"
              hint="Everything is on the alerts list."
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border bg-surface">
              <table className="w-full min-w-[520px] text-[13px]">
                <thead className="bg-surface-2 text-left text-[12px] text-ink-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">What</th>
                    <th className="px-3 py-2 font-medium">Comes back</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {snoozed.map((s) => (
                    <tr key={s.key} className="hover:bg-surface-2">
                      <td className="px-3 py-2">{s.label}</td>
                      <td className="tabular whitespace-nowrap px-3 py-2 text-ink-muted">
                        {when(s.until)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          onClick={() => run(() => unsnoozeAlertAction(s.key))}
                          className={btnGhostCls}
                          disabled={busy}
                        >
                          Bring back
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
