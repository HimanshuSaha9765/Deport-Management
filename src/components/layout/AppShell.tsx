"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "./Sidebar";
import Topbar from "./Topbar";
import { setDepotAction, setFyAction } from "@/app/(app)/scope-actions";
import type { Role } from "@/lib/nav";
import IdleLogout from "@/components/IdleLogout";

export type ShellUser = {
  username: string;
  fullName: string | null;
  role: Role;
};

type Props = {
  user: ShellUser;
  depots: { id: number; name: string }[];
  fys: number[];
  depotId: number;
  fy: number;
  /** Minutes of doing nothing before the session is dropped. From Settings. */
  idleMinutes: number;
  /** Alert count at load; the bell keeps it fresh itself. Optional so the
   *  shell still renders if the notifications migration has not been run. */
  alerts?: { total: number; high: number };
  countAlerts?: () => Promise<{ total: number; high: number }>;
  children: React.ReactNode;
};

/**
 * Depot and FY live in cookies (see lib/scope.ts) so every server component
 * can filter by them. Changing either writes the cookie and refreshes.
 */
export default function AppShell({
  user,
  depots,
  fys,
  depotId,
  fy,
  idleMinutes,
  alerts = { total: 0, high: 0 },
  countAlerts,
  children,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  const changeDepot = (id: number) =>
    start(async () => {
      await setDepotAction(id);
      router.refresh();
    });

  const changeFy = (year: number) =>
    start(async () => {
      await setFyAction(year);
      router.refresh();
    });

  return (
    <div className="app-shell flex h-screen overflow-hidden">
      <IdleLogout minutes={idleMinutes} />
      <Sidebar
        role={user.role}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          user={user}
          onMenu={() => setMenuOpen(true)}
          depots={depots}
          depotId={depotId}
          onDepotChange={changeDepot}
          fys={fys}
          fy={fy}
          onFyChange={changeFy}
          busy={pending}
          alerts={alerts}
          countAlerts={countAlerts}
        />
        <main
          className={`flex-1 overflow-y-auto p-4 sm:p-6 ${pending ? "opacity-60" : ""}`}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
