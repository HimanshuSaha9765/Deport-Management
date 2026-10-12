import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Next 16 renamed the "middleware" convention to "proxy".
 *
 * Two jobs:
 *   1. Keep the Supabase auth cookie fresh and bounce signed-out visitors.
 *   2. Refuse cross-site form posts.
 *
 * Job 1 is convenience — the real permission check is in src/lib/auth.ts and
 * runs on every page and every action regardless. Job 2 is genuine security
 * and cannot be done anywhere else, because by the time a server action runs
 * the request has already been accepted.
 */

/** Paths reachable without a session. Everything else requires one. */
const PUBLIC_PREFIXES = ["/login"];

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // ── CSRF: a state-changing request must come from this very site ────────
  //
  // Server actions are POSTs. Without this check, any website your browser
  // visits while signed in could post a hidden form to /payments and record a
  // payment as you — your session cookie would be sent automatically. Next.js
  // has its own protection, but it is one setting away from being bypassed,
  // and a second lock on the front door costs nothing.
  //
  // Origin is set by the browser on every cross-site POST and cannot be forged
  // by page script, which is exactly what makes it worth trusting here.
  if (request.method === "POST") {
    const origin = request.headers.get("origin");
    const host = request.headers.get("host");

    if (origin && host) {
      let originHost = "";
      try {
        originHost = new URL(origin).host;
      } catch {
        originHost = "";
      }

      if (originHost !== host) {
        return new NextResponse("Blocked: cross-site request.", {
          status: 403,
        });
      }
    }
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) {
            response.cookies.set(name, value, {
              ...options,
              // Never readable by page script, so a cross-site scripting bug
              // cannot steal the session.
              httpOnly: true,
              // HTTPS only once deployed; left open on localhost so dev works.
              secure: process.env.NODE_ENV === "production",
              // The cookie is not sent on requests started by another site.
              sameSite: "lax",
              path: "/",
            });
          }
        },
      },
    },
  );

  // Cheap first: read the session out of the cookie WITHOUT the network.
  // Wrapped, because a stale cookie whose refresh token was already
  // destroyed server-side (old dev session, sign-out, idle kill) throws
  // AuthApiError when auth-js tries to refresh it. That must read as
  // "not signed in" — never as a crash or a scary stack trace.
  let user = null;
  try {
    const { data } = await supabase.auth.getSession();
    user = data.session?.user ?? null;

    // The access token lives about an hour. Only when it has actually gone
    // past its expiry do we pay for a network call — which refreshes the
    // cookies as a side effect, so the page render that follows is seamless.
    // An expired-but-refreshable session must NOT bounce to /login; a dead
    // one never reaches this branch and is handled below.
    if (user && (data.session!.expires_at ?? 0) * 1000 <= Date.now()) {
      const refreshed = await supabase.auth.getUser();
      user = refreshed.data.user ?? null;
    }
  } catch {
    // dead refresh token: auth-js has already dropped the cookie; we simply
    // carry on as signed out and the redirect below does the rest
    user = null;
  }

  const isPublic = PUBLIC_PREFIXES.some((p) => path.startsWith(p));

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (user && isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
