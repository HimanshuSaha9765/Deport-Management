"use client";

import { useActionState } from "react";
import { useEffect, useState } from "react";
import { Eye, EyeOff, LogIn, Clock } from "lucide-react";
import { loginAction, type LoginState } from "./actions";
import { clearIdleStamp } from "@/lib/idle-stamp";

const initial: LoginState = { error: null };

/**
 * The idle sign-out drops the user here with ?reason=idle. A toast says WHY,
 * so the empty login box is never a surprise — request 17, item 5.
 */
export default function LoginForm({
  signedOutIdle,
}: {
  signedOutIdle: boolean;
}) {
  const [state, action, pending] = useActionState(loginAction, initial);
  const [show, setShow] = useState(false);
  const [toast, setToast] = useState(signedOutIdle);

  useEffect(() => {
    // THE FIX for "login bounces you straight back out": the idle-stamp in
    // localStorage describes the PREVIOUS session. If it survived the idle
    // sign-out, the freshly rendered app shell compared it against the clock
    // and instantly signed the new login out again. The stamp is dead the
    // moment this page appears — every login starts from a clean slate.
    clearIdleStamp();

    if (toast) {
      const t = setTimeout(() => setToast(false), 12_000);
      return () => clearTimeout(t);
    }
  }, [toast]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white">
            DM
          </div>
          <h1 className="text-lg font-semibold tracking-tight">
            Depot Manager
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            Sign in to continue
          </p>
        </div>

        <form
          action={action}
          className="space-y-3.5 rounded-lg border border-border bg-surface p-5"
        >
          <div>
            <label
              htmlFor="username"
              className="mb-1 block text-[12px] font-medium text-ink-muted"
            >
              Username
            </label>
            <input
              id="username"
              name="username"
              autoComplete="username"
              autoFocus
              required
              className="w-full rounded-md border border-border px-3 py-2 text-[14px] outline-none focus:border-brand"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1 block text-[12px] font-medium text-ink-muted"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                required
                className="w-full rounded-md border border-border px-3 py-2 text-[14px] outline-none focus:border-brand"
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-subtle hover:text-ink"
                aria-label={show ? "Hide password" : "Show password"}
                tabIndex={-1}
              >
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {state.error && (
            <p className="rounded-md bg-neg-soft px-3 py-2 text-[12px] text-neg">
              {state.error}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-brand py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            <LogIn size={16} />
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] text-ink-subtle">
          Forgot your password? Ask the admin to reset it.
        </p>
      </div>

      {toast && (
        <div
          role="status"
          className="no-print fixed bottom-5 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 items-start gap-2.5 rounded-lg border border-border bg-surface px-4 py-3 shadow-xl"
        >
          <Clock size={16} className="mt-0.5 shrink-0 text-warn" />
          <div className="flex-1 text-[13px]">
            <div className="font-medium">Signed out automatically</div>
            <div className="mt-0.5 text-ink-muted">
              You were inactive for a while. Nothing was lost — sign in to
              continue.
            </div>
          </div>
          <button
            onClick={() => setToast(false)}
            className="rounded p-0.5 text-ink-subtle hover:text-ink"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
