/**
 * Financial-year helpers. Indian FY: 1 April -> 31 March.
 *
 * A FY is identified by its START year. FY 2026-27 => startYear 2026.
 * NOTE: stock is deliberately NOT scoped to a financial year — it is continuous.
 * Only money/reporting is FY-scoped.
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

export function fyFromDate(d: Date = new Date()): number {
  // Jan(0) Feb(1) Mar(2) belong to the previous FY
  return d.getMonth() < 3 ? d.getFullYear() - 1 : d.getFullYear();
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

/** List of selectable FYs, newest first. */
export function fyOptions(firstYear = 2024): FinancialYear[] {
  const now = fyFromDate();
  const out: FinancialYear[] = [];
  for (let y = now; y >= firstYear; y--) out.push(makeFY(y));
  return out;
}
