/**
 * Shown the instant a link is clicked, while the next page's data is still
 * being fetched on the server.
 *
 * Without this file Next.js has nothing to show during a navigation, so it
 * keeps the OLD page on screen and the app feels frozen — you click, nothing
 * happens, then everything swaps at once. That is the lag being reported.
 *
 * With it, the shell stays put, the content area greys out immediately, and
 * the wait reads as "working" rather than "broken". The data takes exactly as
 * long either way; what changes is that the app answers straight away.
 *
 * Deliberately plain grey blocks, no spinner: a skeleton that roughly matches
 * the page shape feels faster than a spinner, which draws the eye to the wait.
 */
export default function Loading() {
  return (
    <div
      className="animate-pulse space-y-4"
      aria-busy="true"
      aria-label="Loading"
    >
      {/* page title */}
      <div className="space-y-2">
        <div className="h-5 w-48 rounded bg-surface-2" />
        <div className="h-3 w-72 rounded bg-surface-2" />
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-16 rounded-lg border border-border bg-surface"
          />
        ))}
      </div>

      {/* table */}
      <div className="overflow-hidden rounded-lg border border-border bg-surface">
        <div className="h-9 border-b border-border bg-surface-2" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div
            key={i}
            className="flex items-center gap-4 border-b border-border px-4 py-2.5"
          >
            <div className="h-3 w-8 rounded bg-surface-2" />
            <div className="h-3 flex-1 rounded bg-surface-2" />
            <div className="hidden h-3 w-24 rounded bg-surface-2 sm:block" />
            <div className="h-3 w-16 rounded bg-surface-2" />
          </div>
        ))}
      </div>
    </div>
  );
}
