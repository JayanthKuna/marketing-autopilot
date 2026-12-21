"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import type { Grain, Product, Recipe, ShopData } from "@/lib/shop-data";

type Tab = "all" | "products" | "recipes";
type Detail = { kind: "product"; item: Product } | { kind: "recipe"; item: Recipe } | null;

const GRAINS: { id: Grain; label: string; note: string }[] = [
  { id: "ragi", label: "Ragi", note: "deep, malty" },
  { id: "jowar", label: "Jowar", note: "light, sweet" },
  { id: "bajra", label: "Bajra", note: "earthy, nutty" },
  { id: "foxtail", label: "Foxtail", note: "soft, golden" },
];
const GRAIN_LABEL: Record<Grain, string> = { ragi: "Ragi", jowar: "Jowar", bajra: "Bajra", foxtail: "Foxtail", mixed: "Mixed millets" };
const rupee = (n: number | null) => (n === null ? "Price soon" : `₹${n}`);

function Seeds({ grain }: { grain: Grain }) {
  // Placeholder pack art: seed shapes scattered deterministically, so server and client render the same.
  const dots = Array.from({ length: 26 }, (_, i) => ({ x: (i * 37) % 100, y: (i * 61 + 13) % 100, r: (i * 29) % 60 - 30 }));
  return (
    <svg className="mm-seeds" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" data-grain={grain}>
      {dots.map((d, i) => <ellipse key={i} cx={d.x} cy={d.y} rx={grain === "bajra" ? 2.6 : 1.6} ry={grain === "bajra" ? 2.6 : 3} transform={`rotate(${d.r} ${d.x} ${d.y})`} />)}
    </svg>
  );
}

function Pack({ grain, title, small }: { grain: Grain; title: string; small: string }) {
  return (
    <div className="mm-pack" data-grain={grain}>
      <Seeds grain={grain} />
      <span className="mm-pack-grain">{GRAIN_LABEL[grain]}</span>
      <span className="mm-pack-title">{title}</span>
      <span className="mm-pack-small">{small}</span>
    </div>
  );
}

export function ShopClient({ data }: { data: ShopData }) {
  const [tab, setTab] = useState<Tab>("all");
  const [grain, setGrain] = useState<Grain | null>(null);
  const [detail, setDetail] = useState<Detail>(null);
  const dlg = useRef<HTMLDialogElement>(null);

  const open = (d: Detail) => { setDetail(d); requestAnimationFrame(() => dlg.current?.showModal()); };
  const close = () => dlg.current?.close();
  const products = data.products.filter((p) => !grain || p.grain === grain);
  const recipes = data.recipes.filter((r) => !grain || r.grain === grain);
  const showP = tab !== "recipes", showR = tab !== "products";
  const tabs: [Tab, string, number][] = [["all", "All", products.length + recipes.length], ["products", "Products", products.length], ["recipes", "Recipes", recipes.length]];
  const countFor = (g: Grain) => data.products.filter((p) => p.grain === g).length;

  return (
    <>
      <div className="mm-demo" role="status">
        <span className="mm-demo-badge">Demo Storefront — Ordering Disabled</span>
        <span className="mm-demo-text">This is a preview page for campaign links. Nothing here can be bought.</span>
      </div>

      <header className="mm-head">
        <Image src="/logo-small.png" alt="Millet Mama" width={450} height={344} className="mm-logo" priority />
        <nav className="mm-tabs" aria-label="Show">
          {tabs.map(([id, label, n]) => (
            <button key={id} className="mm-tab" aria-pressed={tab === id} onClick={() => setTab(id)}>{label} <span>{n}</span></button>
          ))}
        </nav>
      </header>

      <section className="mm-hero">
        <div className="mm-hero-copy">
          <h1>Snack-time ka scene, sorted.</h1>
          <p>Crunchy snacks and breakfast mixes from ragi, jowar, bajra and foxtail millet. Honest ingredients, no maida, tiffin-ready.</p>
        </div>
        <div className="mm-swatches" role="group" aria-label="Pick a grain">
          {GRAINS.map((g) => (
            <button key={g.id} className="mm-swatch" data-grain={g.id} aria-pressed={grain === g.id} onClick={() => setGrain(grain === g.id ? null : g.id)}>
              <Seeds grain={g.id} />
              <strong>{g.label}</strong>
              <em>{g.note}</em>
              <span>{countFor(g.id)} snack{countFor(g.id) === 1 ? "" : "s"}</span>
            </button>
          ))}
        </div>
      </section>

      {data.offers.length > 0 && (
        <section className="mm-offers" aria-label="Offers">
          {data.offers.map((o) => {
            const p = data.products.find((x) => x.sku === o.sku);
            return (
              <button key={o.sku} className="mm-offer" onClick={() => p && open({ kind: "product", item: p })}>
                <b>{o.title}</b><span>{o.detail}</span>
              </button>
            );
          })}
        </section>
      )}

      {grain && (
        <p className="mm-filter">Showing {GRAIN_LABEL[grain]} only. <button onClick={() => setGrain(null)}>Show every grain</button></p>
      )}

      {showP && (
        <section className="mm-section" id="products" aria-labelledby="h-products">
          <h2 id="h-products">The snack shelf</h2>
          {products.length === 0 ? <p className="mm-empty">{data.products.length ? "No snacks use this grain yet. Pick another grain." : "The product list isn't loaded. Check that data/products.csv exists."}</p> : (
            <ul className="mm-grid">
              {products.map((p) => (
                <li key={p.sku} className="mm-card">
                  <Pack grain={p.grain} title={p.name} small={p.pack} />
                  <div className="mm-card-body">
                    <div className="mm-price"><b>{rupee(p.price)}</b>{p.pack && <span>{p.pack}</span>}</div>
                    <div className="mm-facts">
                      {p.facts.filter((f) => !(p.sweetener && /sweetened with/i.test(f))).slice(0, 2).map((f) => <span key={f}>{f}</span>)}
                      {p.sweetener && <span>Sweetened with {p.sweetener}</span>}
                    </div>
                    <button className="mm-btn" onClick={() => open({ kind: "product", item: p })}>View details</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {showR && (
        <section className="mm-section mm-recipes" id="recipes" aria-labelledby="h-recipes">
          <h2 id="h-recipes">Millet recipes</h2>
          <p className="mm-sub">Short ones. Most start with something already in your pantry.</p>
          {recipes.length === 0 ? <p className="mm-empty">{data.recipes.length ? "No recipes use this grain yet. Pick another grain." : "No recipes loaded yet."}</p> : (
            <ul className="mm-rgrid">
              {recipes.map((r) => (
                <li key={r.name}>
                  <button className="mm-recipe" data-grain={r.grain} onClick={() => open({ kind: "recipe", item: r })}>
                    <Seeds grain={r.grain} />
                    <h3>{r.name}</h3>
                    <p>{r.steps[0]}</p>
                    <span className="mm-recipe-meta">{r.steps.length} step{r.steps.length === 1 ? "" : "s"}{r.uses.length ? `, uses ${r.uses.map((u) => u.name).join(" + ")}` : ""}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="mm-section mm-reviews" aria-labelledby="h-reviews">
        <h2 id="h-reviews">What people say</h2>
        {data.reviews.length ? (
          <ul className="mm-rstrip">
            {data.reviews.map((r, i) => (
              <li key={i}>
                {r.rating && <span className="mm-stars" aria-label={`${r.rating} out of 5`}>{"★".repeat(Math.round(r.rating))}</span>}
                <blockquote>{r.text}</blockquote>
                <cite>{r.name}</cite>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mm-empty">No reviews are published yet. We only share a review once the customer says yes in writing. Add rows to data/reviews.csv (reviewer, rating, text, permission=yes) and they appear here.</p>
        )}
      </section>

      <footer className="mm-foot">
        <span>Millet Mama demo storefront. Prices in rupees, packs and facts come from the product sheet.</span>
        <span>Ordering is disabled.</span>
      </footer>

      <dialog ref={dlg} className="mm-dialog" onClose={() => setDetail(null)} onClick={(e) => e.target === dlg.current && close()} aria-labelledby="mm-dlg-title">
        {detail && (
          <div className="mm-dlg-inner">
            <button className="mm-x" onClick={close} aria-label="Close details">Close</button>
            {detail.kind === "product" ? (
              <>
                <Pack grain={detail.item.grain} title={detail.item.name} small={detail.item.pack} />
                <h3 id="mm-dlg-title">{detail.item.name}</h3>
                <p className="mm-dlg-price">{rupee(detail.item.price)}{detail.item.pack && ` for ${detail.item.pack}`}</p>
                {detail.item.upcoming && <p className="mm-note">Launching {detail.item.upcoming}.</p>}
                <ul className="mm-list">
                  {detail.item.facts.map((f) => <li key={f}>{f}</li>)}
                  <li>{detail.item.sweetener ? `Sweetened with ${detail.item.sweetener}` : "No added sweetener"}</li>
                </ul>
                {data.recipes.filter((r) => r.uses.some((u) => u.sku === detail.item.sku)).map((r) => (
                  <button key={r.name} className="mm-link" onClick={() => open({ kind: "recipe", item: r })}>Try it in: {r.name}</button>
                ))}
              </>
            ) : (
              <>
                <h3 id="mm-dlg-title">{detail.item.name}</h3>
                <p className="mm-dlg-price">{GRAIN_LABEL[detail.item.grain]}</p>
                <ol className="mm-steps">{detail.item.steps.map((s, i) => <li key={i}>{s.charAt(0).toUpperCase() + s.slice(1)}.</li>)}</ol>
                {detail.item.uses.map((u) => {
                  const p = data.products.find((x) => x.sku === u.sku);
                  return p && <button key={u.sku} className="mm-link" onClick={() => open({ kind: "product", item: p })}>Made with: {u.name}</button>;
                })}
              </>
            )}
            <button className="mm-btn" disabled>Ordering disabled in this demo</button>
          </div>
        )}
      </dialog>
    </>
  );
}
