"use client";

import { Menu, Bell, ChevronDown } from "lucide-react";
import { makeFY } from "@/lib/fy";
import type { Role } from "@/lib/nav";

type Props = {
  role: Role;
  onMenu: () => void;
  depots: { id: string; name: string }[];
  depot: string;
  onDepotChange: (d: string) => void;
  /** FY start years available, newest first. Comes from the DB — nothing hardcoded. */
  fys: number[];
  fy: number;
  onFyChange: (startYear: number) => void;
};

export default function Topbar({
  role,
  onMenu,
  depots,
  depot,
  onDepotChange,
  fys,
  fy,
  onFyChange,
}: Props) {
  const years = fys.map(makeFY);

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface px-3 sm:px-4">
      <button
        onClick={onMenu}
        className="rounded p-1.5 text-ink-muted hover:bg-bg lg:hidden"
        aria-label="Open menu"
      >
        <Menu size={20} />
      </button>

      {/* Depot switcher */}
      <Select value={depot} onChange={onDepotChange} label="Depot">
        {depots.length === 0 && <option value="">No depot yet</option>}
        {depots.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </Select>

      {/* FY switcher */}
      <Select
        value={String(fy)}
        onChange={(v) => onFyChange(Number(v))}
        label="FY"
      >
        {years.map((y) => (
          <option key={y.startYear} value={y.startYear}>
            FY {y.label}
          </option>
        ))}
      </Select>

      <div className="ml-auto flex items-center gap-1.5">
        <button
          className="relative rounded p-1.5 text-ink-muted hover:bg-bg"
          aria-label="Notifications"
          title="Notifications — Phase 11"
        >
          <Bell size={18} />
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-neg" />
        </button>

        <div className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-bg">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">
            {role === "admin" ? "AD" : "MG"}
          </div>
          <span className="hidden text-[13px] font-medium capitalize sm:inline">
            {role}
          </span>
          <ChevronDown size={14} className="hidden text-ink-subtle sm:inline" />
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
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1.5">
      <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-ink-subtle sm:inline">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="max-w-[9rem] cursor-pointer truncate bg-transparent text-[13px] font-medium text-ink outline-none"
      >
        {children}
      </select>
    </label>
  );
}
