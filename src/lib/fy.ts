import { istParts } from "@/lib/date";
/**
 * Financial-year helpers. Indian FY: 1 April -> 31 March.
 *
 * A FY is identified by its START year. FY 2026-27 => startYear 2026.
 *
 * NOTHING here is hardcoded. The list of selectable years is DERIVED:
 *   - from the `financial_years` table (rows created on demand), and
 *   - always includes the FY of today's date.
 * See getFinancialYears() in the data layer (Phase 1).
 *
 * NOTE: stock is deliberately NOT scoped to a financial year — it is continuous.
 * Only money and reporting are FY-scoped.
 */

export type FinancialYear = {
  startYear: number;
  /** e.g. "2026-27" */
  label: string;
  /** ISO date, inclusive */
  start: string;
  /** ISO date, inclusive */
  end: string;
};

/** Lifecycle of a financial year. Drives what the UI allows. */
export type FyStatus =
  | "open" // normal, entries allowed
  | "closed" // locked: no new entries, data still fully present and queryable
  | "archived"; // exported and purged: only the summary + exported file remain

export function fyFromDate(d: Date = new Date()): number {
  // Indian calendar fields, never the server's own timezone. On a UTC host,
  // 1 April 00:30 IST is still 31 March in UTC — which would put the very
  // first entries of a new financial year into the old one.
  const { year, month } = istParts(d);
  // Jan(1) Feb(2) Mar(3) belong to the previous FY
  return month < 4 ? year - 1 : year;
}

export function makeFY(startYear: number): FinancialYear {
  const endYY = String((startYear + 1) % 100).padStart(2, "0");
  return {
    startYear,
    label: `${startYear}-${endYY}`,
    start: `${startYear}-04-01`,
    end: `${startYear + 1}-03-31`,
  };
}

export function currentFY(): FinancialYear {
  return makeFY(fyFromDate());
}

/** Which FY does a given date fall in? Used to stamp every transaction. */
export function fyOfDate(isoDate: string): number {
  return fyFromDate(new Date(isoDate + "T00:00:00"));
}

export function isWithinFY(isoDate: string, startYear: number): boolean {
  return fyOfDate(isoDate) === startYear;
}

/**
 * Build the switcher list from the FY rows that actually exist in the database,
 * always including today's FY even if no row exists yet.
 * No hardcoded start year anywhere.
 */
export function buildFyList(existingStartYears: number[]): FinancialYear[] {
  const set = new Set(existingStartYears);
  set.add(fyFromDate());
  return [...set].sort((a, b) => b - a).map(makeFY);
}
