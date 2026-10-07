import "server-only";

/**
 * Fail loudly, at the door, in plain words.
 *
 * Without this, a missing environment variable shows up much later as
 * "Invalid API key" or an empty list halfway through a page — and an empty
 * list is indistinguishable from "you have no customers yet". That is exactly
 * the class of silent failure this project keeps getting bitten by.
 *
 * The check runs once per process because this module is imported by the
 * clients that need the values.
 */

type Required = {
  NEXT_PUBLIC_SUPABASE_URL: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
};

function read(): Required {
  const missing: string[] = [];

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!anon) missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!service) missing.push("SUPABASE_SERVICE_ROLE_KEY");

  if (missing.length > 0) {
    throw new Error(
      `Missing environment variable${missing.length > 1 ? "s" : ""}: ` +
        `${missing.join(", ")}. ` +
        `Locally these live in .env.local; when hosted they go in the host's ` +
        `environment settings. The app cannot reach the database without them.`,
    );
  }

  // A service-role key that somehow carries the public prefix would be bundled
  // into the browser by Next.js. Worth one line to make that impossible.
  if (process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY must never be prefixed with NEXT_PUBLIC_. " +
        "That prefix ships the key to every visitor's browser, which would " +
        "hand anyone full read and write access to the whole database.",
    );
  }

  return {
    NEXT_PUBLIC_SUPABASE_URL: url!,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anon!,
    SUPABASE_SERVICE_ROLE_KEY: service!,
  };
}

export const env = read();
