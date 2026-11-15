import Link from "next/link";
import { Search } from "lucide-react";

/**
 * A mistyped or stale URL. Most likely cause in this app: a bookmark to a bill
 * or customer that has since been deleted, so the wording says that rather
 * than the useless "404".
 */
export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <div className="w-full max-w-md rounded-lg border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <Search size={18} className="text-ink-subtle" />
          <h1 className="text-[15px] font-semibold">Nothing here</h1>
        </div>

        <p className="mt-2 text-[13px] text-ink-muted">
          This page does not exist. If you followed a bookmark, whatever it pointed
          at &mdash; a bill, a customer, a product &mdash; has probably been deleted
          since.
        </p>

        <Link
          href="/"
          className="mt-3 inline-block rounded-md bg-brand px-3 py-1.5 text-[13px] font-medium text-white hover:opacity-90"
        >
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
