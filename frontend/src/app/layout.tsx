import type { Metadata } from "next";
import "./globals.css";
import { Banner } from "@/components/Banner";
import { Nav } from "@/components/Nav";

export const metadata: Metadata = { title: "Millet Mama Autopilot", description: "Marketing operations for Millet Mama" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Nav />
        <Banner />
        <main className="mx-auto max-w-6xl p-6">{children}</main>
      </body>
    </html>
  );
}
