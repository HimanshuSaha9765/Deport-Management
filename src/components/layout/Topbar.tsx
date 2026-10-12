"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Bell, ChevronDown, LogOut } from "lucide-react";
import { makeFY } from "@/lib/fy";
import { logoutAction } from "@/app/login/actions";
import type { ShellUser } from "./AppShell";

type Props = {
  user: ShellUser;
  onMenu: () => void;
  depots: { id: number; name: string }[];
  depotId: number;
  onDepotChange: (id: number) => void;
  /** FY start years available, newest first. Comes from the DB — nothing hardcoded. */
  fys: number[];
  fy: number;
  onFyChange: (startYear: number) => void;
  busy?: boolean;
  /**
   * Count at page load. Optional on purpose: the shell must still render if
   * the notifications migration has not been run, or if an older copy of the
   * layout is still passing nothing. A missing badge is a non-event; a crashed
   * topbar takes every page down with it.
   */
  alerts?: { total: number; high: number };
  /** Server action that re-counts. Passed in so this file stays presentational. */
  countAlerts?: () => Promise<{ total: number; high: number }>;
};

export default function Topbar({
  user,
  onMenu,
  depots,
  depotId,
  onDepotChange,
  fys,
  fy,
  onFyChange,
  busy,
  alerts,
  countAlerts,
}: Props) {
  const years = fys.map(makeFY);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(alerts ?? { total: 0, high: 0 });
  const path = usePathname();

  // The badge re-counts when the page underneath changes — a navigation is
  // exactly the moment something was paid, entered, returned or snoozed, so
  // the count is fresh whenever anyone looks at it. There is deliberately NO
  // timer: a once-a-minute poll fired ~1,400 server requests a day from a
  // tab that was merely OPEN, which is real money against the free plan's
  // log quota. An overdue bill flipping at midnight corrects itself at the
  // first navigation of the morning.
  useEffect(() => {
    if (!countAlerts) return;

    let alive = true;
    countAlerts()
      .then((c) => {
        if (alive) setCount(c);
      })
      .catch(() => {
        /* a failed count must never break the shell */
      });

    return () => {
      alive = false;
    };
  }, [countAlerts, path]);

  return (
    <header className="no-print sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface px-3 sm:px-4">
      <button
        onClick={onMenu}
        className="rounded p-1.5 text-ink-muted hover:bg-bg lg:hidden"
        aria-label="Open menu"
      >
        <Menu size={20} />
      </button>

      <Select
        value={String(depotId)}
        onChange={(v) => onDepotChange(Number(v))}
        label="Depot"
        disabled={busy}
      >
        {depots.length === 0 && <option value="">No depot</option>}
        {depots.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </Select>

      <Select
        value={String(fy)}
        onChange={(v) => onFyChange(Number(v))}
        label="FY"
        disabled={busy}
      >
        {years.map((y) => (
          <option key={y.startYear} value={y.startYear}>
            FY {y.label}
          </option>
        ))}
      </Select>

      <div className="ml-auto flex items-center gap-1.5">
        <Link
          href="/notifications"
          prefetch={false}
          className="relative rounded p-1.5 text-ink-muted hover:bg-bg"
          aria-label={
            count.total === 0
              ? "Notifications, nothing waiting"
              : `Notifications, ${count.total} waiting`
          }
          title={
            count.total === 0
              ? "Nothing needs you"
              : `${count.total} wanting attention`
          }
        >
          <Bell size={18} />
          {count.total > 0 && (
            <span
              className={`absolute -right-0.5 -top-0.5 min-w-[16px] rounded-full px-1 text-[10px] font-semibold leading-4 text-white ${
                count.high > 0 ? "bg-neg" : "bg-brand"
              }`}
            >
              {count.total > 99 ? "99+" : count.total}
            </span>
          )}
        </Link>

        <div className="relative">
          <button
            onClick={() => setOpen((v) => !v)}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-bg"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold uppercase text-brand">
              {user.username.slice(0, 2)}
            </div>
            <span className="hidden text-[13px] font-medium sm:inline">
              {user.username}
            </span>
            <ChevronDown
              size={14}
              className="hidden text-ink-subtle sm:inline"
            />
          </button>

          {open && (
            <>
              <div
                className="fixed inset-0 z-10"
                onClick={() => setOpen(false)}
              />
              <div className="absolute right-0 z-20 mt-1 w-52 rounded-md border border-border bg-surface py-1 shadow-lg">
                <div className="border-b border-border px-3 py-2">
                  <div className="truncate text-[13px] font-medium">
                    {user.fullName || user.username}
                  </div>
                  <div className="text-[11px] capitalize text-ink-subtle">
                    {user.role}
                  </div>
                </div>
                <form action={logoutAction}>
                  <button
                    type="submit"
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-ink-muted hover:bg-bg"
                  >
                    <LogOut size={15} /> Sign out
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function Select({
  value,
  onChange,
  label,
  children,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1.5">
      <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-ink-subtle sm:inline">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="max-w-[9rem] cursor-pointer truncate bg-transparent text-[13px] font-medium text-ink outline-none"
      >
        {children}
      </select>
    </label>
  );
}
