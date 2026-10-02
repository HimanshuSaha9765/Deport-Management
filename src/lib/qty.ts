/**
 * Quantity model.
 *
 * A line's quantity is entered as:  boxes × pieces-per-box  +  loose pieces
 *
 * We store ALL THREE separately:
 *   boxes          integer   how many full boxes
 *   pieces_per_box integer   the packing chosen for this line (a product can have several)
 *   loose_pieces   integer   miscellaneous / odd pieces outside a box
 *
 * and derive total pieces for stock math. Loose is kept separate (not merged into
 * total) because that is how the godown actually counts and verifies.
 */

export type QtyInput = {
  boxes: number;
  piecesPerBox: number;
  loosePieces: number;
};

export const EMPTY_QTY: QtyInput = {
  boxes: 0,
  piecesPerBox: 0,
  loosePieces: 0,
};

/** Total pieces — the only number stock arithmetic ever uses. */
export function totalPieces(q: QtyInput): number {
  const b = Math.max(0, Math.trunc(q.boxes || 0));
  const p = Math.max(0, Math.trunc(q.piecesPerBox || 0));
  const l = Math.max(0, Math.trunc(q.loosePieces || 0));
  return b * p + l;
}

/**
 * Turn a loose piece count back into boxes + loose, for displaying stock
 * on hand in a way the godown recognises. Needs a packing to divide by.
 */
export function piecesToBoxes(
  pieces: number,
  piecesPerBox: number,
): { boxes: number; loosePieces: number } {
  if (!piecesPerBox || piecesPerBox <= 0)
    return { boxes: 0, loosePieces: pieces };
  return {
    boxes: Math.floor(pieces / piecesPerBox),
    loosePieces: pieces % piecesPerBox,
  };
}

/** "12 box × 20 + 7 = 247 pcs" — the live hint shown under the entry row. */
export function describeQty(q: QtyInput): string {
  const total = totalPieces(q);
  const bits: string[] = [];
  if (q.boxes > 0 && q.piecesPerBox > 0)
    bits.push(`${q.boxes} box × ${q.piecesPerBox}`);
  if (q.loosePieces > 0) bits.push(`${q.loosePieces} loose`);
  if (bits.length === 0) return "0 pcs";
  return `${bits.join(" + ")} = ${total} pcs`;
}

/** Short form for lists/printouts: "247" or "247 (12×20+7)". */
export function formatQtyLine(q: QtyInput, withBreakdown = false): string {
  const total = totalPieces(q);
  if (!withBreakdown) return String(total);
  if (q.boxes > 0 && q.piecesPerBox > 0) {
    const loose = q.loosePieces > 0 ? `+${q.loosePieces}` : "";
    return `${total} (${q.boxes}×${q.piecesPerBox}${loose})`;
  }
  return String(total);
}

/* ───────────────────────────────────────────────
   Reorder bands:  Low < Enough < Good < Bulk
   Thresholds are set per product, in pieces.
   ─────────────────────────────────────────────── */

export type ReorderBand = "low" | "enough" | "good" | "bulk";

export type ReorderThresholds = {
  /** below or equal to this => low */
  lowMax: number;
  /** below or equal to this => enough */
  enoughMax: number;
  /** below or equal to this => good; above => bulk */
  goodMax: number;
};

export function reorderBand(
  pieces: number,
  t: ReorderThresholds | null,
): ReorderBand | null {
  if (!t) return null;
  if (pieces <= t.lowMax) return "low";
  if (pieces <= t.enoughMax) return "enough";
  if (pieces <= t.goodMax) return "good";
  return "bulk";
}

export const BAND_STYLE: Record<
  ReorderBand,
  { label: string; className: string }
> = {
  low: { label: "Low", className: "bg-neg-soft text-neg" },
  enough: { label: "Enough", className: "bg-warn-soft text-warn" },
  good: { label: "Good", className: "bg-pos-soft text-pos" },
  bulk: { label: "Bulk", className: "bg-brand-soft text-brand" },
};
