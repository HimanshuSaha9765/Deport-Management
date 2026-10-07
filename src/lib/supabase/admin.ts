import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Service-role client. Bypasses every check in the database.
 *
 * We run without RLS (decision D8), so this is the ONLY client that touches
 * business data, and it must never leave the server. Three rules:
 *   1. Never import this file from a "use client" component.
 *   2. Every mutation must first call a guard from src/lib/auth.ts.
 *   3. SUPABASE_SERVICE_ROLE_KEY has no NEXT_PUBLIC_ prefix, so Next.js will
 *      refuse to bundle it into the browser.
 */
export const db = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
