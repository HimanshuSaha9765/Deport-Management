"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

/**
 * What the user sees when a page throws.
 *
 * In production Next.js hides the real message from the browser — correct,
 * since a stack trace can name tables and columns. What is shown instead has
 * to be useful to a non-programmer: say plainly what happened, give the digest
 * so the matching server log can be found, and offer a way out that is not
 * "close the tab".
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The server log is the real record; this makes the same failure visible
    // in the browser console while testing.
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-5">
        <div className="flex items-center gap-2 text-neg">
          <AlertTriangle size={18} />
          <h1 className="text-[15px] font-semibold">Something went wrong</h1>
        </div>

        <p className="mt-2 text-[13px] text-ink-muted">
          This screen could not be loaded. Nothing you entered has been lost —
          if you were part-way through a form, go back and your entry will still
          be there.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            onClick={reset}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-1.5 text-[13px] font-medium text-white hover:opacity-90"
          >
            <RotateCcw size={14} /> Try again
          </button>
          <a
            href="/"
            className="rounded-md border border-border bg-surface px-3 py-1.5 text-[13px] text-ink-muted hover:border-brand"
          >
            Back to dashboard
          </a>
        </div>

        {error.digest && (
          <p className="mt-4 border-t border-border pt-3 text-[11px] text-ink-subtle">
            If it keeps happening, quote this reference:{" "}
            <code className="font-mono">{error.digest}</code>
          </p>
        )}
      </div>
    </div>
  );
}
