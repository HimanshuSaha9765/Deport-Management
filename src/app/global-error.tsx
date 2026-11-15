"use client";

/**
 * The last line of defence: something broke in the root layout itself, so even
 * the app shell is gone. This file must therefore render its own <html> and
 * <body>, and must not import anything that could be the thing that failed —
 * no components, no stylesheet classes that depend on the build. Inline
 * styles only.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
          background: "#f6f7f9",
          color: "#1a1d21",
        }}
      >
        <div
          style={{
            maxWidth: 420,
            padding: 24,
            borderRadius: 10,
            border: "1px solid #e3e6ea",
            background: "#fff",
          }}
        >
          <h1 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>
            The application could not start
          </h1>
          <p style={{ fontSize: 13, color: "#5c6470", marginTop: 8 }}>
            Your data is safe. This is a fault in the app itself, not in your records.
            Try reloading; if it persists, the server log will have the details.
          </p>
          <button
            onClick={reset}
            style={{
              marginTop: 12,
              padding: "7px 14px",
              fontSize: 13,
              fontWeight: 500,
              color: "#fff",
              background: "#2563eb",
              border: 0,
              borderRadius: 6,
              cursor: "pointer",
            }}
          >
            Reload
          </button>
          {error.digest && (
            <p style={{ fontSize: 11, color: "#8a919c", marginTop: 16 }}>
              Reference: <code>{error.digest}</code>
            </p>
          )}
        </div>
      </body>
    </html>
  );
}
