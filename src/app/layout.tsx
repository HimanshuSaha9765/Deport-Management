import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Depot Management",
  description: "Multi-depot inventory, sales and receivables management",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

/** Root layout holds no chrome — /login must render without the app shell. */
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
