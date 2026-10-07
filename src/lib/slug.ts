/**
 * Readable record URLs: /incoming/1-vikas-traders-2026-04-12
 *
 * Only the LEADING NUMBER is meaningful — it is the row id, which is stable
 * and unique. Everything after the first dash is decoration for humans and
 * search, and is never parsed. That means a supplier can be renamed, or a
 * bill's date corrected, without any old link breaking.
 */

/** "Vikas Traders & Co." -> "vikas-traders-co" */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** Build "<id>-<name>-<date>", skipping any blank part. */
export function recordSlug(
  id: number,
  ...parts: (string | null | undefined)[]
): string {
  const tail = parts
    .map((p) => slugify(String(p ?? "")))
    .filter(Boolean)
    .join("-");
  return tail ? `${id}-${tail}` : String(id);
}

/** Read the id back out of a slug. Returns NaN if the segment is not a record. */
export function idFromSlug(slug: string): number {
  return Number.parseInt(slug, 10);
}
