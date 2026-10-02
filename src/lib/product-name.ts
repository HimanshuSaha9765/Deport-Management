/**
 * Builds the composite display name for a product.
 *
 * Field order:
 *   Product Name -> Size -> Thickness -> Special Feature -> Finish -> Colour -> Material -> Code
 *
 * Rules:
 *  - Blank / "-" / "NA" fields are skipped entirely (no placeholders, no pipes).
 *  - Colour and Material equal to "SS" are treated as the default and are HIDDEN.
 *    Anything else (SS304, Antique, Gold, Brass...) is shown.
 *  - Thickness gets "mm" appended if it is a bare number.
 *
 * Example:
 *   { category: "Door Stopper", code: "DS101", name: "Single Door Stopper",
 *     size: "-", thickness: "12", specialFeature: "Square", finish: "-",
 *     colour: "SS", material: "SS" }
 *   => "Single Door Stopper 12mm Square DS101"
 */

export type ProductAttrs = {
  name: string;
  size?: string | null;
  thickness?: string | null;
  specialFeature?: string | null;
  finish?: string | null;
  colour?: string | null;
  material?: string | null;
  code?: string | null;
};

/** Values that mean "nothing here". */
const BLANKS = new Set(["", "-", "--", "na", "n/a", "none", "nil"]);

/** Values of colour/material that are the unremarkable default and get hidden. */
const DEFAULT_COLOUR_MATERIAL = new Set(["ss"]);

function clean(v?: string | null): string {
  const s = (v ?? "").trim();
  return BLANKS.has(s.toLowerCase()) ? "" : s;
}

function cleanDefaulted(v?: string | null): string {
  const s = clean(v);
  return DEFAULT_COLOUR_MATERIAL.has(s.toLowerCase()) ? "" : s;
}

function normalizeThickness(v: string): string {
  if (!v) return "";
  // bare number like "12" or "1.5" -> "12mm"
  return /^[\d.]+$/.test(v) ? `${v}mm` : v;
}

export function buildProductName(p: ProductAttrs): string {
  const parts = [
    clean(p.name),
    clean(p.size),
    normalizeThickness(clean(p.thickness)),
    clean(p.specialFeature),
    clean(p.finish),
    cleanDefaulted(p.colour),
    cleanDefaulted(p.material),
    clean(p.code),
  ];
  return parts.filter(Boolean).join(" ");
}

/**
 * Same as buildProductName but WITHOUT the code — used on printed bills
 * where the Description column should read naturally.
 */
export function buildProductDescription(p: ProductAttrs): string {
  return buildProductName({ ...p, code: null });
}

/** Lowercased haystack for fast client-side search in the entry dropdowns. */
export function productSearchKey(
  p: ProductAttrs & { category?: string | null },
): string {
  return [p.category, buildProductName(p)]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}
