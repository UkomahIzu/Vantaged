import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "../context/ThemeContext";
import { AdminAuthProvider } from "../context/AdminAuthContext";
import { AdminShell } from "../components/AdminShell";

export const metadata: Metadata = {
  title: "Vantaged Admin | Operations & Verification Console",
  description: "Internal platform operations console for contractor verification, CAC checks, audits, and dispute resolution.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased font-sans" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/outfit-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/outfit-latin-ext.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body
        style={{ fontFamily: "'Outfit', var(--vt-font-sans), sans-serif" }}
        className="min-h-full flex flex-col font-sans transition-colors duration-150"
      >
        <ThemeProvider>
          <AdminAuthProvider>
            <AdminShell>{children}</AdminShell>
          </AdminAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
