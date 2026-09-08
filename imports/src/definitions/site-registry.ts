export type CountryImporterSpec = {
  key: string;
  countrySlug: "in" | "np" | "pk" | "lk";
  name: string;
  website: string;
  adapterKey?: string;
  version?: string;
  strategy?: "HTTP" | "JSON" | "BROWSER";
  enabled: boolean;
  config: Record<string, unknown>;
  notes: string;
};

const strictDetail = {
  itemSelector: "[itemtype*='Product']",
  selectors: {
    name: "[itemprop=name]", price: "[itemprop=price]@content", unit: "[itemprop=size], [itemprop=weight]",
    brand: "[itemprop=brand]", url: "[itemprop=url]@href", availability: "[itemprop=availability]@href",
    image: "[itemprop=image]@src", description: "[itemprop=description]", sku: "[itemprop=sku]",
  },
};

const sessionPending = (hosts: string[], discoveryUrl: string, extra: Record<string, unknown> = {}) => ({
  hosts, discovery: "category", discoveryUrl, browserFallback: true, browserFallbackOnAccessDenied: true, discoverApi: true,
  categoryMapping: { itemSelector: "[itemtype*='Product']", selectors: strictDetail.selectors }, detailMapping: strictDetail,
  ...extra,
});

const sitemap = (hosts: string[], discoveryUrl: string, detailPathPattern: string, extra: Record<string, unknown> = {}) => ({
  hosts, discovery: "sitemap", discoveryUrl, detailPathPattern, browserFallback: true, browserFallbackOnAccessDenied: true,
  detailMapping: strictDetail, ...extra,
});

const shopify = (host: string, collection = "all") => ({
  hosts: [host, `www.${host}`, "cdn.shopify.com"], discovery: "category", discoveryUrl: `https://${host}/collections/${collection}`, detailMapping: strictDetail,
  api: {
    url: `https://${host}/collections/${collection}/products.json?limit={limit}&page={page}`, method: "GET", itemsPath: "products", variantsPath: "variants",
    pagination: { type: "page", start: 1, step: 1 },
    fields: {
      name: "title", price: "__variant.price", inStock: "__variant.available",
      url: `template-url:https://${host}/products/{handle}`, image: "images.0.src", unit: "__variant.title", brand: "vendor",
      description: "body_html", sku: "__variant.sku", barcode: ["__variant.barcode", "tags"], category: "product_type",
    },
    stock: { path: "__variant.available" },
  },
});

/**
 * Five high-usage retail targets per added country. `enabled` means the
 * current public contract is specific enough to run without inventing data.
 * Pending targets remain centrally configurable but fail before harvesting
 * until a worker-local location/session or an authorized feed is supplied.
 */
export const COUNTRY_IMPORTERS: CountryImporterSpec[] = [
  { key: "blinkit-india", countrySlug: "in", name: "Blinkit", website: "https://blinkit.com/", enabled: false, strategy: "BROWSER", config: sessionPending(["blinkit.com"], "https://blinkit.com/", { sessionSetupRequired: true }), notes: "Location/session-gated. Configure worker-local bootstrap fields and an observed public catalog API before enabling." },
  { key: "zepto-india", countrySlug: "in", name: "Zepto", website: "https://www.zepto.com/", enabled: false, strategy: "BROWSER", config: sessionPending(["zepto.com"], "https://www.zepto.com/", { sessionSetupRequired: true }), notes: "Location/session-gated. Configure worker-local bootstrap and approved API contract before enabling." },
  { key: "swiggy-instamart-india", countrySlug: "in", name: "Swiggy Instamart", website: "https://www.swiggy.com/instamart", enabled: false, strategy: "BROWSER", config: sessionPending(["swiggy.com"], "https://www.swiggy.com/instamart", { sessionSetupRequired: true }), notes: "Location/session-gated and product crawling is restricted. Use an authorized feed or operator-established anonymous session." },
  { key: "bigbasket-india", countrySlug: "in", name: "BigBasket", website: "https://www.bigbasket.com/", enabled: false, strategy: "BROWSER", config: sessionPending(["bigbasket.com"], "https://www.bigbasket.com/", { sessionSetupRequired: true }), notes: "Location/session-gated. Raw HTTP is denied; enable only after a worker session and approved JSON map are configured." },
  { key: "jiomart-india", countrySlug: "in", name: "JioMart", website: "https://www.jiomart.com/", enabled: true, strategy: "JSON", config: {
    hosts: ["jiomart.com", "www.jiomart.com", "jiomartjcp.com", "cdn1.jiomartjcp.com"], discovery: "category", discoveryUrl: "https://www.jiomart.com/", detailMapping: strictDetail,
    api: {
      url: "https://www.jiomart.com/ext/vertex/application/api/v1.0/products?q=&f=department%3Agroceries&page_no={page}", method: "GET", headers: { "accept": "application/json", "x-location-detail": "{\"pincode\":\"400001\",\"country\":\"INDIA\",\"country_iso_code\":\"IN\"}" }, itemsPath: "items",
      pagination: { type: "page", start: 1, step: 1 }, nextCursorPath: "page.next_id",
      fields: { name: "name", price: "price.effective.min", inStock: "sellable", url: "template-url:https://www.jiomart.com/p/groceries/{slug}", image: "medias.0.url", unit: "template:{net-quantity-value} {net-quantity-unit}", brand: "brand.name", sku: "sku_code", barcode: "item_code", category: "hierarchy.l1_category.name" },
      stock: { path: "sellable", equals: true },
    },
  }, notes: "Public grocery JSON endpoint with an explicit non-secret pincode header; location remains a definition value and can be changed centrally." },

  { key: "daraz-nepal", countrySlug: "np", name: "Daraz Nepal dMart", website: "https://www.daraz.com.np/dmart/", adapterKey: "daraz", version: "2026-09-07.1", enabled: false, config: { hosts: ["daraz.com.np"], discovery: "embedded-json", catalogUrl: "https://www.daraz.com.np/dmart/", browserFallback: true }, notes: "Registry target retained, but current dMart surface returned no verifiable product records; disabled until a public catalog/API contract is confirmed." },
  { key: "foodmandu-nepal", countrySlug: "np", name: "Foodmandu OneMart", website: "https://foodmandu.com/", enabled: false, strategy: "BROWSER", config: sessionPending(["foodmandu.com"], "https://foodmandu.com/", { sessionSetupRequired: true }), notes: "Merchant and location must be selected before the structured OneMart menu API can be recorded." },
  { key: "bigmart-nepal", countrySlug: "np", name: "BigMart", website: "https://www.bigmart.com.np/", enabled: false, strategy: "BROWSER", config: sessionPending(["bigmart.com.np"], "https://www.bigmart.com.np/", { sessionSetupRequired: true }), notes: "JavaScript catalog requires worker-side API discovery and a verified price map." },
  { key: "bhatbhateni-nepal", countrySlug: "np", name: "Bhat-Bhateni", website: "https://www.bbsm.com.np/", enabled: false, config: sessionPending(["bbsm.com.np"], "https://www.bbsm.com.np/"), notes: "Major chain, but no verified public priced catalog. Registry-only until an authorized feed or app API is verified." },
  { key: "goket-nepal", countrySlug: "np", name: "Goket", website: "https://www.goket.com.np/", enabled: false, strategy: "BROWSER", config: sessionPending(["goket.com.np"], "https://www.goket.com.np/", { sessionSetupRequired: true }), notes: "Marketing storefront does not expose prices; requires verified application API or provider feed." },

  { key: "metro-pakistan", countrySlug: "pk", name: "METRO Online", website: "https://www.metro-online.pk/home", enabled: false, strategy: "BROWSER", config: sessionPending(["metro-online.pk", "admin.metro-online.pk"], "https://www.metro-online.pk/home", { sessionSetupRequired: true }), notes: "Store and dynamic request state are required. Keep API execution inside the browser session or use an authorized feed." },
  { key: "imtiaz-pakistan", countrySlug: "pk", name: "Imtiaz", website: "https://shop.imtiaz.com.pk/", enabled: false, strategy: "BROWSER", config: sitemap(["shop.imtiaz.com.pk", "imtiaz.com.pk"], "https://shop.imtiaz.com.pk/sitemap.xml", "^/product/", { sessionSetupRequired: true }), notes: "Public product sitemap is valid, but prices require a branch selection; enable after worker-local session setup." },
  { key: "naheed-pakistan", countrySlug: "pk", name: "Naheed", website: "https://www.naheed.pk/", enabled: false, config: sitemap(["naheed.pk"], "https://www.naheed.pk/pub/media/sitemap.xml", "^/(?!pub/).+"), notes: "Magento sitemap index retained, but current public detail requests are access denied; disabled until a worker session or authorized feed is configured." },
  { key: "foodpanda-pakistan", countrySlug: "pk", name: "foodpanda pandamart", website: "https://www.foodpanda.pk/groceries", enabled: false, strategy: "BROWSER", config: sessionPending(["foodpanda.pk"], "https://www.foodpanda.pk/groceries", { sessionSetupRequired: true }), notes: "Location/session-gated. No CAPTCHA bypass; configure an authorized location or feed." },
  { key: "alfatah-pakistan", countrySlug: "pk", name: "Al-Fatah", website: "https://alfatah.pk/", enabled: true, strategy: "JSON", config: shopify("alfatah.pk"), notes: "Public Shopify product JSON; every variant is a distinct inventory candidate with explicit availability." },

  { key: "keells-srilanka", countrySlug: "lk", name: "Keells", website: "https://www.keellssuper.com/", enabled: false, strategy: "BROWSER", config: sitemap(["keellssuper.com"], "https://www.keellssuper.com/sitemap.xml", "^/productDetail\\?itemcode=", { sessionSetupRequired: true }), notes: "Product IDs are public, but price detail is JavaScript/API backed and the sitemap may challenge raw HTTP." },
  { key: "cargills-srilanka", countrySlug: "lk", name: "Cargills Online", website: "https://cargillsonline.com/", enabled: true, strategy: "JSON", config: {
    hosts: ["cargillsonline.com"], discovery: "category", discoveryUrl: "https://cargillsonline.com/", detailMapping: strictDetail,
    api: {
      url: "https://cargillsonline.com/Web/GetDynamicSection/", method: "POST", body: {}, itemsPath: "$.*.Data.*",
      singlePage: true,
      fields: { name: "ItemName", price: "Price", inStock: "IsSaleable", url: "template-url:https://cargillsonline.com/ProductDetails/Product/{ItemName}?ID={EnId}", image: ["WebImage", "ItemImage"], unit: "template:{UnitSize} {UOM}", description: ["Description", "ShortDescription"], sku: "SKUCODE", category: "CategoryCode" },
      stock: { allOf: [{ path: "IsSaleable", equals: true }, { path: "Inventory", gt: 0 }] },
    },
  }, notes: "Public homepage product JSON; banners and category rows are filtered, with compound availability requiring saleable and positive inventory." },
  { key: "glomark-srilanka", countrySlug: "lk", name: "Glomark", website: "https://glomark.lk/", enabled: false, config: sitemap(["glomark.lk"], "https://glomark.lk/sitemap.xml", "^/[^/]+/p/\\d+/?$") , notes: "Public sitemap retained, but current sampled detail URLs returned stale/not-found JSON; disabled until an API/detail contract is verified." },
  { key: "spar2u-srilanka", countrySlug: "lk", name: "SPAR2U", website: "https://spar2u.lk/", enabled: true, strategy: "JSON", config: shopify("spar2u.lk", "grocery"), notes: "Public grocery-collection Shopify JSON with per-variant price, unit, SKU and availability." },
  { key: "arpico-srilanka", countrySlug: "lk", name: "Arpico Supercentre", website: "https://www.arpicosupercentre.com/", enabled: false, strategy: "BROWSER", config: sessionPending(["arpicosupercentre.com"], "https://www.arpicosupercentre.com/"), notes: "Major chain, but its public site is challenged and has no verified public priced catalog. Registry-only pending a feed." },
];

export const INDIA_IMPORTERS = COUNTRY_IMPORTERS.filter((site) => site.countrySlug === "in");
export const NEPAL_IMPORTERS = COUNTRY_IMPORTERS.filter((site) => site.countrySlug === "np");
export const PAKISTAN_IMPORTERS = COUNTRY_IMPORTERS.filter((site) => site.countrySlug === "pk");
export const SRI_LANKA_IMPORTERS = COUNTRY_IMPORTERS.filter((site) => site.countrySlug === "lk");
