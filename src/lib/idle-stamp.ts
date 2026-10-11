/**
 * The browser-side "a human was last here at…" stamp used by IdleLogout.
 *
 * One tiny module so the key and its helpers live in exactly one place.
 * The login page MUST clear this stamp — it describes the PREVIOUS session,
 * and a stamp left over from an idle-expired visit would make the app shell
 * sign the freshly logged-in user straight back out (request 17 #5, the
 * "first login bounces, second login works" bug).
 */
export const IDLE_STAMP = "dm_last_seen";

export function readIdleStamp(): number {
  try {
    return Number(localStorage.getItem(IDLE_STAMP) || 0);
  } catch {
    return 0;
  }
}

export function writeIdleStamp(at: number = Date.now()): void {
  try {
    localStorage.setItem(IDLE_STAMP, String(at));
  } catch {
    /* private mode — the server gate still applies */
  }
}

export function clearIdleStamp(): void {
  try {
    localStorage.removeItem(IDLE_STAMP);
  } catch {
    /* nothing to clear */
  }
}
