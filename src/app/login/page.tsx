import LoginForm from "./LoginForm";

/**
 * The login page itself is a server component only so it can read WHY the
 * user landed here (?reason=idle after an idle sign-out) and hand it to the
 * form, which shows the toast.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const sp = await searchParams;
  return <LoginForm signedOutIdle={sp.reason === "idle"} />;
}
