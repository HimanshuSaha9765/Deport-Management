"use client";

import { useEffect, useRef, useState } from "react";
import { heartbeatAction } from "@/app/(app)/scope-actions";
import { idleSignOutAction } from "@/app/login/actions";
import {
  readIdleStamp,
  writeIdleStamp,
  clearIdleStamp,
} from "@/lib/idle-stamp";

/**
 * Signs the user out after a stretch of doing nothing.
 *
 * THREE layers, because each catches a different mistake:
 *
 *  1. A live countdown, reset by real activity, with a visible warning in
 *     the last minute so a half-typed bill is never lost without a chance
 *     to carry on.
 *
 *  2. A server round-trip at the end (idleSignOutAction) that DESTROYS the
 *     session — the old code only navigated to /login, leaving the cookie
 *     alive, so the "locked" app was one back-button press away. The call
 *     is raced against a short timeout so a dead network can never leave
 *     the page hanging: the navigation to /login always happens.
 *
 *  3. A "last seen" stamp in localStorage for the closed-tab / slept-laptop
 *     case: if this page was dead for longer than the window allows, sign
 *     out the moment it wakes. The stamp is written on ACTIVITY ONLY, and
 *     it is CLEARED BY THE LOGIN PAGE — it describes the previous session
 *     and must never be allowed to judge a fresh login.
 *
 *  The server has the final word regardless: lib/auth.ts compares the
 *  user's last_seen_at against the idle setting on every request, so no
 *  browser trick can keep a dead session walking around.
 *
 * Both roles are treated the same. Nobody gets to leave the till unlocked.
 */

/** How often real activity may ping the server, in ms. */
const PING_EVERY_MS = 45_000;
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
  const lastPing = useRef(0);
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
      // tell the server about genuine activity, at most every 45s
      const now = Date.now();
      if (now - lastPing.current > PING_EVERY_MS) {
        lastPing.current = now;
        heartbeatAction().catch(() => {});
      }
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
        const last = readIdleStamp();
        if (last && Date.now() - last > limitMs) {
          signOut();
          return;
        }
        bump();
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
      }
      // NB: no stamp writes here — the stamp means "a human did something"
    }, 1000);

    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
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
          lastPing.current = 0;
          heartbeatAction().catch(() => {});
          setLeft(null);
        }}
        className="underline underline-offset-2"
      >
        Stay signed in
      </button>
    </div>
  );
}
