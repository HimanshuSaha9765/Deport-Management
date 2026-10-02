"use client";

import { useState } from "react";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import { fyFromDate } from "@/lib/fy";
import type { Role } from "@/lib/nav";

/**
 * Phase 0: role / depot / FY are local state with dummy data.
 * Phase 2 replaces these with the real session + the user's assigned depots.
 */
const DEMO_DEPOTS = ["Rajkot — Main", "Morbi", "Ahmedabad"];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [role, setRole] = useState<Role>("admin");
  const [depot, setDepot] = useState(DEMO_DEPOTS[0]);
  const [fy, setFy] = useState(fyFromDate());

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar role={role} open={menuOpen} onClose={() => setMenuOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          role={role}
          onMenu={() => setMenuOpen(true)}
          depots={DEMO_DEPOTS}
          depot={depot}
          onDepotChange={setDepot}
          fy={fy}
          onFyChange={setFy}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</main>

        {/* Temporary dev-only role toggle so you can see both navs. Removed in Phase 2. */}
        <div className="no-print flex shrink-0 items-center gap-2 border-t border-border bg-warn-soft px-4 py-1.5 text-[11px] text-warn">
          <span className="font-semibold">DEV</span>
          <span>preview role:</span>
          <button
            onClick={() => setRole("admin")}
            className={`rounded px-2 py-0.5 ${role === "admin" ? "bg-white font-semibold" : ""}`}
          >
            Admin
          </button>
          <button
            onClick={() => setRole("manager")}
            className={`rounded px-2 py-0.5 ${role === "manager" ? "bg-white font-semibold" : ""}`}
          >
            Manager
          </button>
          <span className="ml-auto hidden sm:inline">
            this bar disappears in Phase 2
          </span>
        </div>
      </div>
    </div>
  );
}
