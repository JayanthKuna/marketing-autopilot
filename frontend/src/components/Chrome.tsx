"use client";
import { usePathname } from "next/navigation";
import { Banner } from "./Banner";
import { Nav } from "./Nav";

// The dashboard chrome (nav, alert banner, padded column) wraps every page except the public storefront.
export function Chrome({ children }: { children: React.ReactNode }) {
  if (usePathname().startsWith("/shop")) return <>{children}</>;
  return (
    <>
      <Nav />
      <Banner />
      <main className="mx-auto max-w-6xl p-4 sm:p-6">{children}</main>
    </>
  );
}
