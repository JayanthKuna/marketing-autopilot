import { loadShop } from "@/lib/shop-data";
import { ShopClient } from "./ShopClient";

export default function ShopPage() {
  return <ShopClient data={loadShop()} />;
}
