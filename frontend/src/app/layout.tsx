import type { Metadata } from "next";
import "./globals.css";
import { Chrome } from "@/components/Chrome";

export const metadata: Metadata = { title: "Millet Mama Autopilot", description: "Marketing operations for Millet Mama" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Chrome>{children}</Chrome>
      </body>
    </html>
  );
}
