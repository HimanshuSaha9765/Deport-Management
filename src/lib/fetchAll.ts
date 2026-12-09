/**
 * Supabase caps EVERY query — table, view or RPC — at 1000 rows per request
 * and truncates SILENTLY (no error). Once a year crossed 1,000 sales_lines
 * the newest bills lost their lines and showed 0 products; the same trap
 * waits in every list that grows: bills, payments, expenses, the cash book,
 * ledgers, audit-style per-entity RPC results.
 *
 * fetchAllRows wraps one query and pages through .range() when — and only
 * when — the first page comes back exactly full. Normal-sized years still
 * cost ONE request, so the free-plan request meter is untouched; only a
 * genuinely large result set fans out into extra requests.
 *
 * Works for .from() tables/views AND .rpc() calls: PostgREST applies
 * limit/offset to any function that returns SETOF, and it slices AFTER the
 * function has computed every row — so running-balance columns inside a
 * ledger function stay correct across pages.
 *
 * Server-side only: pages call it with the service-role client from
 * lib/supabase/admin. Errors are thrown, never swallowed.
 */

// Minimal structural type for a supabase-js query builder: thenable, with
// .range(from, to) returning another thenable. Keeps this helper decoupled
// from the client's generics.
type PgQuery = PromiseLike<unknown> & {
  range(from: number, to: number): PgQuery;
};

type PgResult<T> = { data: T[] | null; error: { message: string } | null };

export async function fetchAllRows<T = any>(
  build: (range?: [number, number]) => PgQuery,
  pageSize = 1000,
): Promise<T[]> {
  const exec = async (q: PgQuery): Promise<PgResult<T>> => {
    const res = (await q) as PgResult<T>;
    if (res.error) throw new Error(res.error.message);
    return res;
  };

  // Page 1: the caller's query exactly as it was written before — one
  // request, same shape as before this helper existed.
  const first = await exec(build());
  const rows = first.data ?? [];
  if (rows.length < pageSize) return rows;

  // First page came back exactly full: assume it was capped and fetch the
  // rest until a page comes back short.
  const out = [...rows];
  for (let from = pageSize; ; from += pageSize) {
    const page = await exec(build([from, from + pageSize - 1]));
    const chunk = page.data ?? [];
    out.push(...chunk);
    if (chunk.length < pageSize) return out;
  }
}
