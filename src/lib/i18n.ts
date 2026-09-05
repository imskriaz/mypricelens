// i18n — lightweight dictionary-based translation (EN + বাংলা BN).
// This module is CLIENT-SAFE (pure dictionaries, no next/headers). Server
// components resolve the language via @/lib/i18n-server (cookie-driven) and
// pass lang + t down; client components import makeT/LANGS directly. Adding a
// language = add a dictionary below + a locale code in LANGS.

export const LANGS = [
  { code: "en", label: "English", flag: "🌐" },
  { code: "bn", label: "বাংলা", flag: "🇧🇩" },
] as const;

export type Lang = "en" | "bn";
export const LANG_COOKIE = "pl_lang";
export const DEFAULT_LANG: Lang = "en";

export function isLang(v: string | undefined | null): v is Lang {
  return v === "en" || v === "bn";
}

type Dict = Record<string, string>;

const en: Dict = {
  // header / nav
  "nav.products": "Products",
  "nav.trends": "Trends",
  "nav.market": "Marketplace",
  "nav.providers": "Providers",
  "nav.community": "Community",
  "nav.activity": "Activity",
  "nav.cart": "Cart",
  "nav.signin": "Sign in",
  "nav.signout": "Sign out",
  "nav.myActivity": "My activity",
  "nav.smartTools": "Smart tools",
  "nav.support": "Support & tickets",
  "nav.feedback": "Feedback & ideas",
  "nav.shopDashboard": "Shop dashboard",
  "nav.admin": "Admin console",
  "nav.searchPlaceholder": "Search products…",
  "nav.trendingNow": "Trending now",
  "nav.fullDirectory": "Full product directory",
  "nav.language": "Language",
  "nav.country": "Country",
  "nav.notifications": "Notifications",
  "nav.markAllRead": "Mark all read",
  "nav.noNotifications": "No notifications yet. Watch a product (♥ on its page) to get price alerts.",
  // mega menus
  "mega.trendsTitle": "What's moving today",
  "mega.marketTitle": "Live in the Market",
  "mega.providersTitle": "Provider directory",
  "mega.services": "services",
  "mega.offers": "supply offers",
  "mega.verified": "verified",
  "mega.shopNow": "Shop now",
  // home
  "home.heroTitle": "Know the fair price before you shop",
  "home.heroSub": "Daily prices from every shop we track, community reports, and the trends behind them.",
  "home.bestPicks": "Best picks today",
  "home.movers": "Moving today",
  "home.categories": "Shop by category",
  "home.communityPulse": "Community pulse",
  "home.marketIndex": "Market index",
  "home.decoded": "market prices, decoded",
  "home.heroBody": "Published provider snapshots and community-reported prices — always separate, never mixed.",
  "home.submitShop": "Submit a shop to track",
  "home.searchPlaceholder": "Search {country} products… (onion, rice, milk)",
  "home.searchBtn": "Search",
  "home.statProducts": "Products",
  "home.statShops": "Configured shops",
  "home.statPrices": "Prices today",
  "home.statReports": "Community reports",
  // products
  "products.title": "All products",
  "products.filters": "Filters",
  "products.tracked": "tracked",
  "products.noMatch": "No products match your filters",
  "products.sort": "Sort",
  "products.inStockOnly": "In stock only",
  "products.hasCommunity": "Has community price",
  "products.priceRange": "Price range",
  "products.brand": "Brand",
  "products.unit": "Unit",
  "products.shop": "Shop",
  "products.topShops": "Top 5 stores",
  "products.moreShops": "+{n} more stores we track",
  "products.allShops": "All stores",
  "products.clearFilters": "Clear all",
  "products.apply": "Apply filters",
  "products.results": "{n} results",
  "products.category": "Category",
  "products.subcategory": "Subcategory",
  "products.from": "from",
  "products.to": "to",
  // cart
  "cart.title": "Your cart",
  "cart.livesNote": "Country-level and account-free — it lives in this browser. Prices refresh every time you open it.",
  "cart.delivery": "Delivery",
  "cart.smartPlan": "Smart delivery plan",
  "cart.basketTotals": "Basket totals per shop",
  "cart.smartList": "Smart shopping list",
  "cart.free": "FREE",
  "cart.deliveryCharge": "delivery",
  "cart.grandTotal": "Total with delivery",
  "cart.splitPlan": "Split across shops",
  "cart.singlePlan": "One shop for everything",
  "cart.empty": "Your cart is empty",
  "cart.browse": "Browse products",
  // product page
  "product.bestPrice": "Best price now",
  "product.otherShops": "Other shops",
  "product.about": "About this product",
  "product.communityPrices": "Community prices",
  "product.discussion": "Discussion",
  "product.priceTrail": "Price trail",
  "product.watch": "Watch",
  "product.share": "Share",
  "product.addToCart": "Add to cart",
  "product.meta": "Product details",
  // tools
  "tools.title": "Smart tools",
  "tools.budget": "Monthly budget",
  "tools.tracker": "Cost tracker",
  // market
  "market.subtitle": "Supply offers from producers, services from every provider — one marketplace next to the retail prices we track daily.",
  // footer
  "footer.dataPolicy": "Provider snapshots and community prices are stored separately — never mixed.",
  // generic
  "common.save": "Save",
  "common.cancel": "Cancel",
  "common.close": "Close",
  "common.viewAll": "View all",
  "common.new": "New",
  "common.sponsored": "Sponsored",
  "common.advertiseHere": "Advertise here",
};

const bn: Dict = {
  // header / nav
  "nav.products": "পণ্য",
  "nav.trends": "ট্রেন্ড",
  "nav.market": "মার্কেটপ্লেস",
  "nav.providers": "সরবরাহকারী",
  "nav.community": "কমিউনিটি",
  "nav.activity": "কার্যক্রম",
  "nav.cart": "কার্ট",
  "nav.signin": "সাইন ইন",
  "nav.signout": "সাইন আউট",
  "nav.myActivity": "আমার কার্যক্রম",
  "nav.smartTools": "স্মার্ট টুলস",
  "nav.support": "সহায়তা ও টিকিট",
  "nav.feedback": "মতামত ও পরামর্শ",
  "nav.shopDashboard": "দোকান ড্যাশবোর্ড",
  "nav.admin": "অ্যাডমিন কনসোল",
  "nav.searchPlaceholder": "পণ্য খুঁজুন…",
  "nav.trendingNow": "এখন জনপ্রিয়",
  "nav.fullDirectory": "সম্পূর্ণ পণ্য তালিকা",
  "nav.language": "ভাষা",
  "nav.country": "দেশ",
  "nav.notifications": "নোটিফিকেশন",
  "nav.markAllRead": "সব পড়া হয়েছে",
  "nav.noNotifications": "এখনও নোটিফিকেশন নেই। কোনো পণ্যে ♥ চাপ দিলে দাম বদলালে জানানো হবে।",
  // mega menus
  "mega.trendsTitle": "আজ কী বদলাচ্ছে",
  "mega.marketTitle": "বাজারে এখন",
  "mega.providersTitle": "সরবরাহকারী তালিকা",
  "mega.services": "সার্ভিস",
  "mega.offers": "সরবরাহ অফার",
  "mega.verified": "যাচাইকৃত",
  "mega.shopNow": "এখনই কিনুন",
  // home
  "home.heroTitle": "কেনার আগেই জেনে নিন সঠিক দাম",
  "home.heroSub": "আমরা যে সব দোকান ট্র্যাক করি তাদের প্রতিদিনের দাম, কমিউনিটি রিপোর্ট আর বাজারের প্রবণতা।",
  "home.bestPicks": "আজকের সেরা দাম",
  "home.movers": "আজকের পরিবর্তন",
  "home.categories": "ক্যাটাগরি অনুযায়ী দেখুন",
  "home.communityPulse": "কমিউনিটির গল্প",
  "home.marketIndex": "বাজার সূচক",
  "home.decoded": "বাজারদর, যাচাই করা",
  "home.heroBody": "প্রকাশিত দোকানের দাম আর কমিউনিটি রিপোর্ট আলাদাভাবে — কখনও মেশানো হয় না।",
  "home.submitShop": "ট্র্যাক করার জন্য দোকান জমা দিন",
  "home.searchPlaceholder": "{country} এর পণ্য খুঁজুন… (পেঁয়াজ, চাল, দুধ)",
  "home.searchBtn": "খুঁজুন",
  "home.statProducts": "পণ্য",
  "home.statShops": "সিঙ্ক করা দোকান",
  "home.statPrices": "আজকের দাম",
  "home.statReports": "কমিউনিটি রিপোর্ট",
  // products
  "products.title": "সব পণ্য",
  "products.filters": "ফিল্টার",
  "products.tracked": "ট্র্যাক করা হচ্ছে",
  "products.noMatch": "কোনো পণ্য মেলেনি",
  "products.sort": "সাজান",
  "products.inStockOnly": "শুধু স্টকে আছে",
  "products.hasCommunity": "কমিউনিটি দাম আছে",
  "products.priceRange": "দামের সীমা",
  "products.brand": "ব্র্যান্ড",
  "products.unit": "একক",
  "products.shop": "দোকান",
  "products.topShops": "সেরা ৫ দোকান",
  "products.moreShops": "আরও {n} টি দোকান ট্র্যাক করি",
  "products.allShops": "সব দোকান",
  "products.clearFilters": "সব মুছুন",
  "products.apply": "ফিল্টার প্রয়োগ",
  "products.results": "{n} টি ফলাফল",
  "products.category": "ক্যাটাগরি",
  "products.subcategory": "উপক্যাটাগরি",
  "products.from": "থেকে",
  "products.to": "পর্যন্ত",
  // cart
  "cart.title": "আপনার কার্ট",
  "cart.livesNote": "দেশ-ভিত্তিক, অ্যাকাউন্ট ছাড়াই — এই ব্রাউজারেই থাকে। খুললেই দাম আবার যাচাই হয়।",
  "cart.delivery": "ডেলিভারি",
  "cart.smartPlan": "স্মার্ট ডেলিভারি প্ল্যান",
  "cart.basketTotals": "দোকান অনুযায়ী মোট",
  "cart.smartList": "স্মার্ট শপিং তালিকা",
  "cart.free": "ফ্রি",
  "cart.deliveryCharge": "ডেলিভারি চার্জ",
  "cart.grandTotal": "ডেলিভারিসহ মোট",
  "cart.splitPlan": "কয়েকটি দোকানে ভাগ করে",
  "cart.singlePlan": "একটি দোকান থেকে সব",
  "cart.empty": "আপনার কার্ট খালি",
  "cart.browse": "পণ্য দেখুন",
  // product page
  "product.bestPrice": "এখনকার সেরা দাম",
  "product.otherShops": "অন্য দোকান",
  "product.about": "পণ্য পরিচিতি",
  "product.communityPrices": "কমিউনিটি দাম",
  "product.discussion": "আলোচনা",
  "product.priceTrail": "দামের পথচলা",
  "product.watch": "ওয়াচ",
  "product.share": "শেয়ার",
  "product.addToCart": "কার্টে যোগ",
  "product.meta": "পণ্যের বিবরণ",
  // tools
  "tools.title": "স্মার্ট টুলস",
  "tools.budget": "মাসিক বাজেট",
  "tools.tracker": "খরচ ট্র্যাকার",
  // market
  "market.subtitle": "উৎপাদকের সরবরাহ অফার, সব প্রোভাইডারের সার্ভিস — দৈনিক দামের পাশেই একটি মার্কেটপ্লেস।",
  // footer
  "footer.dataPolicy": "দোকানের অটো-দাম আর কমিউনিটি দাম আলাদাভাবে থাকে — কখনও মেশানো হয় না।",
  // generic
  "common.save": "সংরক্ষণ",
  "common.cancel": "বাতিল",
  "common.close": "বন্ধ",
  "common.viewAll": "সব দেখুন",
  "common.new": "নতুন",
  "common.sponsored": "স্পনসর্ড",
  "common.advertiseHere": "বিজ্ঞাপন দিন",
};

const DICTS: Record<Lang, Dict> = { en, bn };

export type T = (key: string, vars?: Record<string, string | number>) => string;

export function makeT(lang: Lang): T {
  return (key, vars) => {
    let out = DICTS[lang][key] ?? DICTS.en[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, String(v));
    }
    return out;
  };
}
