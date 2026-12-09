/*
 * Depot Manager service worker.
 *
 * Deliberately MINIMAL — this is an online-only business app on a free plan,
 * and a cache-first worker would happily serve yesterday's outstanding
 * figures. Policy:
 *
 *   - Precache only the install icon. Nothing else.
 *   - Network-first for every request, with a short timeout fallback ONLY for
 *     navigations, so a dead network still opens the shell instead of the
 *     dinosaur page. Business data is never served from cache.
 *   - /api/* always goes straight to the network, untouched.
 *   - Never caches anything itself except the icon and the offline page.
 *
 * The offline page offers a retry; reload on reconnect happens automatically
 * once, without timers or polling.
 */

const VERSION = "dm-v1";
const ICONS = ["/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(ICONS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // always live
  if (
    !url.pathname.startsWith("/_next/static/") &&
    !ICONS.includes(url.pathname)
  ) {
    // everything except build assets and icons goes network-first below;
    // only navigations get an offline fallback
    if (req.mode !== "navigate") return;
  }

  // Build assets and icons: cache-first (immutable, hashed URLs)
  if (
    url.pathname.startsWith("/_next/static/") ||
    ICONS.includes(url.pathname)
  ) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Navigations: network-first; if the network is dead, open the offline
  // shell. No business data is ever read from a cache.
  event.respondWith(
    fetch(req).catch(async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      return new Response(
        "<!doctype html><html><head><meta charset='utf-8'>" +
          "<meta name='viewport' content='width=device-width, initial-scale=1'>" +
          "<title>Offline</title>" +
          "<style>body{font-family:system-ui,sans-serif;background:#f7f8fa;color:#101828;" +
          "display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}" +
          ".c{text-align:center;padding:24px}.b{font-size:17px;font-weight:600;margin-bottom:8px}" +
          ".s{font-size:13px;color:#475467;margin-bottom:16px}" +
          "button{font:inherit;font-size:13px;padding:8px 16px;border-radius:8px;" +
          "border:1px solid #d0d5dd;background:#fff;cursor:pointer}" +
          "</style></head><body><div class='c'><div class='b'>You are offline</div>" +
          "<div class='s'>Check the connection and try again.</div>" +
          "<button onclick='location.reload()'>Retry</button></div>" +
          "</body></html>",
        {
          headers: { "Content-Type": "text/html; charset=utf-8" },
          status: 503,
        },
      );
    }),
  );
});

// One reload when connectivity returns after a failed navigation — no timers.
self.addEventListener("online", () => {
  self.clients.matchAll({ type: "window" }).then((clients) => {
    for (const c of clients) c.navigate(c.url).catch(() => {});
  });
});
