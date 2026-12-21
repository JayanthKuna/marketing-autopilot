// Loader for the demo storefront. It uses a bundled snapshot of the Millet Mama sheets
// (src/data/shop-snapshot.json, copied from data/*.csv and the recipes file) so the shop
// has no runtime link to other folders. Every column is optional: a missing one is skipped.
import snapshot from "@/data/shop-snapshot.json";

export type Grain = "ragi" | "jowar" | "bajra" | "foxtail" | "mixed";

export type Product = {
  sku: string; name: string; price: number | null; pack: string;
  facts: string[]; sweetener: string | null; grain: Grain; upcoming: string | null; seasonal: boolean;
};
export type Recipe = { name: string; steps: string[]; grain: Grain; uses: { sku: string; name: string }[] };
export type Review = { name: string; rating: number | null; text: string };
export type Offer = { title: string; detail: string; sku: string };
export type ShopData = { products: Product[]; recipes: Recipe[]; reviews: Review[]; offers: Offer[]; lines: string[]; loadedFrom: string[] };

type Row = Record<string, string>;

function grainOf(name: string): Grain {
  const n = name.toLowerCase();
  return n.includes("ragi") ? "ragi" : n.includes("jowar") ? "jowar" : n.includes("bajra") ? "bajra" : n.includes("foxtail") ? "foxtail" : "mixed";
}

export function loadShop(): ShopData {
  const loadedFrom = ["bundled snapshot"];
  const snap = snapshot as unknown as Record<string, Row[]>;
  const split = (s?: string) => (s ?? "").split(";").map((x) => x.trim()).filter(Boolean);

  const products: Product[] = (snap.products ?? [])
    .filter((r) => r.name)
    .map((r) => {
      const launching = /\(launching ([^)]+)\)/i.exec(r.name);
      const price = Number(r.price_inr);
      const facts = split(r.key_facts);
      const sweet = (r.sweetened_with ?? "").toLowerCase();
      return {
        sku: r.sku || r.name, name: r.name.replace(/\s*\(launching[^)]*\)/i, ""),
        price: Number.isFinite(price) && r.price_inr ? price : null, pack: r.pack_size || "",
        facts, sweetener: sweet && sweet !== "none" ? sweet : null, grain: grainOf(r.name),
        upcoming: launching ? launching[1] : null, seasonal: facts.some((f) => /seasonal|limited/i.test(f)),
      };
    });

  const recipes: Recipe[] = (snap.recipes ?? [])
    .filter((r) => r.name)
    .map((r) => {
      const steps = (r.steps ?? "").split(/\s+(?:and then|then)\s+|\.\s+/i).map((s) => s.trim()).filter(Boolean);
      const lower = (r.steps ?? "").toLowerCase();
      const uses = products.filter((p) => lower.includes(p.name.toLowerCase().replace(/ classic salted/, "")))
        .map((p) => ({ sku: p.sku, name: p.name }));
      return { name: r.name, steps: steps.length ? steps : [r.steps ?? ""], grain: grainOf(r.name + " " + (r.steps ?? "")), uses };
    });

  // Reviews are only shown when a row says permission=yes: brand rule, see STOREFRONT_NOTES.md.
  const reviews: Review[] = (snap.reviews ?? [])
    .filter((r) => r.text && /^(yes|true|y)$/i.test(r.permission ?? ""))
    .map((r) => ({ name: r.reviewer || r.name || "A customer", rating: Number(r.rating) || null, text: r.text }));

  const offers: Offer[] = products.filter((p) => p.upcoming || p.seasonal).map((p) => ({
    sku: p.sku,
    title: p.upcoming ? `${p.name} lands ${p.upcoming}` : `${p.name} is back for the season`,
    detail: p.upcoming ? "Be first in line for the new batch." : "Limited stock, once it's gone it's gone.",
  }));

  const lines = (snap.pillars ?? []).map((r) => r.pillar).filter(Boolean);
  return { products, recipes, reviews, offers, lines, loadedFrom };
}
