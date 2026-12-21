import { loadShop } from "@/lib/shop-data";
import { ShopClient } from "./ShopClient";

export const dynamic = "force-dynamic"; // re-read the CSVs on each visit so edits show without a rebuild

export default function ShopPage() {
  return <ShopClient data={loadShop()} />;
}
