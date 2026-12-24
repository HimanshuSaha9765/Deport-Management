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
        return new NextResponse("Blocked: cross-site request.", { status: 403 });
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
  // true when the cookie holds a session the auth server no longer
  // recognises — the cookie is worthless and must be dropped, or every
  // later request repeats the failed refresh (and the user used to have to
  // clear cookies by hand before /login behaved).
  let deadCookie = false;
  try {
    const { data } = await supabase.auth.getSession();
    user = data.session?.user ?? null;

    // The access token lives about an hour. Only when it has actually gone
    // past its expiry do we pay for a network call — which refreshes the
    // cookies as a side effect, so the page render that follows is seamless.
    // An expired-but-refreshable session must NOT bounce to /login; a dead
    // one never reaches this branch and is handled below.
    if (user && (data.session!.expires_at ?? 0) * 1000 <= Date.now()) {
      try {
        const refreshed = await supabase.auth.getUser();
        user = refreshed.data.user ?? null;
        if (!user) deadCookie = true; // refresh returned nothing: session gone
      } catch {
        // refresh refused (AuthApiError): the token is dead server-side
        deadCookie = true;
        user = null;
      }
    }
  } catch {
    deadCookie = true;
    user = null;
  }

  // A dead cookie is stripped here and now: on this response (redirect or
  // normal) and out of the request too, so the rest of this request sees a
  // clean, signed-out state instead of re-reading the rotting session.
  if (deadCookie) {
    let ref = "";
    try {
      ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
    } catch {
      ref = "";
    }
    const doomed = request.cookies
      .getAll()
      .filter((c) => c.name.startsWith(`sb-${ref}-auth-token`))
      .map((c) => c.name);
    if (doomed.length > 0) {
      response = NextResponse.next({ request });
      for (const name of doomed) {
        request.cookies.delete(name);
        response.cookies.delete(name);
      }
    }
  }

  const isPublic = PUBLIC_PREFIXES.some((p) => path.startsWith(p));

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    // carry the cookie deletions onto the redirect as well
    if (deadCookie) {
      let ref = "";
      try {
        ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
      } catch {
        ref = "";
      }
      for (const c of request.cookies.getAll()) {
        if (ref && c.name.startsWith(`sb-${ref}-auth-token`)) redirect.cookies.delete(c.name);
      }
    }
    return redirect;
  }

  // Signed-in cookie ON the login page: getSession() never asked the auth
  // server, so a cookie whose session died server-side in the last hour
  // would bounce / → /login → / forever, and the only escape used to be
  // clearing cookies by hand. Verify ONCE here; strip and stay on /login
  // when the session is actually gone.
  if (user && isPublic) {
    // Only an ANSWER of "no user" proves the session is gone. A thrown
    // error is a network blip (Supabase hiccup / free-tier wobble) — the
    // cookie may be perfectly good, so it must NOT be destroyed here.
    let answered = false;
    let alive = false;
    try {
      const checked = await supabase.auth.getUser();
      answered = true;
      alive = Boolean(checked.data.user);
    } catch {
      answered = false;
    }
    if (answered && !alive) {
      let ref = "";
      try {
        ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
      } catch {
        ref = "";
      }
      for (const c of request.cookies.getAll()) {
        if (ref && c.name.startsWith(`sb-${ref}-auth-token`)) {
          request.cookies.delete(c.name);
          response.cookies.delete(c.name);
        }
      }
      return response; // render the login page with a clean cookie jar
    }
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
