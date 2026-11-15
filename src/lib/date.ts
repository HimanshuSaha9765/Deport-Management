/**
 * IST, everywhere, always.
 *
 * This is a correctness fix, not a convenience. `new Date().toISOString()`
 * returns UTC. In India that is 5 hours 30 minutes behind, so between midnight
 * and 5:30am local time it reports YESTERDAY. Every "today" default on every
 * entry form was quietly wrong during those hours, and once the app is hosted
 * on a server that runs in UTC (Vercel does) it would be wrong for far more of
 * the day — a bill entered at 7am IST would be stamped with the previous date,
 * landing in the wrong day's cash book and sometimes the wrong financial year.
 *
 * Nothing here depends on the machine's own timezone, so a laptop in the shop
 * and a server in Singapore agree on what day it is.
 */

/** +05:30 in minutes. The one place this number exists. */
const IST_OFFSET_MINUTES = 330;

/** The same instant, shifted so that its UTC fields read as IST wall-clock. */
function shift(d: Date): Date {
  return new Date(d.getTime() + IST_OFFSET_MINUTES * 60_000);
}

/** Today in India as "YYYY-MM-DD". Safe on any server, at any hour. */
export function todayIST(): string {
  return shift(new Date()).toISOString().slice(0, 10);
}

/** Any instant as the Indian calendar date, "YYYY-MM-DD". */
export function toISTDate(d: Date): string {
  return shift(d).toISOString().slice(0, 10);
}

/** Current Indian wall-clock time as "HH:mm". */
export function timeIST(): string {
  return shift(new Date()).toISOString().slice(11, 16);
}

/** "YYYY-MM-DDTHH:mm", the shape a datetime-local input wants. */
export function nowISTInput(): string {
  return shift(new Date()).toISOString().slice(0, 16);
}

/**
 * Indian calendar fields of an instant, for arithmetic that must not drift.
 * Returns UTC getters on a shifted date, which is exactly the IST wall clock.
 */
export function istParts(d: Date = new Date()) {
  const s = shift(d);
  return {
    year: s.getUTCFullYear(),
    month: s.getUTCMonth() + 1, // 1-12, not 0-11
    day: s.getUTCDate(),
    hour: s.getUTCHours(),
    minute: s.getUTCMinutes(),
  };
}

/** Readable IST stamp for printouts and logs: "07 Oct 2026, 14:35". */
export function stampIST(d: Date = new Date()): string {
  const p = istParts(d);
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(p.day)} ${months[p.month - 1]} ${p.year}, ${pad(p.hour)}:${pad(p.minute)}`;
}

/**
 * Entry-date guard: a real, COMPLETE calendar date. Catches the "typed only
 * 26 as the year" class of mistake (a bill once landed in the year 0022 and
 * poisoned outstanding/overdue while staying invisible in every FY-scoped
 * page). Exact YYYY-MM-DD, year 2000..next year — nothing business-specific.
 * Returns the user-facing problem, or null when the date is fine.
 */
export function entryDateProblem(iso: string | undefined | null): string | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return "Enter the complete date — day, month and the FULL year (e.g. 13-01-2026).";
  }
  const y = Number(iso.slice(0, 4));
  const maxY = new Date().getFullYear() + 1;
  if (y < 2000 || y > maxY) {
    return `The year "${iso.slice(0, 4)}" looks wrong. Type all four digits of the year (e.g. 2026).`;
  }
  return null;
}
