/**
 * Money is ALWAYS stored and passed around as integer paise.
 * Never use a float for money anywhere in this codebase.
 */

/** 1234.56 (rupees, from user input) -> 123456 (paise) */
export function toPaise(rupees: number | string): number {
  const n = typeof rupees === "string" ? parseFloat(rupees || "0") : rupees;
  if (!isFinite(n)) return 0;
  return Math.round(n * 100);
}

/** 123456 (paise) -> 1234.56 (rupees, number) */
export function toRupees(paise: number): number {
  return paise / 100;
}

const INR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 123456 -> "₹1,234.56" */
export function formatPaise(paise: number): string {
  return INR.format(paise / 100);
}

/** 123456 -> "₹1,235"  (compact, for dashboard cards) */
export function formatPaiseShort(paise: number): string {
  const r = paise / 100;
  const abs = Math.abs(r);
  if (abs >= 1e7) return `₹${(r / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `₹${(r / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `₹${(r / 1e3).toFixed(1)}K`;
  return `₹${r.toFixed(0)}`;
}

/** Indian grouping for plain numbers (quantities). */
export const formatQty = new Intl.NumberFormat("en-IN").format;
