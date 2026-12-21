import type { Metadata } from "next";
import { Bricolage_Grotesque, Newsreader } from "next/font/google";
import "./shop.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-mm-display", axes: ["opsz", "wdth"] });
const body = Newsreader({ subsets: ["latin"], variable: "--font-mm-body", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "Millet Mama: demo storefront",
  description: "Preview of the Millet Mama shop. Ordering is switched off.",
};

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return <div className={`mm ${display.variable} ${body.variable}`}>{children}</div>;
}
