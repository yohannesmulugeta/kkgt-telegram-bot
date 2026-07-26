import { useEffect, useMemo, useState } from "react";
import type React from "react";
import { normalizeLanguage, phase4Path, productSlugSchema, t, type LanguageCode, type SafeCustomer } from "@kkgt/shared";
import { createTelegramSession, getApprovedDocumentDownload } from "./lib/api";
import { listPublicCategories, listPublicContacts, listPublicProducts, getPublicProduct, cataloguePageSize } from "./lib/catalogue/catalogue";
import { productShareUrl } from "./lib/catalogue/share";
import type { CatalogueFilters, PublicCategory, PublicProductCard, PublicProductDetail, SortOption } from "./lib/catalogue/types";
import { applyTelegramTheme, subscribeThemeChanges } from "./lib/telegram/theme";
import { expand, getRawInitData, isTelegramAvailable, openTelegramLink, ready } from "./lib/telegram/telegram";

type Route =
  | { name: "home" }
  | { name: "products"; slug?: string }
  | { name: "finder" }
  | { name: "requests" }
  | { name: "contact" }
  | { name: "phase4" };

export function App() {
  const [customer, setCustomer] = useState<SafeCustomer | undefined>();
  const [language, setLanguage] = useState<LanguageCode>(() => normalizeLanguage(new URLSearchParams(location.search).get("lang")));
  const route = parseRoute(location.pathname);

  useEffect(() => {
    applyTelegramTheme();
    ready();
    expand();
    const unsubscribe = subscribeThemeChanges(applyTelegramTheme);
    if (isTelegramAvailable()) {
      createTelegramSession(getRawInitData()).then((session) => {
        setCustomer(session.customer);
        setLanguage(session.customer.preferredLanguage);
      }).catch(() => undefined);
    }
    return unsubscribe;
  }, []);

  return (
    <main className="app">
      <Header language={language} setLanguage={setLanguage} />
      {route.name === "home" ? <Home language={language} /> : null}
      {route.name === "products" && !route.slug ? <CataloguePage language={language} /> : null}
      {route.name === "products" && route.slug ? <ProductDetailPage slug={route.slug} language={language} /> : null}
      {route.name === "contact" ? <ContactPage language={language} /> : null}
      {route.name === "finder" ? <Placeholder title={t(language, "findRightProduct")} detail={t(language, "notImplemented")} /> : null}
      {route.name === "requests" ? <Placeholder title={t(language, "myRequests")} detail={t(language, "notImplemented")} customer={customer} /> : null}
      {route.name === "phase4" ? <Placeholder title={t(language, "phase4Coming")} detail="Request forms are intentionally not implemented in Phase 3." /> : null}
      <BottomNav />
    </main>
  );
}

function Header({ language, setLanguage }: { language: LanguageCode; setLanguage: (language: LanguageCode) => void }) {
  return (
    <header className="app-header">
      <a className="brand" href="/" aria-label="KKGT home">KKGT</a>
      <label className="language">
        <span>{t(language, "selectLanguage")}</span>
        <select value={language} onChange={(event) => setLanguage(normalizeLanguage(event.target.value))}>
          <option value="en">English</option>
          <option value="am">Amharic</option>
          <option value="om">Afaan Oromoo</option>
        </select>
      </label>
    </header>
  );
}

function Home({ language }: { language: LanguageCode }) {
  const [categories, setCategories] = useState<PublicCategory[]>([]);

  useEffect(() => {
    listPublicCategories(language).then(setCategories).catch(() => setCategories([]));
  }, [language]);

  return (
    <section className="home">
      <p className="eyebrow">KKGT Import Export</p>
      <h1>{t(language, "welcome")}</h1>
      <SearchLink language={language} />
      <div className="quick-actions" aria-label="Catalogue actions">
        <a className="button primary" href="/products">{t(language, "browseProducts")}</a>
        <a className="button" href="/finder">{t(language, "findRightProduct")}</a>
        <a className="button" href="/phase-4">{t(language, "requestQuotation")}</a>
        <a className="button" href="/contact">{t(language, "contactUs")}</a>
      </div>
      {categories.length ? (
        <section>
          <h2>{t(language, "categories")}</h2>
          <div className="chip-row">
            {categories.map((category) => <a className="chip" href={`/products?category=${category.slug}`} key={category.id}>{category.name}</a>)}
          </div>
        </section>
      ) : null}
    </section>
  );
}

function SearchLink({ language }: { language: LanguageCode }) {
  const [value, setValue] = useState("");
  return (
    <form className="search" action="/products">
      <label>
        <span>{t(language, "searchProducts")}</span>
        <input name="q" value={value} onChange={(event) => setValue(event.target.value)} maxLength={80} placeholder={t(language, "searchProducts")} />
      </label>
      <button type="submit">{t(language, "searchProducts")}</button>
    </form>
  );
}

function CataloguePage({ language }: { language: LanguageCode }) {
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [products, setProducts] = useState<PublicProductCard[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState(new URLSearchParams(location.search).get("q") ?? "");
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [categorySlug, setCategorySlug] = useState<string | undefined>(new URLSearchParams(location.search).get("category") ?? undefined);
  const [sort, setSort] = useState<SortOption>("recommended");

  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(id);
  }, [search]);

  useEffect(() => {
    listPublicCategories(language).then(setCategories).catch(() => setCategories([]));
  }, [language]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    const filters: CatalogueFilters = { language, search: debouncedSearch, categorySlug, sort, page, pageSize: cataloguePageSize };
    listPublicProducts(filters).then((result) => {
      if (controller.signal.aborted) return;
      setProducts(page === 0 ? result.products : uniqueProducts([...products, ...result.products]));
      setTotal(result.total);
      setStatus("ready");
      preserveUrl(debouncedSearch, categorySlug);
    }).catch(() => !controller.signal.aborted && setStatus("error"));
    return () => controller.abort();
  }, [language, debouncedSearch, categorySlug, sort, page]);

  const hasMore = products.length < total;

  return (
    <section>
      <h1>{t(language, "allProducts")}</h1>
      <div className="catalogue-toolbar">
        <label>
          <span>{t(language, "searchProducts")}</span>
          <input value={search} maxLength={80} onChange={(event) => { setPage(0); setSearch(event.target.value); }} />
        </label>
        <label>
          <span>{t(language, "sort")}</span>
          <select value={sort} onChange={(event) => { setPage(0); setSort(event.target.value as SortOption); }}>
            <option value="recommended">{t(language, "recommended")}</option>
            <option value="name_asc">{t(language, "nameAsc")}</option>
            <option value="name_desc">{t(language, "nameDesc")}</option>
            <option value="recently_reviewed">{t(language, "recentlyReviewed")}</option>
          </select>
        </label>
      </div>
      <div className="chip-row" aria-label={t(language, "categories")}>
        <button className={!categorySlug ? "chip active" : "chip"} onClick={() => { setPage(0); setCategorySlug(undefined); }}>{t(language, "allProducts")}</button>
        {categories.map((category) => <button className={categorySlug === category.slug ? "chip active" : "chip"} onClick={() => { setPage(0); setCategorySlug(category.slug); }} key={category.id}>{category.name}</button>)}
      </div>
      <p className="muted">{total} {t(language, "allProducts").toLowerCase()}</p>
      {status === "loading" && !products.length ? <SkeletonGrid /> : null}
      {status === "error" ? <EmptyState title={t(language, "networkError")} /> : null}
      {status === "ready" && !products.length ? <EmptyState title={debouncedSearch ? t(language, "noResults") : t(language, "noProducts")} /> : null}
      <div className="product-grid">
        {products.map((product) => <ProductCard product={product} language={language} key={product.id} />)}
      </div>
      {hasMore ? <button className="load-more" onClick={() => setPage(page + 1)}>{t(language, "loadMore")}</button> : products.length ? <p className="muted center">{t(language, "endOfResults")}</p> : null}
    </section>
  );
}

function ProductCard({ product, language }: { product: PublicProductCard; language: LanguageCode }) {
  return (
    <article className="product-card">
      <div className="image-fallback" role="img" aria-label={t(language, "imageUnavailable")}>{t(language, "imageUnavailable")}</div>
      <div className="card-body">
        <p className="eyebrow">{product.categoryName}</p>
        <h2>{product.name}</h2>
        <Field label={t(language, "activeIngredient")} value={product.activeIngredient} />
        <Field label={t(language, "formulation")} value={product.formulation} />
        {product.packSizes.length ? <p><strong>{t(language, "packSizes")}:</strong> {product.packSizes.join(", ")}</p> : null}
        <div className="card-actions">
          <a className="button primary" href={`/products/${product.slug}`}>{t(language, "viewDetails")}</a>
          <ShareButton slug={product.slug} label={t(language, "shareProduct")} />
        </div>
      </div>
    </article>
  );
}

function ProductDetailPage({ slug, language }: { slug: string; language: LanguageCode }) {
  const [product, setProduct] = useState<PublicProductDetail | undefined>();
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "not_found">("loading");

  useEffect(() => {
    if (!productSlugSchema.safeParse(slug).success) {
      setStatus("not_found");
      return;
    }
    setStatus("loading");
    getPublicProduct(slug, language).then((result) => {
      setProduct(result);
      setStatus(result ? "ready" : "not_found");
    }).catch(() => setStatus("error"));
  }, [slug, language]);

  if (status === "loading") return <EmptyState title={t(language, "loadingProduct")} />;
  if (status === "not_found") return <EmptyState title={t(language, "productNotFound")} />;
  if (status === "error" || !product) return <EmptyState title={t(language, "networkError")} />;

  return (
    <article className="detail">
      <a href="/products" className="back-link">← {t(language, "allProducts")}</a>
      <div className="detail-hero">
        <div className="image-fallback large" role="img" aria-label={t(language, "imageUnavailable")}>{t(language, "imageUnavailable")}</div>
        <div>
          <p className="eyebrow">{product.categoryName}</p>
          <h1>{product.name}</h1>
          <Field label={t(language, "activeIngredient")} value={product.activeIngredient} />
          <Field label={t(language, "formulation")} value={product.formulation} />
          <Field label="Country of origin" value={product.countryOfOrigin} />
          <Field label="Registration number" value={product.registrationNumber} />
          {product.packSizes.length ? <p><strong>{t(language, "packSizes")}:</strong> {product.packSizes.join(", ")}</p> : null}
          <div className="quick-actions">
            <a className="button primary" href={phase4Path(product.slug)}>{t(language, "requestThisProduct")}</a>
            <a className="button" href={phase4Path(product.slug)}>{t(language, "checkAvailability")}</a>
            <ShareButton slug={product.slug} label={t(language, "shareProduct")} />
          </div>
        </div>
      </div>
      <Notice>{t(language, "sourceBackedNotice")}</Notice>
      <Section title={t(language, "productPurpose")} visible={Boolean(product.productPurpose)}><p>{product.productPurpose}</p></Section>
      <Section title={t(language, "approvedUses")} visible={product.approvedUses.length > 0}>
        <Notice>{t(language, "productSafetyNotice")}</Notice>
        <div className="use-list">
          {product.approvedUses.map((use) => (
            <div className="use-item" key={use.id}>
              <Field label="Crop" value={use.crop} />
              <Field label="Target" value={[use.targetType, use.targetName].filter(Boolean).join(": ")} />
              <Field label="Application rate" value={use.applicationRate} />
              <Field label="Application timing" value={use.applicationTiming} />
              <Field label="Mixing" value={use.mixingInformation} />
              <Field label="PHI" value={use.preHarvestInterval} />
              <Field label="REI" value={use.reEntryInterval} />
            </div>
          ))}
        </div>
      </Section>
      <Section title={t(language, "safety")} visible={Boolean(product.translations.find((item) => item.language === language || item.language === "en")?.safetyInformation)}>
        <SafetyFields product={product} language={language} />
      </Section>
      <Section title={t(language, "documents")} visible={product.documents.length > 0}>
        <div className="document-list">
          {product.documents.map((document) => <DocumentButton document={document} key={document.id} />)}
        </div>
      </Section>
      <Section title={t(language, "technicalReview")} visible={Boolean(product.lastReviewedAt)}>
        <p>{t(language, "lastReviewed")}: {formatDate(product.lastReviewedAt)}</p>
      </Section>
      <Section title={t(language, "relatedProducts")} visible={product.relatedProducts.length > 0}>
        <Notice>{t(language, "productSafetyNotice")}</Notice>
        <div className="product-grid">{product.relatedProducts.map((item) => <ProductCard product={item} language={language} key={item.id} />)}</div>
      </Section>
    </article>
  );
}

function ContactPage({ language }: { language: LanguageCode }) {
  const [contacts, setContacts] = useState<any[]>([]);
  useEffect(() => { listPublicContacts().then(setContacts).catch(() => setContacts([])); }, []);
  return (
    <section>
      <h1>{t(language, "contactUs")}</h1>
      {contacts.length ? contacts.map((contact) => <p key={`${contact.contact_type}:${contact.value}`}><strong>{contact.label}:</strong> {renderContact(contact)}</p>) : <EmptyState title={t(language, "contactUnavailable")} />}
    </section>
  );
}

function DocumentButton({ document }: { document: { id: string; title: string; documentType: string } }) {
  const [status, setStatus] = useState("");
  async function openDocument() {
    try {
      const result = await getApprovedDocumentDownload(document.id);
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch {
      setStatus("Document unavailable");
    }
  }
  return <button onClick={openDocument}>{document.title || document.documentType}{status ? ` - ${status}` : ""}</button>;
}

function ShareButton({ slug, label }: { slug: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function share() {
    const url = productShareUrl(import.meta.env.VITE_PUBLIC_WEB_ORIGIN || location.origin, slug);
    if (navigator.share) await navigator.share({ title: "KKGT product", url });
    else {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    }
  }
  return <button onClick={share}>{copied ? "Copied" : label}</button>;
}

function SafetyFields({ product, language }: { product: PublicProductDetail; language: LanguageCode }) {
  const translation = product.translations.find((item) => item.language === language) ?? product.translations.find((item) => item.language === "en");
  return (
    <>
      <Field label="Safety" value={translation?.safetyInformation} />
      <Field label="PPE" value={translation?.ppe} />
      <Field label="Storage" value={translation?.storage} />
      <Field label="Disposal" value={translation?.disposal} />
    </>
  );
}

function Field({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return <p><strong>{label}:</strong> {value}</p>;
}

function Section({ title, visible, children }: { title: string; visible: boolean; children: React.ReactNode }) {
  if (!visible) return null;
  return <section className="detail-section"><h2>{title}</h2>{children}</section>;
}

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="notice">{children}</p>;
}

function Placeholder({ title, detail, customer }: { title: string; detail: string; customer?: SafeCustomer }) {
  return <section className="panel"><h1>{title}</h1><p>{detail}</p>{customer ? <p className="muted">Telegram customer #{customer.telegramUserId}</p> : null}</section>;
}

function EmptyState({ title }: { title: string }) {
  return <div className="empty" role="status">{title}</div>;
}

function SkeletonGrid() {
  return <div className="product-grid">{Array.from({ length: 4 }, (_, index) => <div className="skeleton" key={index} />)}</div>;
}

function BottomNav() {
  const path = location.pathname;
  return (
    <nav className="bottom-nav">
      <a className={path.startsWith("/products") || path === "/" ? "active" : ""} href="/products">Products</a>
      <a className={path.startsWith("/finder") ? "active" : ""} href="/finder">Product Finder</a>
      <a className={path.startsWith("/requests") ? "active" : ""} href="/requests">My Requests</a>
      <a className={path.startsWith("/contact") ? "active" : ""} href="/contact">Contact</a>
    </nav>
  );
}

function parseRoute(path: string): Route {
  if (path === "/" || path === "") return { name: "home" };
  if (path === "/products") return { name: "products" };
  const productMatch = /^\/products\/([^/]+)$/.exec(path);
  if (productMatch) return { name: "products", slug: productMatch[1] };
  if (path === "/finder") return { name: "finder" };
  if (path === "/requests") return { name: "requests" };
  if (path === "/contact") return { name: "contact" };
  if (path === "/phase-4") return { name: "phase4" };
  return { name: "products" };
}

function preserveUrl(search: string, categorySlug?: string) {
  const url = new URL(location.href);
  search.trim() ? url.searchParams.set("q", search.trim()) : url.searchParams.delete("q");
  categorySlug ? url.searchParams.set("category", categorySlug) : url.searchParams.delete("category");
  history.replaceState(null, "", url);
}

function uniqueProducts(products: PublicProductCard[]) {
  return [...new Map(products.map((product) => [product.id, product])).values()];
}

function renderContact(contact: any) {
  const value = String(contact.value);
  if (contact.contact_type === "telegram" && /^https:\/\/t\.me\//.test(value)) {
    return <button className="link-button" onClick={() => openTelegramLink(value)}>{value}</button>;
  }
  if (contact.contact_type === "phone") return <a href={`tel:${value}`}>{value}</a>;
  if (contact.contact_type === "email") return <a href={`mailto:${value}`}>{value}</a>;
  if (/^https:\/\//.test(value)) return <a href={value} target="_blank" rel="noreferrer noopener">{value}</a>;
  return value;
}

function formatDate(value?: string) {
  return value ? new Date(value).toLocaleDateString() : "";
}
