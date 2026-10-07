import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

/**
 * Auth-only client, bound to the request's cookies.
 * Used for login, logout and reading the current session.
 * It uses the anon key and is NOT used to read or write business data.
 */
export async function createAuthClient() {
  const store = await cookies();
  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            for (const { name, value, options } of list)
              store.set(name, value, options);
          } catch {
            // called from a Server Component — middleware refreshes instead
          }
        },
      },
    },
  );
}
