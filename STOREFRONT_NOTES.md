# Demo storefront (`/shop`): decisions and changes

A front-end-only preview shop for Millet Mama. Campaign links (Telegram, email) can point here so reviewers land somewhere that looks like a brand site. **Nothing can be bought.**

## What it is
- Route: `/shop` (public, no login). It has **no link to the dashboard**: the URL goes out in posts, so it must not point anyone at the Autopilot.
- A permanent **"Demo Storefront — Ordering Disabled"** badge in the top strip, a disabled button in every detail dialog, and a footer line.
- Tabs: All / Products / Recipes. The four grain swatches in the hero also filter both lists (click again to clear).

## Where the content comes from (read-only)
| Section | Source | Notes |
|---|---|---|
| Product cards | `data/products.csv` | name, price, pack size, key facts, sweetener. Grain is read from the name (ragi, jowar, bajra, foxtail, else "mixed"). |
| Offers banner | `data/products.csv` | Derived, not invented: "launching <date>" in a name becomes a launch offer; "seasonal"/"limited" in key facts becomes a seasonal offer. No discounts exist in the data, so none are shown. |
| Recipes | `backend/app/supplement/recipes.csv` (falls back to `data/recipes.csv`) | Only `name` and `steps` exist. No prep or cook times are in the data, so none are shown; the card shows step count and which products it uses (matched by product name in the steps). |
| Reviews | `data/reviews.csv` (does not exist yet) | See decision 3. |
| Voice | `data/brand_voice.md` | Hero line "Snack-time ka scene, sorted." is the brand's own phrase. "No maida", "tiffin-ready", "honest ingredients" come from the same file. |

Missing file or column gives an empty list and an explanatory message, never a crash.

## Decisions
1. **Public route.** The dashboard proxy (`src/proxy.ts`) redirects everything to `/login`. Campaign links must work for people with no login, so `shop` is added to its allow-list. Nothing else became public.
2. **No dashboard chrome or link.** The root layout always wrapped pages in the dashboard nav, alert banner and padded column. A small `Chrome` component now skips those on `/shop`. Dashboard pages render exactly as before.
3. **No invented reviews.** No CSV holds reviews, and the brand rules say never use customer names or reviews without written permission. The strip shows an honest empty state. To fill it, create `data/reviews.csv` with `reviewer,rating,text,permission`; only rows with `permission=yes` appear.
4. **Brand-rule safe copy.** No "guilt-free", "superfood" or health claims. Jaggery and cane-sugar products say "Sweetened with …" and never "sugar-free". The only nutrition claim is the product sheet's own "5 g protein per pack".
5. **Look.** Deliberately away from the dashboard's amber-on-cream. Palette is taken from the grains themselves: ragi plum-brown `#5A2A3A`, jowar straw `#EFD9A0`, bajra sage `#4F6F61`, foxtail gold `#D8A31A`, on a pale millet-mist ground `#E8ECE0` with ragi-ink text `#2B1520`, and chilli red `#B8302A` for offers. Each product and recipe is coloured by its grain, so the shelf reads like a row of packs.
6. **One bold move.** The hero swatches (paint-chip style, staggered rise on load, doubling as filters). Everything else stays quiet. Type: Bricolage Grotesque (display, condensed width for headlines) with Newsreader (body, serif).
7. **Placeholder imagery.** No image URLs exist, so pack art is CSS/SVG: a grain colour field with scattered seed shapes, the name and the pack size.
8. **Styles are isolated.** All CSS is in `shop.css` under `.mm` / `.mm-*` classes and loads only on `/shop`. Fonts load through the shop's own layout.
9. **Fresh data.** The page re-reads the CSVs on each visit (`force-dynamic`), so edits show without a rebuild.

## Known limits
- Deployment: on Vercel with Root Directory `frontend`, files outside it (`data/`, `backend/`) may not be available at runtime. Locally and in a repo-wide build they are. If the live shop comes up empty, copy the CSVs under `frontend/` and add that path to `src/lib/shop-data.ts`.
- Visual check was limited to confirming the page renders and serves with the right content; do a quick look on a phone width before sharing widely.

## Files
Added: `frontend/src/app/shop/{layout.tsx,page.tsx,ShopClient.tsx,shop.css}`, `frontend/src/lib/shop-data.ts`, `frontend/src/components/Chrome.tsx`, this file.
Changed: `frontend/src/app/layout.tsx` (uses `Chrome`), `frontend/src/proxy.ts` (`shop` allow-listed).
Untouched: backend, API routes, Supabase.

## Fixes after first review
- Button and recipe-card text was dark-on-dark because the shop's base `button` colour rule outranked component colours. It now uses `:where()` so component colours win.
- Pack titles no longer clip: pack art has a minimum height instead of a fixed ratio.
- Duplicate "Sweetened with �" chip removed.
- Removed the back link to the dashboard.

## Data is now a bundled snapshot
The shop no longer reads `data/` or `backend/` at runtime. `frontend/src/data/shop-snapshot.json` holds a copy of products, recipes and pillars, so it works on Vercel with Root Directory `frontend`. To refresh after editing the CSVs, regenerate that JSON (each CSV's rows as objects keyed by header). Reviews: add objects with `reviewer`, `rating`, `text` and `permission: "yes"` under `reviews`; only rows with permission yes show.
