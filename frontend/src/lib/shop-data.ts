// Read-only loader for the demo storefront. Reads the CSVs in data/ (and the
// recipes file the backend already ships) at request/build time. Every column
// is optional: a missing file or column gives an empty list, never a crash.
import { readFileSync } from "node:fs";
import path from "node:path";

export type Grain = "ragi" | "jowar" | "bajra" | "foxtail" | "mixed";

export type Product = {
  sku: string; name: string; price: number | null; pack: string;
  facts: string[]; sweetener: string | null; grain: Grain; upcoming: string | null; seasonal: boolean;
};
export type Recipe = { name: string; steps: string[]; grain: Grain; uses: { sku: string; name: string }[] };
export type Review = { name: string; rating: number | null; text: string };
export type Offer = { title: string; detail: string; sku: string };
export type ShopData = { products: Product[]; recipes: Recipe[]; reviews: Review[]; offers: Offer[]; lines: string[]; loadedFrom: string[] };

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

// `next dev` / `next build` run from frontend/, so data/ is one level up.
function readCsv(candidates: string[], loaded: string[]): Record<string, string>[] {
  for (const rel of candidates) {
    try {
      const rows = parseCsv(readFileSync(path.join(process.cwd(), rel), "utf8"));
      loaded.push(rel.replace(/^(\.\.\/)+/, ""));
      return rows;
    } catch { /* try the next location */ }
  }
  return [];
}

function grainOf(name: string): Grain {
  const n = name.toLowerCase();
  return n.includes("ragi") ? "ragi" : n.includes("jowar") ? "jowar" : n.includes("bajra") ? "bajra" : n.includes("foxtail") ? "foxtail" : "mixed";
}

export function loadShop(): ShopData {
  const loadedFrom: string[] = [];
  const split = (s?: string) => (s ?? "").split(";").map((x) => x.trim()).filter(Boolean);

  const products: Product[] = readCsv(["../data/products.csv", "data/products.csv"], loadedFrom)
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

  const recipes: Recipe[] = readCsv(["../backend/app/supplement/recipes.csv", "../data/recipes.csv"], loadedFrom)
    .filter((r) => r.name)
    .map((r) => {
      const steps = (r.steps ?? "").split(/\s+(?:and then|then)\s+|\.\s+/i).map((s) => s.trim()).filter(Boolean);
      const lower = (r.steps ?? "").toLowerCase();
      const uses = products.filter((p) => lower.includes(p.name.toLowerCase().replace(/ classic salted/, "")))
        .map((p) => ({ sku: p.sku, name: p.name }));
      return { name: r.name, steps: steps.length ? steps : [r.steps ?? ""], grain: grainOf(r.name + " " + (r.steps ?? "")), uses };
    });

  // Reviews are only shown when a row says permission=yes: brand rule, see STOREFRONT_NOTES.md.
  const reviews: Review[] = readCsv(["../data/reviews.csv"], loadedFrom)
    .filter((r) => r.text && /^(yes|true|y)$/i.test(r.permission ?? ""))
    .map((r) => ({ name: r.reviewer || r.name || "A customer", rating: Number(r.rating) || null, text: r.text }));

  const offers: Offer[] = products.filter((p) => p.upcoming || p.seasonal).map((p) => ({
    sku: p.sku,
    title: p.upcoming ? `${p.name} lands ${p.upcoming}` : `${p.name} is back for the season`,
    detail: p.upcoming ? "Be first in line for the new batch." : "Limited stock, once it's gone it's gone.",
  }));

  const lines = readCsv(["../data/content_pillars.csv"], loadedFrom).map((r) => r.pillar).filter(Boolean);
  return { products, recipes, reviews, offers, lines, loadedFrom };
}
