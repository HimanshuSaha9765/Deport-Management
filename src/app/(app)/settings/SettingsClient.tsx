"use client";

import { useState, useTransition } from "react";
import { Check, Copy, KeyRound, Plus, Trash2, X } from "lucide-react";
import {
  changeOwnPasswordAction,
  createUserAction,
  deleteUserAction,
  resetPasswordAction,
  saveDepotAction,
  deleteExpenseCategoryAction,
  deletePaymentModeAction,
  saveExpenseCategoryAction,
  savePaymentModeAction,
  saveSettingsAction,
  setDepotActiveAction,
  setUserActiveAction,
  setUserDepotsAction,
  type ActionResult,
} from "./actions";

type UserRow = {
  id: string;
  username: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
  depotIds: number[];
};

type DepotRow = {
  id: number;
  code: string;
  name: string;
  company_name: string;
  address: string | null;
  phone: string | null;
  is_active: boolean;
};

type SettingsRow = {
  default_credit_days: number;
  roundoff_limit_paise: number;
  idle_logout_minutes: number | null;
  print_company_header: boolean | null;
} | null;

type ModeRow = { id: number; name: string; kind: string; is_active: boolean };
type ExpCatRow = {
  id: number;
  name: string;
  needs_note: boolean;
  is_active: boolean;
  cost_type?: string;
  kind?: string;
};

const COST_TYPES = [
  { v: "other", label: "Other / general" },
  { v: "rent", label: "Rent" },
  { v: "transport", label: "Transport" },
  { v: "salary", label: "Salary & wages" },
  { v: "electricity", label: "Electricity & fuel" },
  { v: "misc", label: "Miscellaneous" },
] as const;

const TABS = ["Users", "Depots", "Lists", "General"] as const;

export default function SettingsClient({
  users,
  depots,
  settings,
  modes,
  expenseCategories,
}: {
  users: UserRow[];
  depots: DepotRow[];
  settings: SettingsRow;
  modes: ModeRow[];
  expenseCategories: ExpCatRow[];
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Users");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: (fd: FormData) => Promise<ActionResult>) => (fd: FormData) =>
    start(async () => setResult(await fn(fd)));

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="text-xl font-semibold tracking-tight">Settings</h1>

      <div className="flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-3 py-2 text-[13px] font-medium ${
              tab === t
                ? "border-brand text-brand"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {result && <Banner result={result} onClose={() => setResult(null)} />}

      {tab === "Users" && (
        <UsersTab users={users} depots={depots} run={run} pending={pending} />
      )}
      {tab === "Depots" && (
        <DepotsTab depots={depots} run={run} pending={pending} />
      )}
      {tab === "Lists" && (
        <ListsTab
          modes={modes}
          expenseCategories={expenseCategories}
          run={run}
          pending={pending}
        />
      )}
      {tab === "General" && (
        <GeneralTab settings={settings} run={run} pending={pending} />
      )}
    </div>
  );
}

/* ───────────────────── shared bits ───────────────────── */

function Banner({
  result,
  onClose,
}: {
  result: ActionResult;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div
      className={`rounded-md border px-3 py-2.5 text-[13px] ${
        result.ok
          ? "border-pos/30 bg-pos-soft text-pos"
          : "border-neg/30 bg-neg-soft text-neg"
      }`}
    >
      <div className="flex items-start gap-2">
        <span className="flex-1">{result.message}</span>
        <button onClick={onClose} aria-label="Dismiss">
          <X size={15} />
        </button>
      </div>
      {result.password && (
        <div className="mt-2 flex items-center gap-2 rounded border border-pos/30 bg-surface px-2.5 py-1.5">
          <code className="flex-1 font-mono text-[15px] tracking-wider text-ink">
            {result.password}
          </code>
          <button
            onClick={() => {
              navigator.clipboard.writeText(result.password!);
              setCopied(true);
            }}
            className="flex items-center gap-1 rounded bg-brand px-2 py-1 text-[11px] font-medium text-white"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
    </div>
  );
}

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-surface">
      <div className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">
        {title}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

const input =
  "w-full rounded-md border border-border px-2.5 py-1.5 text-[13px] outline-none focus:border-brand";
const btn =
  "rounded-md bg-brand px-3 py-1.5 text-[13px] font-medium text-white hover:bg-brand-hover disabled:opacity-60";
const btnGhost =
  "rounded-md border border-border px-2.5 py-1 text-[12px] text-ink-muted hover:bg-bg";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium text-ink-muted">
        {label}
      </span>
      {children}
    </label>
  );
}

type Runner = (
  fn: (fd: FormData) => Promise<ActionResult>,
) => (fd: FormData) => void;

/* ───────────────────── users ───────────────────── */

function UsersTab({
  users,
  depots,
  run,
  pending,
}: {
  users: UserRow[];
  depots: DepotRow[];
  run: Runner;
  pending: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [resetFor, setResetFor] = useState<string | null>(null);
  const [newRole, setNewRole] = useState("manager");

  return (
    <div className="space-y-4">
      <Card title="Accounts">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                <th className="py-2 pr-3 font-medium">Username</th>
                <th className="py-2 pr-3 font-medium">Name</th>
                <th className="py-2 pr-3 font-medium">Role</th>
                <th className="py-2 pr-3 font-medium">Depots</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr
                  key={u.id}
                  className="border-b border-border last:border-0 align-top"
                >
                  <td className="py-2 pr-3 font-medium">{u.username}</td>
                  <td className="py-2 pr-3 text-ink-muted">
                    {u.full_name ?? "—"}
                  </td>
                  <td className="py-2 pr-3 capitalize">{u.role}</td>
                  <td className="py-2 pr-3">
                    {u.role === "admin" ? (
                      // admins always see every depot — nothing to assign
                      <span className="text-[12px] text-ink-subtle">
                        All depots
                      </span>
                    ) : (
                      <form
                        action={run(setUserDepotsAction)}
                        className="flex flex-wrap gap-2"
                      >
                        <input type="hidden" name="user_id" value={u.id} />
                        {depots.map((d) => (
                          <label
                            key={d.id}
                            className="flex items-center gap-1 text-[12px]"
                          >
                            <input
                              type="checkbox"
                              name="depot_ids"
                              value={d.id}
                              defaultChecked={u.depotIds.includes(d.id)}
                            />
                            {d.code}
                          </label>
                        ))}
                        <button className={btnGhost} disabled={pending}>
                          Save
                        </button>
                      </form>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] ${
                        u.is_active
                          ? "bg-pos-soft text-pos"
                          : "bg-bg text-ink-subtle"
                      }`}
                    >
                      {u.is_active ? "Active" : "Disabled"}
                    </span>
                  </td>
                  <td className="py-2">
                    <div className="flex justify-end gap-1.5">
                      <button
                        onClick={() =>
                          setResetFor(resetFor === u.id ? null : u.id)
                        }
                        className={btnGhost}
                        title="Set a new password"
                      >
                        <KeyRound size={13} />
                      </button>
                      <form action={run(setUserActiveAction)}>
                        <input type="hidden" name="user_id" value={u.id} />
                        <input
                          type="hidden"
                          name="active"
                          value={String(!u.is_active)}
                        />
                        <button className={btnGhost} disabled={pending}>
                          {u.is_active ? "Disable" : "Enable"}
                        </button>
                      </form>
                      <form
                        action={run(deleteUserAction)}
                        onSubmit={(e) => {
                          if (!confirm(`Delete "${u.username}" permanently?`))
                            e.preventDefault();
                        }}
                      >
                        <input type="hidden" name="user_id" value={u.id} />
                        <button
                          className="rounded-md border border-border px-2 py-1 text-neg hover:bg-neg-soft"
                          disabled={pending}
                        >
                          <Trash2 size={13} />
                        </button>
                      </form>
                    </div>

                    {resetFor === u.id && (
                      <form
                        action={run(resetPasswordAction)}
                        className="mt-2 flex items-center gap-1.5"
                      >
                        <input type="hidden" name="user_id" value={u.id} />
                        <input
                          name="password"
                          placeholder="leave blank to generate"
                          className={input + " w-56"}
                        />
                        <button className={btn} disabled={pending}>
                          Set
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {!adding ? (
          <button
            onClick={() => setAdding(true)}
            className={`${btn} mt-4 inline-flex items-center gap-1.5`}
          >
            <Plus size={14} /> Add user
          </button>
        ) : (
          <form
            action={run(createUserAction)}
            className="mt-4 space-y-3 rounded-md border border-border p-3"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Username">
                <input
                  name="username"
                  required
                  className={input}
                  placeholder="e.g. ramesh"
                />
              </Field>
              <Field label="Full name">
                <input name="full_name" className={input} />
              </Field>
              <Field label="Role">
                <select
                  name="role"
                  className={input}
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                >
                  <option value="manager">Manager</option>
                  <option value="admin">Admin</option>
                </select>
              </Field>
              <Field label="Password (blank = generate one)">
                <input
                  name="password"
                  className={input}
                  placeholder="auto-generated"
                />
              </Field>
            </div>
            {newRole === "manager" ? (
              <Field label="Depot access">
                <div className="flex flex-wrap gap-3">
                  {depots.map((d) => (
                    <label
                      key={d.id}
                      className="flex items-center gap-1.5 text-[13px]"
                    >
                      <input type="checkbox" name="depot_ids" value={d.id} />{" "}
                      {d.name}
                    </label>
                  ))}
                </div>
              </Field>
            ) : (
              <p className="text-[12px] text-ink-subtle">
                Admins have access to every depot automatically.
              </p>
            )}
            <div className="flex gap-2">
              <button className={btn} disabled={pending}>
                Create user
              </button>
              <button
                type="button"
                onClick={() => setAdding(false)}
                className={btnGhost}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </Card>

      <Card title="Change my password">
        <form
          action={run(changeOwnPasswordAction)}
          className="grid gap-3 sm:grid-cols-3"
        >
          <Field label="Current password">
            <input
              name="current_password"
              type="password"
              required
              className={input}
            />
          </Field>
          <Field label="New password">
            <input
              name="new_password"
              type="password"
              required
              className={input}
            />
          </Field>
          <div className="flex items-end">
            <button className={btn} disabled={pending}>
              Change
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}

/* ───────────────────── depots ───────────────────── */

function DepotsTab({
  depots,
  run,
  pending,
}: {
  depots: DepotRow[];
  run: Runner;
  pending: boolean;
}) {
  const [editing, setEditing] = useState<DepotRow | "new" | null>(null);
  const d = editing === "new" ? null : editing;

  return (
    <div className="space-y-4">
      <Card title="Depots">
        <p className="mb-3 text-[12px] text-ink-muted">
          Each depot keeps its own stock, and prints its own company name and
          address on bills.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-ink-subtle">
                <th className="py-2 pr-3 font-medium">Code</th>
                <th className="py-2 pr-3 font-medium">Depot</th>
                <th className="py-2 pr-3 font-medium">Company on printout</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {depots.map((x) => (
                <tr key={x.id} className="border-b border-border last:border-0">
                  <td className="py-2 pr-3 font-mono text-[12px]">{x.code}</td>
                  <td className="py-2 pr-3 font-medium">{x.name}</td>
                  <td className="py-2 pr-3 text-ink-muted">
                    {x.company_name}
                    {x.address && (
                      <span className="block text-[11px]">{x.address}</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] ${
                        x.is_active
                          ? "bg-pos-soft text-pos"
                          : "bg-bg text-ink-subtle"
                      }`}
                    >
                      {x.is_active ? "Active" : "Disabled"}
                    </span>
                  </td>
                  <td className="py-2">
                    <div className="flex justify-end gap-1.5">
                      <button
                        onClick={() => setEditing(x)}
                        className={btnGhost}
                      >
                        Edit
                      </button>
                      <form action={run(setDepotActiveAction)}>
                        <input type="hidden" name="id" value={x.id} />
                        <input
                          type="hidden"
                          name="active"
                          value={String(!x.is_active)}
                        />
                        <button className={btnGhost} disabled={pending}>
                          {x.is_active ? "Disable" : "Enable"}
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {editing === null ? (
          <button
            onClick={() => setEditing("new")}
            className={`${btn} mt-4 inline-flex items-center gap-1.5`}
          >
            <Plus size={14} /> Add depot
          </button>
        ) : (
          <form
            key={d?.id ?? "new"}
            action={run(saveDepotAction)}
            className="mt-4 space-y-3 rounded-md border border-border p-3"
          >
            <input type="hidden" name="id" value={d?.id ?? ""} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Code (short, e.g. RJT)">
                <input
                  name="code"
                  required
                  defaultValue={d?.code ?? ""}
                  className={input}
                />
              </Field>
              <Field label="Depot name">
                <input
                  name="name"
                  required
                  defaultValue={d?.name ?? ""}
                  className={input}
                />
              </Field>
              <Field label="Company name (printed on bills)">
                <input
                  name="company_name"
                  required
                  defaultValue={d?.company_name ?? ""}
                  className={input}
                />
              </Field>
              <Field label="Phone">
                <input
                  name="phone"
                  defaultValue={d?.phone ?? ""}
                  className={input}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Address (printed under the company name)">
                  <textarea
                    name="address"
                    rows={2}
                    defaultValue={d?.address ?? ""}
                    className={input}
                  />
                </Field>
              </div>
            </div>
            <div className="flex gap-2">
              <button className={btn} disabled={pending}>
                {d ? "Save depot" : "Create depot"}
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className={btnGhost}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}

/* ───────────────────── general ───────────────────── */

function GeneralTab({
  settings,
  run,
  pending,
}: {
  settings: SettingsRow;
  run: Runner;
  pending: boolean;
}) {
  return (
    <Card title="General">
      <form action={run(saveSettingsAction)} className="grid max-w-md gap-3">
        <Field label="Default credit days (a customer can override this)">
          <input
            name="default_credit_days"
            type="number"
            min={0}
            defaultValue={settings?.default_credit_days ?? 30}
            className={input}
          />
        </Field>
        <Field label="Round-off limit in ₹ (beyond this, a confirmation popup appears)">
          <input
            name="roundoff_limit"
            type="number"
            min={0}
            step="0.01"
            defaultValue={(
              (settings?.roundoff_limit_paise ?? 1000) / 100
            ).toFixed(2)}
            className={input}
          />
        </Field>
        <Field label="Sign out automatically after this many idle minutes (720 = 12 hours)">
          <input
            name="idle_logout_minutes"
            type="number"
            min={1}
            max={720}
            defaultValue={settings?.idle_logout_minutes ?? 720}
            className={input}
          />
        </Field>

        <label className="flex items-start gap-2 text-[13px]">
          <input
            name="print_company_header"
            type="checkbox"
            defaultChecked={settings?.print_company_header !== false}
            className="mt-0.5"
          />
          <span>
            Print the company name and address at the top of every printout
            <span className="block text-[11px] text-ink-subtle">
              Turn this off for pre-printed letterhead, or when a sheet goes to
              someone who should not see the firm&rsquo;s details. Nothing else
              about the layout changes.
            </span>
          </span>
        </label>

        <div>
          <button className={btn} disabled={pending}>
            Save settings
          </button>
        </div>
      </form>
    </Card>
  );
}

/* ───────────────────── lists ───────────────────── */

function ListsTab({
  modes,
  expenseCategories,
  run,
  pending,
}: {
  modes: ModeRow[];
  expenseCategories: ExpCatRow[];
  run: Runner;
  pending: boolean;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Payment modes">
        <p className="mb-3 text-[12px] text-ink-muted">
          All receipts count towards money in hand, however they arrive. This
          only records whether the money came by cash or online.
        </p>
        <ul className="divide-y divide-border rounded-md border border-border">
          {modes.map((m) => (
            <li key={m.id} className="flex items-center gap-2 px-3 py-2">
              <form
                action={run(savePaymentModeAction)}
                className="flex flex-1 items-center gap-2"
              >
                <input type="hidden" name="id" value={m.id} />
                <input name="name" defaultValue={m.name} className={input} />
                <select
                  name="kind"
                  defaultValue={m.kind}
                  className={input + " w-28"}
                >
                  <option value="cash">Cash</option>
                  <option value="online">Online</option>
                </select>
                <button className={btnGhost} disabled={pending}>
                  Save
                </button>
              </form>
              <form
                action={run(deletePaymentModeAction)}
                onSubmit={(e) => {
                  if (!confirm(`Delete "${m.name}"?`)) e.preventDefault();
                }}
              >
                <input type="hidden" name="id" value={m.id} />
                <button
                  className="rounded-md border border-border px-2 py-1 text-neg hover:bg-neg-soft"
                  disabled={pending}
                >
                  <Trash2 size={13} />
                </button>
              </form>
            </li>
          ))}
        </ul>
        <form
          action={run(savePaymentModeAction)}
          className="mt-3 flex items-center gap-2 border-t border-border pt-3"
        >
          <input type="hidden" name="id" value="" />
          <input
            name="name"
            required
            placeholder="New mode, e.g. SBI Bank"
            className={input}
          />
          <select name="kind" className={input + " w-28"} defaultValue="online">
            <option value="cash">Cash</option>
            <option value="online">Online</option>
          </select>
          <button className={btn} disabled={pending}>
            Add
          </button>
        </form>
      </Card>

      <Card title="Expense categories">
        <p className="mb-3 text-[12px] text-ink-muted">
          Tick “note” to force a description when that category is chosen.
        </p>
        <ul className="divide-y divide-border rounded-md border border-border">
          {expenseCategories.map((c) => (
            <li key={c.id} className="flex items-center gap-2 px-3 py-2">
              <form
                action={run(saveExpenseCategoryAction)}
                className="flex flex-1 items-center gap-2"
              >
                <input type="hidden" name="id" value={c.id} />
                <input name="name" defaultValue={c.name} className={input} />
                <label className="flex items-center gap-1 whitespace-nowrap text-[11px] text-ink-muted">
                  <input
                    type="checkbox"
                    name="needs_note"
                    defaultChecked={c.needs_note}
                  />{" "}
                  note
                </label>
                <select
                  name="cost_type"
                  defaultValue={c.cost_type ?? "other"}
                  className={input + " max-w-40"}
                >
                  {COST_TYPES.map((t) => (
                    <option key={t.v} value={t.v}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <select
                  name="kind"
                  defaultValue={c.kind ?? "expense"}
                  className={input + " max-w-44"}
                  title="Given to owner = money handed to the owner; recorded but not a business cost"
                >
                  <option value="expense">Expense (cost)</option>
                  <option value="given_to_owner">
                    Given to owner (not a cost)
                  </option>
                </select>
                <button className={btnGhost} disabled={pending}>
                  Save
                </button>
              </form>
              <form
                action={run(deleteExpenseCategoryAction)}
                onSubmit={(e) => {
                  if (!confirm(`Delete "${c.name}"?`)) e.preventDefault();
                }}
              >
                <input type="hidden" name="id" value={c.id} />
                <button
                  className="rounded-md border border-border px-2 py-1 text-neg hover:bg-neg-soft"
                  disabled={pending}
                >
                  <Trash2 size={13} />
                </button>
              </form>
            </li>
          ))}
        </ul>
        <form
          action={run(saveExpenseCategoryAction)}
          className="mt-3 flex items-center gap-2 border-t border-border pt-3"
        >
          <input type="hidden" name="id" value="" />
          <input
            name="name"
            required
            placeholder="New category"
            className={input}
          />
          <label className="flex items-center gap-1 whitespace-nowrap text-[11px] text-ink-muted">
            <input type="checkbox" name="needs_note" /> note
          </label>
          <select
            name="cost_type"
            defaultValue="other"
            className={input + " max-w-40"}
          >
            {COST_TYPES.map((t) => (
              <option key={t.v} value={t.v}>
                {t.label}
              </option>
            ))}
          </select>
          <select
            name="kind"
            defaultValue="expense"
            className={input + " max-w-44"}
          >
            <option value="expense">Expense (cost)</option>
            <option value="given_to_owner">Given to owner (not a cost)</option>
          </select>
          <button className={btn} disabled={pending}>
            Add
          </button>
        </form>
      </Card>
    </div>
  );
}
