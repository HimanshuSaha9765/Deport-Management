"use client";

import { useEffect } from "react";

/**
 * Registers the service worker (PWA, Request 19). Kept as a tiny client
 * component so the root layout stays a server component. Registration is
 * fire-and-forget — no polling, no timers, no repeated reloads.
 */
export default function SWRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onLoad = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // offline-capability is a progressive enhancement — never block the app
      });
    };
    window.addEventListener("load", onLoad);
    return () => window.removeEventListener("load", onLoad);
  }, []);
  return null;
}
