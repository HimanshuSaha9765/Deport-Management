"use client";

import { useEffect, useRef, useState } from "react";
import { idleSignOutAction } from "@/app/login/actions";
import {
  readIdleStamp,
  writeIdleStamp,
  clearIdleStamp,
} from "@/lib/idle-stamp";

/**
 * Signs the user out after the configured idle window (12 hours by default,
 * Settings → idle minutes).
 *
 * THREE layers, and NONE of them talk to the server while you work:
 *
 *  1. A live countdown, reset by real activity, with a visible warning in
 *     the last minute so a half-typed bill is never lost without a chance
 *     to carry on. The ticking is pure browser work — zero requests.
 *
 *  2. A server round-trip at the END (idleSignOutAction) that destroys the
 *     real session, raced against a short timeout so a dead network can
 *     never leave the page hanging before it navigates to /login.
 *
 *  3. A "last seen" stamp in localStorage for the closed-tab / slept-laptop
 *     case: if this page was dead longer than the window allows, sign out
 *     the moment it wakes. The login page clears it, so a fresh login is
 *     never judged by a previous session.
 *
 * There is deliberately NO heartbeat. Pinging the server every few seconds
 * or minutes to say "still open" fired thousands of requests a day against
 * the free plan's log quota, and with a 12-hour window it is pointless —
 * the server's own idle gate (app_users.last_seen_at vs the setting) is
 * kept fresh by the page loads and saves that real work naturally makes.
 * Someone parked on one screen for the whole window is signed out on their
 * NEXT action, which is exactly what "idle for 12 hours" should mean.
 *
 * The server has the final word regardless: lib/auth.ts checks it on every
 * request, so no browser trick can keep a dead session walking around.
 */

/** Never wait longer than this for the sign-out round-trip. */
const SIGNOUT_TIMEOUT_MS = 3_000;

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
  const signingOut = useRef(false);

  useEffect(() => {
    async function signOut() {
      if (signingOut.current) return;
      signingOut.current = true;
      // the stamp dies FIRST: it described the old session, and a second
      // trigger must not re-enter while the round-trip is in flight
      clearIdleStamp();
      try {
        // ends the real session, writes the audit row — but never wait for
        // it longer than the timeout, the navigation below must always win
        await Promise.race([
          idleSignOutAction(),
          new Promise((r) => setTimeout(r, SIGNOUT_TIMEOUT_MS)),
        ]);
      } catch {
        // network dead or session already gone — still leave the page
      }
      window.location.href = "/login?reason=idle";
    }

    // guard 3 — was this tab away (or the machine asleep) for too long?
    const seen = readIdleStamp();
    if (seen && Date.now() - seen > limitMs) {
      signOut();
      return;
    }

    function bump() {
      deadline.current = Date.now() + limitMs;
      writeIdleStamp();
      setLeft(null);
    }

    bump();

    const onActivity = () => bump();
    const events = [
      "mousedown",
      "keydown",
      "wheel",
      "touchstart",
      "scroll",
      "focus",
    ];
    events.forEach((e) =>
      window.addEventListener(e, onActivity, { passive: true }),
    );

    function onVisible() {
      if (document.visibilityState === "visible") {
        const last = readIdleStamp();
        if (last && Date.now() - last > limitMs) {
          signOut();
          return;
        }
        bump();
      }
    }
    document.addEventListener("visibilitychange", onVisible);

    // guard 1 — the live countdown (client-only; no requests)
    const tick = setInterval(() => {
      const remaining = deadline.current - Date.now();
      if (remaining <= 0) {
        signOut();
      } else if (remaining <= warnSeconds * 1000) {
        setLeft(Math.ceil(remaining / 1000));
      }
      // NB: no stamp writes here — the stamp means "a human did something"
    }, 1000);

    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(tick);
    };
  }, [limitMs, warnSeconds]);

  if (left === null) return null;

  return (
    <div
      role="alert"
      className="no-print fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-warn bg-warn-soft px-4 py-2.5 text-[13px] shadow-lg"
    >
      <strong>You have been idle — signing out in {left}s.</strong>{" "}
      <button
        onClick={() => {
          deadline.current = Date.now() + limitMs;
          writeIdleStamp();
          setLeft(null);
        }}
        className="underline underline-offset-2"
      >
        Stay signed in
      </button>
    </div>
  );
}
