"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Signs the user out after a stretch of doing nothing, and again if the tab
 * was closed or the machine slept while the session was still open.
 *
 * Two separate guards, because they catch different mistakes:
 *
 *  1. A live timer, reset by any real activity. If nothing happens for the
 *     full window, we sign out. A warning appears in the last minute so a
 *     half-typed bill is never lost without a chance to carry on.
 *
 *  2. A "last seen" stamp in localStorage, refreshed on every tick. When the
 *     tab is reopened — or the laptop wakes — we compare that stamp against
 *     the clock. If more time has passed than the window allows, the session
 *     is already stale and we sign out before anything renders. This is what
 *     covers the closed-tab case, where no timer was ever running.
 *
 * Both roles are treated the same. Nobody gets to leave the till unlocked.
 */
const STAMP = "dm_last_seen";

export default function IdleLogout({
  minutes,
  warnSeconds = 60,
}: {
  minutes: number;
  warnSeconds?: number;
}) {
  const limitMs = minutes * 60_000;
  const [left, setLeft] = useState<number | null>(null);
  const deadline = useRef(Date.now() + limitMs);

  useEffect(() => {
    function signOut() {
      localStorage.removeItem(STAMP);
      // a full navigation, so every cached server component is dropped
      window.location.href = "/login?reason=idle";
    }

    // guard 2 — was this tab away for longer than the window?
    const seen = Number(localStorage.getItem(STAMP) || 0);
    if (seen && Date.now() - seen > limitMs) {
      signOut();
      return;
    }

    function bump() {
      deadline.current = Date.now() + limitMs;
      localStorage.setItem(STAMP, String(Date.now()));
      setLeft(null);
    }

    bump();

    const events = [
      "mousedown",
      "keydown",
      "wheel",
      "touchstart",
      "scroll",
      "focus",
    ];
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));

    function onVisible() {
      if (document.visibilityState === "visible") {
        const last = Number(localStorage.getItem(STAMP) || 0);
        if (last && Date.now() - last > limitMs) signOut();
        else bump();
      } else {
        localStorage.setItem(STAMP, String(Date.now()));
      }
    }
    document.addEventListener("visibilitychange", onVisible);

    // guard 1 — the live countdown
    const tick = setInterval(() => {
      const remaining = deadline.current - Date.now();
      if (remaining <= 0) {
        signOut();
      } else if (remaining <= warnSeconds * 1000) {
        setLeft(Math.ceil(remaining / 1000));
      } else {
        localStorage.setItem(STAMP, String(Date.now()));
      }
    }, 1000);

    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(tick);
    };
  }, [limitMs, warnSeconds]);

  if (left === null) return null;

  return (
    <div className="no-print fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-warn bg-warn-soft px-4 py-2.5 text-[13px] shadow-lg">
      <strong>Signing you out in {left}s.</strong>{" "}
      <button
        onClick={() => {
          deadline.current = Date.now() + limitMs;
          localStorage.setItem(STAMP, String(Date.now()));
          setLeft(null);
        }}
        className="underline underline-offset-2"
      >
        Stay signed in
      </button>
    </div>
  );
}
