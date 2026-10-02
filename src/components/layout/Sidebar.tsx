"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { navForRole, type Role } from "@/lib/nav";
import { X } from "lucide-react";

type Props = {
  role: Role;
  /** mobile drawer open state */
  open: boolean;
  onClose: () => void;
};

export default function Sidebar({ role, open, onClose }: Props) {
  const pathname = usePathname();
  const sections = navForRole(role);

  const content = (
    <nav className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-4">
        <div className="flex h-7 w-7 items-center justify-center rounded bg-brand text-[11px] font-bold text-white">
          DM
        </div>
        <div className="min-w-0">
          <div className="truncate text-[13px] font-semibold leading-tight">
            Depot Manager
          </div>
          <div className="truncate text-[10px] uppercase tracking-wide text-ink-subtle">
            {role}
          </div>
        </div>
        <button
          onClick={onClose}
          className="ml-auto rounded p-1 text-ink-subtle hover:bg-bg lg:hidden"
          aria-label="Close menu"
        >
          <X size={18} />
        </button>
      </div>

      {/* Links */}
      <div className="flex-1 overflow-y-auto px-2 py-3">
        {sections.map((section) => (
          <div key={section.title} className="mb-4">
            <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
              {section.title}
            </div>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const active =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onClose}
                      className={[
                        "group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors",
                        active
                          ? "bg-brand-soft font-medium text-brand"
                          : "text-ink-muted hover:bg-bg hover:text-ink",
                      ].join(" ")}
                    >
                      <Icon size={16} className="shrink-0" />
                      <span className="truncate">{item.label}</span>
                      <span className="ml-auto rounded bg-bg px-1.5 py-0.5 text-[9px] font-medium text-ink-subtle group-hover:bg-white">
                        P{item.phase}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="shrink-0 border-t border-border px-4 py-2.5 text-[10px] text-ink-subtle">
        Phase 0 · skeleton
      </div>
    </nav>
  );

  return (
    <>
      {/* Desktop */}
      <aside className="hidden w-60 shrink-0 border-r border-border bg-surface lg:block">
        {content}
      </aside>

      {/* Mobile drawer */}
      <div
        className={[
          "fixed inset-0 z-40 lg:hidden",
          open ? "pointer-events-auto" : "pointer-events-none",
        ].join(" ")}
      >
        <div
          onClick={onClose}
          className={[
            "absolute inset-0 bg-black/30 transition-opacity",
            open ? "opacity-100" : "opacity-0",
          ].join(" ")}
        />
        <aside
          className={[
            "absolute inset-y-0 left-0 w-64 bg-surface shadow-xl transition-transform duration-200",
            open ? "translate-x-0" : "-translate-x-full",
          ].join(" ")}
        >
          {content}
        </aside>
      </div>
    </>
  );
}
