import { useEffect, useMemo, useState } from "react";
import type React from "react";
import { customerQuestionSubmissionSchema, enquiryTypeSchema, normalizeLanguage, orderRequestSubmissionSchema, productSlugSchema, requestNumberSchema, t, type EnquiryType, type LanguageCode, type OrderRequestResponse, type RequestIntent, type SafeCustomer } from "@kkgt/shared";
import { createTelegramSession, deleteDevContent, devContent, getApprovedDocumentDownload, getMyOrderRequest, listMyOrderRequests, patchDevContent, postDevContent, submitCustomerQuestion, submitOrderRequest } from "./lib/api";
import { CatalogueError, listPublicCategories, listPublicContacts, listPublicProducts, getPublicProduct, cataloguePageSize } from "./lib/catalogue/catalogue";
import { productShareUrl } from "./lib/catalogue/share";
import type { CatalogueFilters, PublicCategory, PublicProductCard, PublicProductDetail, SortOption } from "./lib/catalogue/types";
import { applyTelegramTheme, subscribeThemeChanges } from "./lib/telegram/theme";
import { expand, getRawInitData, isTelegramAvailable, openTelegramLink, ready } from "./lib/telegram/telegram";

type Route =
  | { name: "home" }
  | { name: "products"; slug?: string }
  | { name: "finder" }
  | { name: "requests" }
  | { name: "requestDetail"; requestNumber: string }
  | { name: "requestProduct"; slug: string }
  | { name: "askProduct"; slug?: string }
  | { name: "contact" }
  | { name: "callback" }
  | { name: "devContent" };

export function App() {
  const [customer, setCustomer] = useState<SafeCustomer | undefined>();
  const [sessionToken, setSessionToken] = useState<string | undefined>(() => sessionStorage.getItem("kkgt_session_token") ?? undefined);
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
        setSessionToken(session.token);
        sessionStorage.setItem("kkgt_session_token", session.token);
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
      {route.name === "requests" ? <MyRequestsPage language={language} token={sessionToken} /> : null}
      {route.name === "requestDetail" ? <RequestDetailPage language={language} token={sessionToken} requestNumber={route.requestNumber} /> : null}
      {route.name === "requestProduct" ? <OrderRequestPage language={language} token={sessionToken} productSlug={route.slug} /> : null}
      {route.name === "askProduct" ? <QuestionPage language={language} token={sessionToken} productSlug={route.slug} enquiryType="product_question" /> : null}
      {route.name === "callback" ? <QuestionPage language={language} token={sessionToken} enquiryType="callback_request" /> : null}
      {route.name === "devContent" ? <DevContentPage /> : null}
    </main>
  );
}

function Header({ language, setLanguage }: { language: LanguageCode; setLanguage: (language: LanguageCode) => void }) {
  return (
    <header className="app-header">
      <a className="brand-logo" href="/products" aria-label="KKGT catalogue">
        <img src="/brand/kkgt-logo.png" alt="KKGT Import Export" />
      </a>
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
        <a className="button" href="/contact/request-callback">{t(language, "requestCallback")}</a>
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
  const [errorCode, setErrorCode] = useState("");
  const [page, setPage] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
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
      setErrorCode("");
      setStatus("ready");
      preserveUrl(debouncedSearch, categorySlug);
    }).catch((error) => {
      if (controller.signal.aborted) return;
      setErrorCode(error instanceof CatalogueError ? error.code : "catalogue_error");
      setStatus("error");
    });
    return () => controller.abort();
  }, [language, debouncedSearch, categorySlug, sort, page, reloadKey]);

  const hasMore = products.length < total;

  return (
    <section className="catalogue">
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
      {status === "loading" && !products.length ? <SkeletonGrid /> : null}
      {status === "error" ? <ErrorState title={catalogueErrorText(language, errorCode)} onRetry={() => setReloadKey((value) => value + 1)} /> : null}
      {status === "ready" && !products.length ? <EmptyState title={debouncedSearch ? t(language, "noResults") : t(language, "noProducts")} /> : null}
      <div className="product-grid">
        {products.map((product) => <ProductCard product={product} language={language} key={product.id} />)}
      </div>
      {hasMore ? <button className="load-more" onClick={() => setPage(page + 1)}>{t(language, "loadMore")}</button> : null}
    </section>
  );
}

function ProductCard({ product, language }: { product: PublicProductCard; language: LanguageCode }) {
  return (
    <article className="product-card">
      <a href={`/products/${product.slug}`}>{product.imageUrl ? <img className="product-image" src={product.imageUrl} alt={product.imageAltText ?? product.name} /> : <div className="image-fallback" role="img" aria-label={t(language, "imageUnavailable")}>{t(language, "imageUnavailable")}</div>}</a>
      <div className="card-body">
        <p className="eyebrow">{product.categoryName}</p>
        <h2><a href={`/products/${product.slug}`}>{product.name}</a></h2>
        <p className="product-description">{productDescription(product)}</p>
        <SpecList language={language} product={product} />
        <div className="card-actions">
          <a className="button primary" href={`/request/${product.slug}`}>{t(language, "requestThisProduct")}</a>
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
  const translation = product.translations.find((item) => item.language === language) ?? product.translations.find((item) => item.language === "en");

  return (
    <article className="detail">
      <a href="/products" className="back-link">&lt; {t(language, "allProducts")}</a>
      <div className="detail-hero">
        {product.imageUrl ? <img className="product-image large" src={product.imageUrl} alt={product.imageAltText ?? product.name} /> : <div className="image-fallback large" role="img" aria-label={t(language, "imageUnavailable")}>{t(language, "imageUnavailable")}</div>}
        <div className="detail-copy">
          <p className="eyebrow">{product.categoryName}</p>
          <h1>{product.name}</h1>
          <p className="product-description large">{productDescription(product)}</p>
          <SpecList language={language} product={product} />
          <div className="quick-actions">
            <a className="button primary" href={`/request/${product.slug}`}>{t(language, "requestThisProduct")}</a>
            <a className="button" href={`/request/${product.slug}?intent=quotation`}>{t(language, "requestQuotation")}</a>
            <ShareButton slug={product.slug} label={t(language, "shareProduct")} />
          </div>
        </div>
      </div>
      <Section title={t(language, "approvedUses")} visible={Boolean(translation?.applicationTiming || translation?.mixingInformation || product.approvedUses.length)}>
        <Field label="Application timing" value={translation?.applicationTiming} />
        <Field label="Mixing" value={translation?.mixingInformation} />
        <div className="use-list">
          {product.approvedUses.map((use) => (
            <div className="use-item" key={use.id}>
              <Field label="Crop" value={use.crop} />
              <Field label="Target" value={[use.targetType, use.targetName].filter(Boolean).join(": ")} />
              <Field label="Application rate" value={use.applicationRate} />
              <Field label="Application timing" value={use.applicationTiming} />
              <Field label="Mixing" value={use.mixingInformation} />
            </div>
          ))}
        </div>
      </Section>
      <Section title={t(language, "safety")} visible={Boolean(product.translations.find((item) => item.language === language || item.language === "en")?.safetyInformation)}>
        <SafetyFields product={product} language={language} />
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
      <p><a className="button primary" href="/contact/request-callback">{t(language, "requestCallback")}</a></p>
      {contacts.length ? contacts.map((contact) => <p key={`${contact.contact_type}:${contact.value}`}><strong>{contact.label}:</strong> {renderContact(contact)}</p>) : <EmptyState title={t(language, "contactUnavailable")} />}
    </section>
  );
}

function OrderRequestPage({ productSlug, language, token }: { productSlug: string; language: LanguageCode; token?: string }) {
  const params = new URLSearchParams(location.search);
  const intent = normalizeIntent(params.get("intent"));
  const [product, setProduct] = useState<PublicProductDetail | undefined>();
  const [step, setStep] = useState(1);
  const [result, setResult] = useState<OrderRequestResponse | undefined>();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    idempotencyKey: crypto.randomUUID(),
    intent,
    packSizeId: "",
    quantity: "1",
    deliveryMethod: "delivery",
    customerName: "",
    telephone: "",
    region: "",
    cityOrTown: "",
    deliveryAddress: "",
    preferredContactMethod: "telephone",
    customerNote: "",
  });

  useEffect(() => {
    getPublicProduct(productSlug, language).then((item) => {
      setProduct(item);
      setForm((current) => ({ ...current, packSizeId: item?.packSizeOptions[0]?.id ?? "" }));
    }).catch(() => setError(t(language, "productNotFound")));
  }, [productSlug, language]);

  if (!token) return <AuthRequired language={language} />;
  if (!product) return <EmptyState title={error || t(language, "loadingProduct")} />;
  if (result) return <Confirmation language={language} result={result} />;

  async function submit() {
    if (!token || !product) return;
    setSubmitting(true);
    setError("");
    try {
      const body = orderRequestSubmissionSchema.parse({
        ...form,
        productSlug: product.slug,
        quantity: Number(form.quantity),
      });
      setResult(await submitOrderRequest(token, body));
      setForm((current) => ({ ...current, telephone: "", deliveryAddress: "", customerNote: "" }));
    } catch {
      setError(t(language, "networkError"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <h1>{labelForIntent(language, form.intent)}</h1>
      <Progress step={step} />
      {step === 1 ? <div className="detail-section"><h2>{t(language, "product")}</h2><p>{product.name}</p><button onClick={() => setStep(2)}>{t(language, "reviewRequest")}</button></div> : null}
      {step === 2 ? (
        <div className="detail-section">
          <label><span>{t(language, "packSize")}</span><select value={form.packSizeId} onChange={(event) => setForm({ ...form, packSizeId: event.target.value })}>{product.packSizeOptions.map((pack) => <option value={pack.id} key={pack.id}>{pack.label}</option>)}</select></label>
          <label><span>{t(language, "quantity")}</span><input type="number" min="1" max="10000" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} /></label>
          <label><span>{t(language, "delivery")}</span><select value={form.deliveryMethod} onChange={(event) => setForm({ ...form, deliveryMethod: event.target.value })}><option value="delivery">{t(language, "delivery")}</option><option value="pickup">{t(language, "pickup")}</option></select></label>
          <p><a href={`/ask/${product.slug}?type=quantity_help`}>{t(language, "quantityHelp")}</a></p>
          <button onClick={() => setStep(3)}>{t(language, "reviewRequest")}</button>
        </div>
      ) : null}
      {step === 3 ? (
        <div className="detail-section form-grid">
          <Input label={t(language, "customerName")} value={form.customerName} onChange={(value) => setForm({ ...form, customerName: value })} />
          <Input label={t(language, "telephone")} value={form.telephone} onChange={(value) => setForm({ ...form, telephone: value })} />
          <Input label={t(language, "region")} value={form.region} onChange={(value) => setForm({ ...form, region: value })} />
          <Input label={t(language, "city")} value={form.cityOrTown} onChange={(value) => setForm({ ...form, cityOrTown: value })} />
          {form.deliveryMethod === "delivery" ? <Input label={t(language, "deliveryAddress")} value={form.deliveryAddress} onChange={(value) => setForm({ ...form, deliveryAddress: value })} /> : null}
          <Input label={t(language, "customerNote")} value={form.customerNote} onChange={(value) => setForm({ ...form, customerNote: value })} />
          <button onClick={() => setStep(4)}>{t(language, "reviewRequest")}</button>
        </div>
      ) : null}
      {step === 4 ? (
        <div className="detail-section">
          <h2>{t(language, "reviewRequest")}</h2>
          <p>{product.name}</p><p>{form.quantity} x {product.packSizeOptions.find((pack) => pack.id === form.packSizeId)?.label}</p>
          <Notice>{t(language, "notConfirmedSale")}</Notice>
          {error ? <p className="error">{error}</p> : null}
          <button className="primary" disabled={submitting} onClick={submit}>{t(language, "submitRequest")}</button>
        </div>
      ) : null}
    </section>
  );
}

function QuestionPage({ language, token, productSlug, enquiryType }: { language: LanguageCode; token?: string; productSlug?: string; enquiryType: EnquiryType }) {
  const queryType = enquiryTypeSchema.safeParse(new URLSearchParams(location.search).get("type"));
  const type = queryType.success ? queryType.data : enquiryType;
  const [form, setForm] = useState({ idempotencyKey: crypto.randomUUID(), customerName: "", telephone: "", preferredContactMethod: "telephone", question: "" });
  const [result, setResult] = useState<string | undefined>();
  const [error, setError] = useState("");
  if (!token) return <AuthRequired language={language} />;
  const sessionToken = token;
  async function submit() {
    try {
      const body = customerQuestionSubmissionSchema.parse({ ...form, enquiryType: type, productSlug });
      const response = await submitCustomerQuestion(sessionToken, body);
      setResult(response.questionNumber);
      setForm({ idempotencyKey: crypto.randomUUID(), customerName: "", telephone: "", preferredContactMethod: "telephone", question: "" });
    } catch {
      setError(t(language, "networkError"));
    }
  }
  if (result) return <Placeholder title={t(language, "requestReceived")} detail={`${t(language, "requestNumber")}: ${result}`} />;
  return <section><h1>{t(language, type === "callback_request" ? "requestCallback" : "askAboutProduct")}</h1><Notice>{t(language, "technicalReviewRequired")}</Notice><div className="detail-section form-grid"><Input label={t(language, "customerName")} value={form.customerName} onChange={(value) => setForm({ ...form, customerName: value })} /><Input label={t(language, "telephone")} value={form.telephone} onChange={(value) => setForm({ ...form, telephone: value })} /><Input label={t(language, "customerNote")} value={form.question} onChange={(value) => setForm({ ...form, question: value })} />{error ? <p className="error">{error}</p> : null}<button className="primary" onClick={submit}>{t(language, "submitRequest")}</button></div></section>;
}

function MyRequestsPage({ language, token }: { language: LanguageCode; token?: string }) {
  const [requests, setRequests] = useState<OrderRequestResponse[]>([]);
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    if (!token) return;
    listMyOrderRequests(token).then((items) => { setRequests(items); setStatus("ready"); }).catch(() => setStatus("error"));
  }, [token]);
  if (!token) return <AuthRequired language={language} />;
  if (status === "loading") return <EmptyState title={t(language, "loadingCatalogue")} />;
  if (status === "error") return <EmptyState title={t(language, "networkError")} />;
  if (!requests.length) return <EmptyState title={t(language, "noRequestsYet")} />;
  return <section><h1>{t(language, "myRequests")}</h1><div className="use-list">{requests.map((request) => <a className="use-item" href={`/requests/${request.requestNumber}`} key={request.requestNumber}><strong>{request.requestNumber}</strong><p>{labelForIntent(language, request.requestType)} - {request.status}</p><p>{request.items[0]?.productName}</p></a>)}</div></section>;
}

function RequestDetailPage({ language, token, requestNumber }: { language: LanguageCode; token?: string; requestNumber: string }) {
  const [request, setRequest] = useState<any>();
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    if (!token) return;
    getMyOrderRequest(token, requestNumber).then((item) => { setRequest(item); setStatus("ready"); }).catch(() => setStatus("error"));
  }, [token, requestNumber]);
  if (!token) return <AuthRequired language={language} />;
  if (status === "loading") return <EmptyState title={t(language, "loadingCatalogue")} />;
  if (status === "error" || !request) return <EmptyState title={t(language, "productNotFound")} />;
  return <section><h1>{request.requestNumber}</h1><p>{t(language, "currentStatus")}: {request.status}</p><p>{request.items?.[0]?.productName}</p><h2>{t(language, "statusTimeline")}</h2>{request.timeline?.map((item: any) => <p key={item.at}>{formatDate(item.at)} - {item.status}</p>)}</section>;
}

function DevContentPage() {
  const [token, setToken] = useState(() => sessionStorage.getItem("kkgt_local_content_token") ?? "");
  const [content, setContent] = useState<any>();
  const [selectedProductId, setSelectedProductId] = useState("");
  const [status, setStatus] = useState("");
  const selectedProduct = content?.products?.find((product: any) => product.id === selectedProductId);

  async function refresh(activeToken = token) {
    const data = await devContent(activeToken, "/products");
    setContent(data);
    setSelectedProductId((current) => current || data.products?.[0]?.id || "");
  }

  async function saveToken(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    sessionStorage.setItem("kkgt_local_content_token", token);
    await refresh(token);
  }

  async function action(run: () => Promise<unknown>, message = "Saved") {
    try {
      setStatus("");
      await run();
      await refresh();
      setStatus(message);
    } catch {
      setStatus("Action failed. Check token, backend, and required fields.");
    }
  }

  if (!token || !content) {
    return (
      <section>
        <h1>Local Development Tool - Not for Production</h1>
        <form className="detail-section form-grid" onSubmit={saveToken}>
          <Input label="Local manager token" value={token} onChange={setToken} />
          <button className="primary" type="submit">Open local manager</button>
        </form>
      </section>
    );
  }

  return (
    <section>
      <h1>Local Development Tool - Not for Production</h1>
      <Notice>Disabled in production and Telegram. Use only for local product entry.</Notice>
      {status ? <p className="notice">{status}</p> : null}
      <div className="detail-section form-grid">
        <h2>Categories</h2>
        <DevCategoryForm token={token} onDone={() => refresh()} />
        <div className="chip-row">{content.categories?.map((category: any) => <span className="chip" key={category.id}>{category.slug}</span>)}</div>
      </div>
      <div className="detail-section form-grid">
        <h2>Products</h2>
        <DevProductForm token={token} categories={content.categories ?? []} onDone={() => refresh()} />
        <label><span>Selected product</span><select value={selectedProductId} onChange={(event) => setSelectedProductId(event.target.value)}>{content.products?.map((product: any) => <option value={product.id} key={product.id}>{product.name} ({product.is_public ? "public" : "draft"})</option>)}</select></label>
      </div>
      {selectedProduct ? (
        <>
          <div className="detail-section form-grid">
            <h2>Product translations</h2>
            <DevTranslationForm token={token} productId={selectedProduct.id} onDone={() => refresh()} />
          </div>
          <div className="detail-section form-grid">
            <h2>Pack sizes</h2>
            <DevPackForm token={token} productId={selectedProduct.id} onDone={() => refresh()} />
          </div>
          <div className="detail-section form-grid">
            <h2>Product images</h2>
            <p className="muted">Square image, 1200 x 1200 recommended. PNG or WebP preferred. Real packaging only.</p>
            <DevImageForm token={token} productId={selectedProduct.id} onDone={() => refresh()} />
            {selectedProduct.product_images?.map((image: any) => <p key={image.id}>{image.alt_text || image.storage_path} {image.is_primary ? "(primary)" : ""} <button onClick={() => window.confirm("Remove image?") && action(() => deleteDevContent(token, `/images/${image.id}`), "Image removed")}>Remove</button></p>)}
          </div>
          <div className="detail-section form-grid">
            <h2>Product documents</h2>
            <DevDocumentForm token={token} productId={selectedProduct.id} profiles={content.profiles ?? []} onDone={() => refresh()} />
          </div>
          <div className="detail-section form-grid">
            <h2>Technical review</h2>
            <DevReviewForm token={token} productId={selectedProduct.id} profiles={content.profiles ?? []} documents={selectedProduct.product_documents ?? []} onDone={() => refresh()} />
          </div>
          <div className="detail-section form-grid">
            <h2>Publication readiness</h2>
            <button onClick={() => action(async () => setStatus(JSON.stringify(await devContent(token, `/products/${selectedProduct.id}/readiness`))), "Readiness checked")}>Validate Readiness</button>
            <button className="primary" onClick={() => action(() => postDevContent(token, `/products/${selectedProduct.id}/publish`), "Publish attempted")}>Publish Product</button>
            <button onClick={() => action(() => postDevContent(token, `/products/${selectedProduct.id}/unpublish`), "Product unpublished")}>Unpublish Product</button>
            <a className="button" href={`/products/${selectedProduct.slug}`}>Preview product route</a>
          </div>
        </>
      ) : <EmptyState title="Create a product to continue." />}
      <div className="detail-section">
        <button onClick={() => action(async () => downloadJson(await devContent(token, "/export")), "Export created")}>Export local metadata JSON</button>
        <DevImportForm token={token} onDone={() => refresh()} />
      </div>
    </section>
  );
}

function DevCategoryForm({ token, onDone }: { token: string; onDone: () => void }) {
  const [form, setForm] = useState({ slug: "", en: "", am: "", om: "" });
  return <form className="form-grid" onSubmit={(event) => { event.preventDefault(); postDevContent(token, "/categories", { slug: form.slug, names: { en: form.en, am: form.am, om: form.om } }).then(onDone); }}><Input label="Category slug" value={form.slug} onChange={(value) => setForm({ ...form, slug: value })} /><Input label="English name" value={form.en} onChange={(value) => setForm({ ...form, en: value })} /><Input label="Amharic name" value={form.am} onChange={(value) => setForm({ ...form, am: value })} /><Input label="Afaan Oromoo name" value={form.om} onChange={(value) => setForm({ ...form, om: value })} /><button type="submit">Create category</button></form>;
}

function DevProductForm({ token, categories, onDone }: { token: string; categories: any[]; onDone: () => void }) {
  const [form, setForm] = useState({ categoryId: "", slug: "", name: "", activeIngredient: "", formulation: "", countryOfOrigin: "", registrationNumber: "" });
  const categoryId = form.categoryId || categories[0]?.id || "";
  return <form className="form-grid" onSubmit={(event) => { event.preventDefault(); postDevContent(token, "/products", { ...form, categoryId }).then(onDone); }}><label><span>Category</span><select value={categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>{categories.map((category) => <option value={category.id} key={category.id}>{category.slug}</option>)}</select></label><Input label="Product slug" value={form.slug} onChange={(value) => setForm({ ...form, slug: value })} /><Input label="Canonical name" value={form.name} onChange={(value) => setForm({ ...form, name: value })} /><Input label="Active ingredient" value={form.activeIngredient} onChange={(value) => setForm({ ...form, activeIngredient: value })} /><Input label="Formulation" value={form.formulation} onChange={(value) => setForm({ ...form, formulation: value })} /><Input label="Country of origin" value={form.countryOfOrigin} onChange={(value) => setForm({ ...form, countryOfOrigin: value })} /><Input label="Registration number" value={form.registrationNumber} onChange={(value) => setForm({ ...form, registrationNumber: value })} /><button type="submit">Create product</button></form>;
}

function DevTranslationForm({ token, productId, onDone }: { token: string; productId: string; onDone: () => void }) {
  const [form, setForm] = useState({ language: "en", name: "", productPurpose: "", safetyInformation: "" });
  return <form className="form-grid" onSubmit={(event) => { event.preventDefault(); postDevContent(token, `/products/${productId}/translations`, form).then(onDone); }}><label><span>Language</span><select value={form.language} onChange={(event) => setForm({ ...form, language: event.target.value })}><option value="en">English</option><option value="am">Amharic</option><option value="om">Afaan Oromoo</option></select></label><Input label="Name" value={form.name} onChange={(value) => setForm({ ...form, name: value })} /><Input label="Product purpose" value={form.productPurpose} onChange={(value) => setForm({ ...form, productPurpose: value })} /><Input label="Safety information" value={form.safetyInformation} onChange={(value) => setForm({ ...form, safetyInformation: value })} /><button type="submit">Save translation</button></form>;
}

function DevPackForm({ token, productId, onDone }: { token: string; productId: string; onDone: () => void }) {
  const [form, setForm] = useState({ packSize: "1", unit: "L" });
  return <form className="form-grid" onSubmit={(event) => { event.preventDefault(); postDevContent(token, `/products/${productId}/pack-sizes`, form).then(onDone); }}><Input label="Pack size" value={form.packSize} onChange={(value) => setForm({ ...form, packSize: value })} /><Input label="Unit" value={form.unit} onChange={(value) => setForm({ ...form, unit: value })} /><button type="submit">Add pack size</button></form>;
}

function DevImageForm({ token, productId, onDone }: { token: string; productId: string; onDone: () => void }) {
  const [file, setFile] = useState<File | undefined>();
  const [altText, setAltText] = useState("");
  return <form className="form-grid" onSubmit={async (event) => { event.preventDefault(); if (!file) return; postDevContent(token, `/products/${productId}/images`, { fileName: file.name, mimeType: file.type, dataBase64: await fileBase64(file), altText, isPrimary: true }).then(onDone); }}><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setFile(event.target.files?.[0])} /><Input label="Alt text" value={altText} onChange={setAltText} /><button type="submit">Upload primary image</button></form>;
}

function DevDocumentForm({ token, productId, profiles, onDone }: { token: string; productId: string; profiles: any[]; onDone: () => void }) {
  const [file, setFile] = useState<File | undefined>();
  const [form, setForm] = useState({ title: "", documentType: "label", sourceName: "", reviewStatus: "draft", approvedBy: "" });
  return <form className="form-grid" onSubmit={async (event) => { event.preventDefault(); if (!file) return; postDevContent(token, `/products/${productId}/documents`, { ...form, fileName: file.name, mimeType: file.type, dataBase64: await fileBase64(file), approvedBy: form.approvedBy || undefined, approvedAt: form.reviewStatus === "approved" ? new Date().toISOString() : undefined }).then(onDone); }}><input type="file" accept="application/pdf" onChange={(event) => setFile(event.target.files?.[0])} /><Input label="Title" value={form.title} onChange={(value) => setForm({ ...form, title: value })} /><label><span>Document type</span><select value={form.documentType} onChange={(event) => setForm({ ...form, documentType: event.target.value })}><option value="label">Label</option><option value="leaflet">Leaflet</option><option value="technical_data_sheet">Technical data sheet</option></select></label><Input label="Source name" value={form.sourceName} onChange={(value) => setForm({ ...form, sourceName: value })} /><label><span>Review status</span><select value={form.reviewStatus} onChange={(event) => setForm({ ...form, reviewStatus: event.target.value })}><option value="draft">Draft</option><option value="approved">Approved</option></select></label><label><span>Approver</span><select value={form.approvedBy} onChange={(event) => setForm({ ...form, approvedBy: event.target.value })}><option value="">None</option>{profiles.map((profile) => <option value={profile.id} key={profile.id}>{profile.full_name || profile.id}</option>)}</select></label><button type="submit">Upload PDF metadata</button></form>;
}

function DevReviewForm({ token, productId, profiles, documents, onDone }: { token: string; productId: string; profiles: any[]; documents: any[]; onDone: () => void }) {
  const [form, setForm] = useState({ reviewerId: "", sourceDocumentId: "", status: "approved", notes: "" });
  return <form className="form-grid" onSubmit={(event) => { event.preventDefault(); postDevContent(token, `/products/${productId}/technical-review`, { ...form, reviewerId: form.reviewerId || profiles[0]?.id, sourceDocumentId: form.sourceDocumentId || documents[0]?.id, reviewedAt: new Date().toISOString() }).then(onDone); }}><label><span>Reviewer profile</span><select value={form.reviewerId || profiles[0]?.id || ""} onChange={(event) => setForm({ ...form, reviewerId: event.target.value })}>{profiles.map((profile) => <option value={profile.id} key={profile.id}>{profile.full_name || profile.id}</option>)}</select></label><label><span>Source document</span><select value={form.sourceDocumentId || documents[0]?.id || ""} onChange={(event) => setForm({ ...form, sourceDocumentId: event.target.value })}>{documents.map((document) => <option value={document.id} key={document.id}>{document.title}</option>)}</select></label><Input label="Notes" value={form.notes} onChange={(value) => setForm({ ...form, notes: value })} /><button type="submit">Create technical review</button></form>;
}

function DevImportForm({ token, onDone }: { token: string; onDone: () => void }) {
  const [file, setFile] = useState<File | undefined>();
  return <form className="form-grid" onSubmit={async (event) => { event.preventDefault(); if (!file || !window.confirm("Import local metadata JSON? Existing duplicate IDs will be updated.")) return; postDevContent(token, "/import", JSON.parse(await file.text())).then(onDone); }}><input type="file" accept="application/json" onChange={(event) => setFile(event.target.files?.[0])} /><button type="submit">Import metadata JSON</button></form>;
}

function AuthRequired({ language }: { language: LanguageCode }) {
  return <section className="panel"><h1>{t(language, "authenticationRequired")}</h1><p>{t(language, "openInTelegram")}</p></section>;
}

function Confirmation({ language, result }: { language: LanguageCode; result: OrderRequestResponse }) {
  return <section className="panel"><h1>{t(language, "requestReceived")}</h1><p>{t(language, "requestNumber")}: {result.requestNumber}</p><p>{t(language, "currentStatus")}: {result.status}</p><Notice>Your request has been received. A KKGT salesperson will confirm availability, price, payment arrangements and delivery.</Notice><a className="button primary" href="/requests">{t(language, "myRequests")}</a></section>;
}

function Progress({ step }: { step: number }) {
  return <p className="notice">Step {step} of 4</p>;
}

function Input({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label><span>{label}</span><input value={value} onChange={(event) => onChange(event.target.value)} /></label>;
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

function SpecList({ product, language }: { product: PublicProductCard; language: LanguageCode }) {
  const specs = [
    [t(language, "activeIngredient"), product.activeIngredient],
    [t(language, "formulation"), product.formulation],
    [t(language, "packSizes"), product.packSizes.join(", ")],
  ].filter((item): item is [string, string] => Boolean(item[1]));
  if (!specs.length) return null;
  return (
    <dl className="spec-list">
      {specs.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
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

function ErrorState({ title, onRetry }: { title: string; onRetry: () => void }) {
  return <div className="empty" role="status"><p>{title}</p><button onClick={onRetry}>{t("en", "retry")}</button></div>;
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
  if (path === "/" || path === "") return { name: "products" };
  if (path === "/products") return { name: "products" };
  const productMatch = /^\/products\/([^/]+)$/.exec(path);
  if (productMatch) return { name: "products", slug: productMatch[1] };
  if (path === "/finder") return { name: "finder" };
  if (path === "/requests") return { name: "requests" };
  const requestDetailMatch = /^\/requests\/(AGR-\d{4}-\d{5})$/.exec(path);
  if (requestDetailMatch && requestNumberSchema.safeParse(requestDetailMatch[1]).success) return { name: "requestDetail", requestNumber: requestDetailMatch[1] };
  const requestMatch = /^\/request\/([^/]+)$/.exec(path);
  if (requestMatch && productSlugSchema.safeParse(requestMatch[1]).success) return { name: "requestProduct", slug: requestMatch[1] };
  const askMatch = /^\/ask\/([^/]+)$/.exec(path);
  if (askMatch && productSlugSchema.safeParse(askMatch[1]).success) return { name: "askProduct", slug: askMatch[1] };
  if (path === "/contact") return { name: "contact" };
  if (path === "/contact/request-callback") return { name: "callback" };
  if (path === "/dev/content" && import.meta.env.DEV && import.meta.env.VITE_ENABLE_LOCAL_CONTENT_MANAGER === "true" && !isTelegramAvailable()) return { name: "devContent" };
  return { name: "products" };
}

function normalizeIntent(value: string | null): RequestIntent {
  if (value === "quotation") return "quotation";
  if (value === "availability") return "availability_check";
  return "order";
}

function labelForIntent(language: LanguageCode, intent: RequestIntent) {
  if (intent === "quotation") return t(language, "requestQuotation");
  if (intent === "availability_check") return t(language, "checkAvailability");
  return t(language, "requestThisProduct");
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

function productDescription(product: Pick<PublicProductCard, "description" | "activeIngredient" | "formulation">) {
  return product.description || [product.activeIngredient, product.formulation].filter(Boolean).join(" - ") || "Product details coming soon.";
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

function catalogueErrorText(language: LanguageCode, code: string) {
  if (!import.meta.env.DEV) return t(language, "networkError");
  return {
    missing_frontend_configuration: "Missing frontend Supabase configuration. Check apps/web/.env.local and restart Vite.",
    supabase_api_unreachable: "Supabase API is unreachable. Check local Supabase and VITE_SUPABASE_URL.",
    database_function_unavailable: "Catalogue database function is unavailable. Run supabase db reset.",
    access_denied: "Catalogue access denied. Check RLS grants and the publishable key.",
    catalogue_error: t(language, "networkError"),
  }[code] ?? t(language, "networkError");
}

async function fileBase64(file: File) {
  const buffer = await file.arrayBuffer();
  let binary = "";
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function downloadJson(value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "kkgt-local-content-export.json";
  link.click();
  URL.revokeObjectURL(url);
}
