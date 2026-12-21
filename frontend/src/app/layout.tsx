import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree } from "next/font/google";
import "./globals.css";

const heading = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-heading" });
const text = Figtree({ subsets: ["latin"], variable: "--font-text" });
import { Chrome } from "@/components/Chrome";

export const metadata: Metadata = { title: "Millet Mama Autopilot", description: "Marketing operations for Millet Mama" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${heading.variable} ${text.variable} min-h-screen antialiased`}>
        <Chrome>{children}</Chrome>
      </body>
    </html>
  );
}
