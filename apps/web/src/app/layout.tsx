import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "EnvCapsule: portable, signed workspace capsules for AI agents", template: "%s · EnvCapsule" },
  description: "Checkpoint an AI agent's sandbox workspace into a content-addressed, Ed25519-signed capsule. Export, verify offline and restore it on any provider, then resume from the recorded plan.",
  icons: { icon: "/icon.svg" }
};

export const viewport: Viewport = { themeColor: "#0c1017", width: "device-width", initialScale: 1 };

/** Rendered per request so the proxy's CSP nonce reaches Next.js scripts. */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await headers();
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper font-sans text-ink">{children}</body>
    </html>
  );
}
