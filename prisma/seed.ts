/**
 * MyPriceLens — International seed
 * 3 countries (bd default, in, pk) · users · shops · canonical products ·
 * 30 days of provider price snapshots · community reports (with mode consensus) ·
 * public source submissions · 14 days of sync run history · site config.
 *
 * Run: npm run db:seed
 */
import { Prisma, PrismaClient } from "@prisma/client";
import { LOCAL_ACCOUNT_EMAIL } from "../src/lib/local-account";
import { hashPassword } from "../src/lib/password";
import { readFileSync } from "fs";

const rootDb = new PrismaClient();
let db = rootDb as unknown as Prisma.TransactionClient;

// validated remote image URLs — REAL images sourced from the shops themselves
// (Othoba & Daraz product pages, validated during data preparation). URL only,
// never mirrored;
// each URL passed a live load-check. Shape: { [productSlug]: { shop, url } }.
const SHOP_IMAGES: Record<string, { shop: string; url: string }> = (() => {
  try {
    return JSON.parse(readFileSync("prisma/shop-image-urls.json", "utf8"));
  } catch {
    return {};
  }
})();

// ---------------------------------------------------------------------------
// Deterministic RNG
// ---------------------------------------------------------------------------
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20260901);
const rand = (min: number, max: number) => min + rng() * (max - min);
const gauss = (mean = 0, std = 1) =>
  mean + std * ((rng() + rng() + rng() + rng() - 2) / 1.2);

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

// ---------------------------------------------------------------------------
// Countries
// ---------------------------------------------------------------------------
const COUNTRIES = [
  { slug: "bd", name: "Bangladesh", code: "BD", currency: "BDT", currencySymbol: "৳", flag: "🇧🇩", isDefault: true, sortOrder: 1 },
  { slug: "in", name: "India", code: "IN", currency: "INR", currencySymbol: "₹", flag: "🇮🇳", isDefault: false, sortOrder: 2 },
  { slug: "pk", name: "Pakistan", code: "PK", currency: "PKR", currencySymbol: "₨", flag: "🇵🇰", isDefault: false, sortOrder: 3 },
];

// ---------------------------------------------------------------------------
// Shops
// ---------------------------------------------------------------------------
type ShopSeed = {
  key: string; slug: string; name: string; tagline: string; website: string; color: string;
  adapterKey: string; adapterConfig: Record<string, number>;
  multiplier: number; volatility: number;
  missing: string[]; // product slugs this shop does not carry
  intervalHours: number;
  // delivery pricing (cart smart delivery plan)
  delivery: { mode: "FREE" | "FIXED" | "PER_KG" | "PERCENT"; amount: number; minOrder?: number; freeOver?: number; note?: string };
};

const BD_SHOPS: ShopSeed[] = [
  { key: "bd-daraz", slug: "daraz-mart", name: "Daraz Mart", tagline: "Daraz online grocery mart", website: "https://www.daraz.com.bd/dmart/", color: "#F57224", adapterKey: "daraz", adapterConfig: { priceLevel: 0.96, volatilityPct: 1.4, catalogSize: 44 }, multiplier: 0.96, volatility: 1.35, missing: ["pran-cheese-slices", "nescafe-classic", "pran-curd"], intervalHours: 12,
    delivery: { mode: "FIXED", amount: 49, minOrder: 200, freeOver: 1500, note: "Flat ৳49 · free over ৳1,500 · 2-day slots" } },
  { key: "bd-shwapno", slug: "shwapno", name: "Shwapno", tagline: "Daily bazar online", website: "https://www.shwapno.com/", color: "#E4322B", adapterKey: "shwapno", adapterConfig: { priceLevel: 1.02, volatilityPct: 0.9, catalogSize: 42 }, multiplier: 1.02, volatility: 0.9, missing: ["nescafe-classic", "semai-200g"], intervalHours: 24,
    delivery: { mode: "PER_KG", amount: 6, minOrder: 300, freeOver: 2500, note: "৳6 per kg of basket weight · free over ৳2,500" } },
  { key: "bd-chaldal", slug: "chaldal", name: "Chaldal", tagline: "Grocery delivered in an hour", website: "https://chaldal.com/", color: "#6BAF3F", adapterKey: "chaldal", adapterConfig: { priceLevel: 1.04, volatilityPct: 0.55, catalogSize: 47 }, multiplier: 1.04, volatility: 0.55, missing: [], intervalHours: 24,
    delivery: { mode: "FIXED", amount: 29, minOrder: 100, freeOver: 700, note: "Flat ৳29 · free over ৳700 · 30–60 min slots" } },
  { key: "bd-othoba", slug: "othoba", name: "Othoba", tagline: "Pran-RFL group online shop", website: "https://othoba.com/food-grocery", color: "#9B5DE5", adapterKey: "othoba", adapterConfig: { priceLevel: 0.99, volatilityPct: 1.1, catalogSize: 40 }, multiplier: 0.99, volatility: 1.1, missing: ["chinigura-rice", "radhuni-ghee", "hilsa-fish", "imported-orange", "imported-apple", "pran-cheese-slices", "nescafe-classic"], intervalHours: 24,
    delivery: { mode: "PERCENT", amount: 2, minOrder: 250, freeOver: 3000, note: "2% of subtotal (min ৳250) · free over ৳3,000" } },
];

const BD_MEENA: ShopSeed = {
  key: "bd-meena", slug: "meena-bazar", name: "Meena Bazar", tagline: "Neighborhood supermarket online", website: "https://meenabazaronline.com/", color: "#14B8A6",
  adapterKey: "meena", adapterConfig: { priceLevel: 1.0, volatilityPct: 1.0, catalogSize: 10 },
  multiplier: 1.0, volatility: 1.0, missing: [], intervalHours: 24,
  delivery: { mode: "FIXED", amount: 60, minOrder: 500, note: "Flat ৳60 inside Dhaka · min ৳500" },
};

const IN_SHOPS: ShopSeed[] = [
  { key: "in-jiomart", slug: "jiomart", name: "JioMart", tagline: "India's online grocery", website: "https://www.jiomart.com/", color: "#E11D48", adapterKey: "jiomart", adapterConfig: { priceLevel: 0.97, volatilityPct: 1.2, catalogSize: 14 }, multiplier: 0.97, volatility: 1.2, missing: ["amul-butter"], intervalHours: 24,
    delivery: { mode: "FREE", amount: 0, note: "Free delivery on groceries — express slots cost extra" } },
  { key: "in-bigbasket", slug: "bigbasket", name: "BigBasket", tagline: "Groceries & household", website: "https://www.bigbasket.com/", color: "#16A34A", adapterKey: "bigbasket", adapterConfig: { priceLevel: 1.03, volatilityPct: 0.8, catalogSize: 14 }, multiplier: 1.03, volatility: 0.8, missing: [], intervalHours: 24,
    delivery: { mode: "FIXED", amount: 30, freeOver: 800, note: "₹30 flat · free over ₹800" } },
  { key: "in-blinkit", slug: "blinkit", name: "Blinkit", tagline: "Groceries in minutes", website: "https://blinkit.com/", color: "#EAB308", adapterKey: "blinkit", adapterConfig: { priceLevel: 1.01, volatilityPct: 1.5, catalogSize: 12 }, multiplier: 1.01, volatility: 1.5, missing: ["basmati-rice", "tata-salt"], intervalHours: 12,
    delivery: { mode: "FIXED", amount: 25, freeOver: 599, note: "₹25 · free over ₹599 · 10-minute slots" } },
];

const PK_SHOPS: ShopSeed[] = [
  { key: "pk-daraz", slug: "daraz-pk", name: "Daraz PK", tagline: "Pakistan's online marketplace", website: "https://www.daraz.pk/", color: "#F57224", adapterKey: "daraz-pk", adapterConfig: { priceLevel: 0.98, volatilityPct: 1.2, catalogSize: 10 }, multiplier: 0.98, volatility: 1.2, missing: ["eggs-pk"], intervalHours: 24,
    delivery: { mode: "FIXED", amount: 99, freeOver: 2000, note: "₨99 flat · free over ₨2,000" } },
  { key: "pk-metro", slug: "metro", name: "Metro Habib", tagline: "Cash & carry online", website: "https://www.metro.com.pk/", color: "#B45309", adapterKey: "metro-pk", adapterConfig: { priceLevel: 1.02, volatilityPct: 0.9, catalogSize: 10 }, multiplier: 1.02, volatility: 0.9, missing: [], intervalHours: 24,
    delivery: { mode: "PERCENT", amount: 3, minOrder: 5000, note: "3% of subtotal (min ₨5,000) — business orders" } },
];

// ---------------------------------------------------------------------------
// Categories & products
// ---------------------------------------------------------------------------
// Category seed — optional one level of subcategories (parentSlug) plus the
// subcategory-level product META MAP (units / brands / keywords / aliases)
// used by the sync engine to classify fetched products and by the directory
// to render informative chips.
type CategorySeed = {
  slug: string;
  name: string;
  emoji: string;
  sortOrder: number;
  parentSlug?: string;
  meta?: { units?: string[]; brands?: string[]; keywords?: string[]; aliases?: string[]; priceMin?: number; priceMax?: number };
};

const BD_CATEGORIES: CategorySeed[] = [
  // -- Rice & Grains
  { slug: "rice-grains", name: "Rice & Grains", emoji: "🍚", sortOrder: 1, meta: { keywords: ["rice", "grain", "chawal"] } },
  { slug: "rice", name: "Rice", emoji: "🍚", sortOrder: 1, parentSlug: "rice-grains", meta: { units: ["1 kg", "5 kg", "25 kg", "50 kg"], brands: [], keywords: ["rice", "miniket", "nazirshail", "chinigura", "kataribhog", "parboiled"], aliases: ["chawal", "miniket rice", "nazirshail rice"], priceMin: 30, priceMax: 120 } },
  { slug: "flour-atta", name: "Flour & Atta", emoji: "🌾", sortOrder: 2, parentSlug: "rice-grains", meta: { units: ["500 g", "1 kg", "2 kg"], brands: ["Teer", "Fresh", "CITY"], keywords: ["atta", "flour", "maida", "flour"], aliases: ["atta", "wheat flour"], priceMin: 40, priceMax: 250 } },
  { slug: "suji-semolina", name: "Suji & Semolina", emoji: "🥣", sortOrder: 3, parentSlug: "rice-grains", meta: { units: ["500 g", "1 kg"], brands: ["Teer", "Fresh"], keywords: ["suji", "semolina", "rava"], aliases: ["suji"], priceMin: 50, priceMax: 130 } },
  // -- Oil & Ghee
  { slug: "oil-ghee", name: "Oil & Ghee", emoji: "🫗", sortOrder: 2, meta: { keywords: ["oil", "ghee"] } },
  { slug: "cooking-oil", name: "Cooking Oil", emoji: "🫗", sortOrder: 1, parentSlug: "oil-ghee", meta: { units: ["1 L", "2 L", "5 L"], brands: ["Rupchanda", "Teer", "Fresh", "Fortune"], keywords: ["oil", "soybean", "sunflower", "mustard", "palm", "canola"], aliases: ["soybean oil", "sunflower oil", "mustard oil"], priceMin: 100, priceMax: 1400 } },
  { slug: "ghee-butter", name: "Ghee & Butter", emoji: "🍯", sortOrder: 2, parentSlug: "oil-ghee", meta: { units: ["100 g", "250 g", "500 g", "1 kg"], brands: ["Radhuni", "Pran", "Amul"], keywords: ["ghee", "butter", "margarine", "butter oil"], aliases: ["ghee", "vatir ghee"], priceMin: 80, priceMax: 1000 } },
  // -- Dal & Pulses (flat — leaf categories can carry meta without subcats)
  { slug: "dal-pulses", name: "Dal & Pulses", emoji: "🫘", sortOrder: 3, meta: { units: ["500 g", "1 kg"], brands: ["Pran", "Fresh"], keywords: ["dal", "pulses", "masoor", "mung", "moog", "chickpeas", "chola", "toor", "kalojira"], aliases: ["dal", "dal", "lentil"], priceMin: 60, priceMax: 220 } },
  // -- Bakery & Pantry
  { slug: "bakery-pantry", name: "Bakery & Pantry", emoji: "🍞", sortOrder: 4, meta: { keywords: ["bakery", "pantry", "staple"] } },
  { slug: "bread-bakery", name: "Bread & Bakery", emoji: "🍞", sortOrder: 1, parentSlug: "bakery-pantry", meta: { units: ["300 g", "400 g", "600 g"], brands: ["Pran", "Sarad", "Bakers"], keywords: ["bread", "bun", "toast", "cake", "rusk", "pasta"], aliases: ["bread", "sliced bread"], priceMin: 30, priceMax: 120 } },
  { slug: "pantry-staples", name: "Pantry Staples", emoji: "🍬", sortOrder: 2, parentSlug: "bakery-pantry", meta: { units: ["200 g", "500 g", "1 kg"], brands: ["Pran", "Fresh", "Teer"], keywords: ["sugar", "salt", "semai", "vermicelli", "noodles", "spice", "turmeric", "chilli powder"], aliases: ["sugar", "salt", "semai"], priceMin: 20, priceMax: 180 } },
  // -- Vegetables
  { slug: "vegetables", name: "Vegetables", emoji: "🥕", sortOrder: 5, meta: { keywords: ["vegetable", "shak", "sobji"] } },
  { slug: "root-vegetables", name: "Root Vegetables", emoji: "🥔", sortOrder: 1, parentSlug: "vegetables", meta: { units: ["1 kg", "2 kg"], brands: [], keywords: ["onion", "potato", "garlic", "ginger", "radish", "carrot", "beet"], aliases: ["peyaj", "aloo", "onion", "potato"], priceMin: 25, priceMax: 300 } },
  { slug: "cooking-vegetables", name: "Cooking Vegetables", emoji: "🍆", sortOrder: 2, parentSlug: "vegetables", meta: { units: ["1 kg", "500 g"], brands: [], keywords: ["tomato", "brinjal", "eggplant", "bitter gourd", "okra", "pumpkin", "ridge gourd", "snake gourd", "cauliflower", "cabbage"], aliases: ["begun", "korola", "tomato", "brinjal"], priceMin: 25, priceMax: 120 } },
  { slug: "chillies-herbs", name: "Chillies & Herbs", emoji: "🌶️", sortOrder: 3, parentSlug: "vegetables", meta: { units: ["250 g", "100 g", "1 kg"], brands: [], keywords: ["chilli", "chili", "coriander", "mint", "spinach", "leaf", "leek"], aliases: ["morich", "green chilli", "dhonepata"], priceMin: 15, priceMax: 90 } },
  // -- Fruits
  { slug: "fruits", name: "Fruits", emoji: "🍎", sortOrder: 6, meta: { keywords: ["fruit"] } },
  { slug: "local-fruits", name: "Local Fruits", emoji: "🍌", sortOrder: 1, parentSlug: "fruits", meta: { units: ["1 kg", "12 pcs", "each"], brands: [], keywords: ["banana", "papaya", "guava", "jackfruit", "melon", "lichi", "mango"], aliases: ["kola", "pepe", "peyara"], priceMin: 30, priceMax: 160 } },
  { slug: "imported-fruits", name: "Imported Fruits", emoji: "🍎", sortOrder: 2, parentSlug: "fruits", meta: { units: ["1 kg"], brands: [], keywords: ["apple", "orange", "grape", "pear", "mandarin", "pomegranate"], aliases: ["apfel"], priceMin: 180, priceMax: 400 } },
  // -- Dairy & Eggs
  { slug: "dairy-eggs", name: "Dairy & Eggs", emoji: "🥛", sortOrder: 7, meta: { keywords: ["dairy", "milk", "egg"] } },
  { slug: "eggs", name: "Eggs", emoji: "🥚", sortOrder: 1, parentSlug: "dairy-eggs", meta: { units: ["12 pcs", "30 pcs", "each"], brands: [], keywords: ["egg", "eggs"], aliases: ["dim", "farm eggs"], priceMin: 10, priceMax: 180 } },
  { slug: "milk", name: "Milk", emoji: "🥛", sortOrder: 2, parentSlug: "dairy-eggs", meta: { units: ["500 ml", "1 L", "400 g", "1 kg"], brands: ["Milk Vita", "Dano", "Fresh", "Aarong", "Pran"], keywords: ["milk", "milk powder", "powder", "full cream", "liquid milk"], aliases: ["dudh", "milk"], priceMin: 25, priceMax: 450 } },
  { slug: "dairy-other", name: "Yogurt & Cheese", emoji: "🍶", sortOrder: 3, parentSlug: "dairy-eggs", meta: { units: ["200 g", "500 g", "1 kg"], brands: ["Pran", "Aarong", "Anchor"], keywords: ["curd", "yogurt", "doi", "cheese", "butter", "cream", "paneer"], aliases: ["doi", "sweet curd", "yogurt"], priceMin: 60, priceMax: 320 } },
  // -- Meat & Fish
  { slug: "meat-fish", name: "Meat & Fish", emoji: "🍗", sortOrder: 8, meta: { keywords: ["meat", "fish", "murgi"] } },
  { slug: "chicken", name: "Chicken", emoji: "🍗", sortOrder: 1, parentSlug: "meat-fish", meta: { units: ["1 kg", "each"], brands: [], keywords: ["chicken", "broiler", "cock", "layer", "murgi"], aliases: ["murgi", "broiler chicken"], priceMin: 130, priceMax: 260 } },
  { slug: "red-meat", name: "Red Meat", emoji: "🥩", sortOrder: 2, parentSlug: "meat-fish", meta: { units: ["1 kg"], brands: [], keywords: ["beef", "mutton", "lamb", "goat"], aliases: ["beef", "mangsho"], priceMin: 300, priceMax: 900 } },
  { slug: "fish", name: "Fish", emoji: "🐟", sortOrder: 3, parentSlug: "meat-fish", meta: { units: ["1 kg", "each"], brands: [], keywords: ["fish", "rui", "hilsa", "ilish", "katla", "tilapia", "shrimp"], aliases: ["machh", "rui fish", "ilish"], priceMin: 120, priceMax: 2200 } },
  // -- Beverages
  { slug: "beverages", name: "Beverages", emoji: "🥤", sortOrder: 9, meta: { keywords: ["beverage", "drink"] } },
  { slug: "tea-coffee", name: "Tea & Coffee", emoji: "☕", sortOrder: 1, parentSlug: "beverages", meta: { units: ["50 g", "100 g", "250 g", "400 g"], brands: ["Ispahani", "Nescafé", "Tetley", "Fresher"], keywords: ["tea", "coffee", "nescafe", "latte", "green tea"], aliases: ["cha", "coffee"], priceMin: 40, priceMax: 320 } },
  { slug: "soft-drinks-juice", name: "Soft Drinks & Juice", emoji: "🥤", sortOrder: 2, parentSlug: "beverages", meta: { units: ["250 ml", "1 L", "1.25 L"], brands: ["Coca-Cola", "Pran", "Mojo", "Clemon"], keywords: ["coke", "cola", "juice", "drink", "drinks", "mojo", "clemon", "frooti", "sprite", "fanta", "soda"], aliases: ["coke", "juice"], priceMin: 15, priceMax: 140 } },
  // -- Household & Care
  { slug: "household", name: "Household & Care", emoji: "🧼", sortOrder: 10, meta: { keywords: ["household", "care", "clean"] } },
  { slug: "laundry-cleaning", name: "Laundry & Cleaning", emoji: "🧺", sortOrder: 1, parentSlug: "household", meta: { units: ["500 g", "1 kg", "1 L"], brands: ["Surf Excel", "Wheel", "Vim"], keywords: ["detergent", "washing", "powder", "surf", "cleaner", "harpic"], aliases: ["detergent", "surf"], priceMin: 60, priceMax: 320 } },
  { slug: "personal-care", name: "Personal Care", emoji: "🧴", sortOrder: 2, parentSlug: "household", meta: { units: ["100 ml", "125 g", "500 ml"], brands: ["Dettol", "Savlon", "Parachute", "Johnson"], keywords: ["soap", "shampoo", "antiseptic", "coconut oil", "lotion", "toothpaste"], aliases: ["soap", "savlon"], priceMin: 50, priceMax: 350 } },
];

type P = {
  slug: string; name: string; brand?: string; unit: string; emoji: string;
  base: number; drift: number; vol: number; note?: string;
};

const BD_PRODUCTS: Record<string, P[]> = {
  "rice": [
    { slug: "miniket-rice", name: "Miniket Rice", unit: "5 kg", emoji: "🍚", base: 450, drift: 0.0012, vol: 0.004 },
    { slug: "nazirshail-rice", name: "Nazirshail Rice", unit: "5 kg", emoji: "🌾", base: 520, drift: 0.001, vol: 0.004 },
    { slug: "chinigura-rice", name: "Chinigura Rice (Premium)", unit: "5 kg", emoji: "🌾", base: 750, drift: 0.0008, vol: 0.005 },
  ],
  "flour-atta": [
    { slug: "teer-atta", name: "Teer Atta (Flour)", brand: "Teer", unit: "2 kg", emoji: "🌾", base: 180, drift: 0.0006, vol: 0.004 },
  ],
  "suji-semolina": [
    { slug: "suji", name: "Suji (Semolina)", unit: "1 kg", emoji: "🥣", base: 85, drift: 0.0005, vol: 0.005 },
  ],
  "cooking-oil": [
    { slug: "rupchanda-soybean", name: "Rupchanda Soybean Oil", brand: "Rupchanda", unit: "5 L", emoji: "🫗", base: 860, drift: -0.001, vol: 0.003, note: "Downward trend after price cut" },
    { slug: "teer-soybean", name: "Teer Soybean Oil", brand: "Teer", unit: "5 L", emoji: "🫗", base: 855, drift: -0.0009, vol: 0.003 },
    { slug: "teer-sunflower", name: "Teer Sunflower Oil", brand: "Teer", unit: "5 L", emoji: "🌻", base: 1290, drift: -0.0007, vol: 0.0035 },
    { slug: "fresh-mustard-oil", name: "Fresh Mustard Oil", brand: "Fresh", unit: "1 L", emoji: "🫗", base: 390, drift: 0.0004, vol: 0.006 },
  ],
  "ghee-butter": [
    { slug: "radhuni-ghee", name: "Radhuni Pure Ghee", brand: "Radhuni", unit: "500 g", emoji: "🍯", base: 950, drift: 0.0005, vol: 0.005 },
  ],
  "dal-pulses": [
    { slug: "masoor-dal", name: "Masoor Dal (Local)", unit: "1 kg", emoji: "🫘", base: 145, drift: 0.0008, vol: 0.006 },
    { slug: "mung-dal", name: "Mung Dal", unit: "1 kg", emoji: "🫘", base: 175, drift: 0.001, vol: 0.007 },
    { slug: "chickpeas", name: "Chickpeas (Chola)", unit: "1 kg", emoji: "🫘", base: 135, drift: 0.0006, vol: 0.006 },
  ],
  "bread-bakery": [
    { slug: "sliced-bread", name: "Fresh Sliced Bread", unit: "400 g", emoji: "🍞", base: 55, drift: 0.0005, vol: 0.004 },
  ],
  "pantry-staples": [
    { slug: "sugar", name: "Refined Sugar", unit: "1 kg", emoji: "🍬", base: 140, drift: 0.0007, vol: 0.004 },
    { slug: "salt", name: "Refined Salt", unit: "1 kg", emoji: "🧂", base: 40, drift: 0.0002, vol: 0.003 },
    { slug: "semai-200g", name: "Semai (Vermicelli)", unit: "200 g", emoji: "🍜", base: 55, drift: 0.0004, vol: 0.005 },
  ],
  "root-vegetables": [
    { slug: "onion", name: "Onion (Local)", unit: "1 kg", emoji: "🧅", base: 105, drift: 0.004, vol: 0.035, note: "Supply shock mid-month" },
    { slug: "potato", name: "Potato (Local)", unit: "1 kg", emoji: "🥔", base: 42, drift: 0.0015, vol: 0.02 },
    { slug: "garlic", name: "Garlic (Local)", unit: "1 kg", emoji: "🧄", base: 220, drift: 0.001, vol: 0.02 },
    { slug: "ginger", name: "Ginger (Local)", unit: "1 kg", emoji: "🫚", base: 260, drift: 0.0008, vol: 0.025 },
  ],
  "cooking-vegetables": [
    { slug: "tomato", name: "Tomato", unit: "1 kg", emoji: "🍅", base: 80, drift: -0.0005, vol: 0.03 },
    { slug: "brinjal", name: "Brinjal (Begun)", unit: "1 kg", emoji: "🍆", base: 65, drift: 0.0008, vol: 0.025 },
    { slug: "bitter-gourd", name: "Bitter Gourd (Korola)", unit: "1 kg", emoji: "🥒", base: 90, drift: 0.0006, vol: 0.025 },
  ],
  "chillies-herbs": [
    { slug: "green-chilli", name: "Green Chilli", unit: "250 g", emoji: "🌶️", base: 60, drift: 0.002, vol: 0.04 },
  ],
  "local-fruits": [
    { slug: "banana", name: "Banana (Sagar)", unit: "12 pcs", emoji: "🍌", base: 105, drift: 0.001, vol: 0.015 },
    { slug: "papaya", name: "Papaya (Local)", unit: "1 kg", emoji: "🍈", base: 40, drift: 0.0006, vol: 0.02 },
    { slug: "guava", name: "Guava (Kazi)", unit: "1 kg", emoji: "🍐", base: 120, drift: 0.0007, vol: 0.02 },
  ],
  "imported-fruits": [
    { slug: "imported-apple", name: "Apple (Imported)", unit: "1 kg", emoji: "🍎", base: 260, drift: -0.0005, vol: 0.018 },
    { slug: "imported-orange", name: "Orange (Imported)", unit: "1 kg", emoji: "🍊", base: 320, drift: -0.0004, vol: 0.02 },
  ],
  "eggs": [
    { slug: "farm-eggs", name: "Farm Eggs", unit: "12 pcs", emoji: "🥚", base: 143, drift: 0.0015, vol: 0.012 },
  ],
  "milk": [
    { slug: "milk-vita", name: "Milk Vita Fresh Milk", brand: "Milk Vita", unit: "1 L", emoji: "🥛", base: 100, drift: 0.0006, vol: 0.006 },
    { slug: "dano-powder", name: "Dano Full Cream Powder", brand: "Dano", unit: "400 g", emoji: "🧴", base: 340, drift: 0.0005, vol: 0.008 },
  ],
  "dairy-other": [
    { slug: "pran-curd", name: "Pran Sour Curd (Doi)", brand: "Pran", unit: "1 kg", emoji: "🍶", base: 165, drift: 0.0006, vol: 0.007 },
    { slug: "pran-cheese-slices", name: "Pran Cheese Slices", brand: "Pran", unit: "200 g", emoji: "🧈", base: 250, drift: 0.0005, vol: 0.006 },
  ],
  "chicken": [
    { slug: "broiler-chicken", name: "Broiler Chicken", unit: "1 kg", emoji: "🍗", base: 195, drift: 0.002, vol: 0.022 },
  ],
  "red-meat": [
    { slug: "beef", name: "Beef (Local)", unit: "1 kg", emoji: "🥩", base: 810, drift: 0.0012, vol: 0.015 },
  ],
  "fish": [
    { slug: "rui-fish", name: "Rui Fish (Medium)", unit: "1 kg", emoji: "🐟", base: 420, drift: 0.001, vol: 0.02 },
    { slug: "hilsa-fish", name: "Hilsa (Ilish) Medium", unit: "1 kg", emoji: "🐠", base: 1600, drift: 0.0025, vol: 0.03, note: "Seasonal & volatile" },
  ],
  "tea-coffee": [
    { slug: "ispahani-tea", name: "Ispahani Mirzapur Tea", brand: "Ispahani", unit: "400 g", emoji: "🍵", base: 200, drift: 0.0004, vol: 0.006 },
    { slug: "nescafe-classic", name: "Nescafé Classic", brand: "Nescafé", unit: "50 g", emoji: "☕", base: 260, drift: 0.0004, vol: 0.007 },
  ],
  "soft-drinks-juice": [
    { slug: "coca-cola", name: "Coca-Cola", brand: "Coca-Cola", unit: "1.25 L", emoji: "🥤", base: 95, drift: 0.0003, vol: 0.008 },
    { slug: "pran-mango-juice", name: "Pran Mango Juice", brand: "Pran", unit: "1 L", emoji: "🧃", base: 110, drift: 0.0003, vol: 0.008 },
  ],
  "laundry-cleaning": [
    { slug: "surf-excel", name: "Surf Excel Powder", brand: "Surf Excel", unit: "1 kg", emoji: "🧺", base: 230, drift: 0.0003, vol: 0.008 },
  ],
  "personal-care": [
    { slug: "parachute-coconut-oil", name: "Parachute Coconut Oil", brand: "Parachute", unit: "500 ml", emoji: "🥥", base: 270, drift: 0.0004, vol: 0.006 },
    { slug: "savlon-liquid", name: "Savlon Antiseptic Liquid", brand: "Savlon", unit: "1 L", emoji: "🧴", base: 290, drift: 0.0003, vol: 0.006 },
    { slug: "dettol-soap", name: "Dettol Soap", brand: "Dettol", unit: "125 g", emoji: "🧼", base: 70, drift: 0.0003, vol: 0.006 },
  ],
};

const IN_CATEGORIES: CategorySeed[] = [
  { slug: "rice-grains", name: "Rice, Atta & Grains", emoji: "🍚", sortOrder: 1, meta: { units: ["1 kg", "5 kg", "10 kg"], brands: ["India Gate", "Aashirvaad", "Tata"], keywords: ["rice", "atta", "basmati", "flour", "salt", "sugar"], aliases: ["chawal", "gehu"] } },
  { slug: "oil-ghee", name: "Oil & Ghee", emoji: "🫗", sortOrder: 2, meta: { units: ["1 L", "5 L"], brands: ["Fortune", "Amul", "Dalda"], keywords: ["oil", "ghee", "sunflower", "mustard", "soybean"], aliases: ["tel"] } },
  { slug: "dal-pulses", name: "Dal & Pulses", emoji: "🫘", sortOrder: 3, meta: { units: ["500 g", "1 kg"], brands: ["Tata", "Toor"], keywords: ["dal", "toor", "moong", "masoor", "chana", "pulses"], aliases: ["tur", "arhar"] } },
  { slug: "vegetables", name: "Vegetables & Fruits", emoji: "🥕", sortOrder: 4, meta: { units: ["1 kg", "500 g"], brands: [], keywords: ["onion", "potato", "tomato", "vegetable", "fruit"], aliases: ["pyaz", "aloo", "tamatar"] } },
  { slug: "dairy-eggs", name: "Dairy & Eggs", emoji: "🥛", sortOrder: 5, meta: { units: ["1 L", "100 g", "12 pcs", "250 g"], brands: ["Amul", "Tata"], keywords: ["milk", "butter", "eggs", "curd", "tea"], aliases: ["doodh", "anda"] } },
];

const IN_PRODUCTS: Record<string, P[]> = {
  "rice-grains": [
    { slug: "aashirvaad-atta", name: "Aashirvaad Atta", brand: "Aashirvaad", unit: "5 kg", emoji: "🌾", base: 260, drift: 0.0008, vol: 0.005 },
    { slug: "basmati-rice", name: "India Gate Basmati", brand: "India Gate", unit: "5 kg", emoji: "🍚", base: 480, drift: 0.0006, vol: 0.004 },
    { slug: "tata-salt", name: "Tata Salt", brand: "Tata", unit: "1 kg", emoji: "🧂", base: 28, drift: 0.0003, vol: 0.004 },
    { slug: "sugar-in", name: "Refined Sugar", unit: "1 kg", emoji: "🍬", base: 45, drift: 0.0005, vol: 0.005 },
  ],
  "oil-ghee": [
    { slug: "fortune-sunflower", name: "Fortune Sunflower Oil", brand: "Fortune", unit: "1 L", emoji: "🫗", base: 150, drift: -0.0008, vol: 0.005 },
    { slug: "amul-ghee", name: "Amul Ghee", brand: "Amul", unit: "1 L", emoji: "🍯", base: 650, drift: 0.0005, vol: 0.004 },
  ],
  "dal-pulses": [
    { slug: "toor-dal", name: "Toor Dal", unit: "1 kg", emoji: "🫘", base: 160, drift: 0.0009, vol: 0.007 },
    { slug: "moong-dal-in", name: "Moong Dal", unit: "1 kg", emoji: "🫘", base: 140, drift: 0.0008, vol: 0.007 },
  ],
  vegetables: [
    { slug: "onion-in", name: "Onion", unit: "1 kg", emoji: "🧅", base: 35, drift: 0.002, vol: 0.03 },
    { slug: "potato-in", name: "Potato", unit: "1 kg", emoji: "🥔", base: 30, drift: 0.0012, vol: 0.02 },
    { slug: "tomato-in", name: "Tomato", unit: "1 kg", emoji: "🍅", base: 40, drift: 0.0005, vol: 0.028 },
  ],
  "dairy-eggs": [
    { slug: "amul-milk", name: "Amul Taaza Milk", brand: "Amul", unit: "1 L", emoji: "🥛", base: 66, drift: 0.0004, vol: 0.005 },
    { slug: "amul-butter", name: "Amul Butter", brand: "Amul", unit: "100 g", emoji: "🧈", base: 62, drift: 0.0004, vol: 0.005 },
    { slug: "eggs-in", name: "Farm Eggs", unit: "12 pcs", emoji: "🥚", base: 90, drift: 0.001, vol: 0.012 },
    { slug: "tata-tea", name: "Tata Tea Gold", brand: "Tata", unit: "250 g", emoji: "🍵", base: 150, drift: 0.0004, vol: 0.006 },
  ],
};

const PK_CATEGORIES: CategorySeed[] = [
  { slug: "rice-grains", name: "Rice & Grains", emoji: "🍚", sortOrder: 1, meta: { units: ["1 kg", "5 kg"], brands: ["Sunridge", "Guard"], keywords: ["rice", "basmati", "atta", "flour", "sugar"], aliases: ["chawal", "cheeni"] } },
  { slug: "oil-ghee", name: "Oil & Ghee", emoji: "🫗", sortOrder: 2, meta: { units: ["1 kg", "5 L"], brands: ["Dalda", "Nurpur", "Sufi"], keywords: ["oil", "ghee", "cooking", "banaspati"], aliases: ["tel"] } },
  { slug: "dal-pulses", name: "Dal & Pulses", emoji: "🫘", sortOrder: 3, meta: { units: ["1 kg"], brands: [], keywords: ["dal", "masoor", "chana", "pulses"], aliases: ["daal"] } },
  { slug: "dairy-eggs", name: "Dairy & Eggs", emoji: "🥛", sortOrder: 4, meta: { units: ["1 L", "12 pcs"], brands: ["Olpers", "Nurpur", "Nestlé"], keywords: ["milk", "eggs", "onion", "potato", "yogurt"], aliases: ["doodh", "anda", "pyaaz"] } },
];

const PK_PRODUCTS: Record<string, P[]> = {
  "rice-grains": [
    { slug: "basmati-rice-pk", name: "Super Basmati Rice", unit: "5 kg", emoji: "🍚", base: 1250, drift: 0.0008, vol: 0.005 },
    { slug: "sunridge-atta", name: "Sunridge Chakki Atta", brand: "Sunridge", unit: "5 kg", emoji: "🌾", base: 420, drift: 0.0007, vol: 0.005 },
    { slug: "sugar-pk", name: "Refined Sugar (Cheeni)", unit: "1 kg", emoji: "🍬", base: 160, drift: 0.0006, vol: 0.005 },
  ],
  "oil-ghee": [
    { slug: "cooking-oil-pk", name: "Cooking Oil (Dalda)", brand: "Dalda", unit: "5 L", emoji: "🫗", base: 2600, drift: -0.0006, vol: 0.004 },
    { slug: "ghee-pk", name: "Nurpur Ghee", brand: "Nurpur", unit: "1 kg", emoji: "🍯", base: 2100, drift: 0.0005, vol: 0.004 },
  ],
  "dal-pulses": [
    { slug: "masoor-dal-pk", name: "Masoor Dal", unit: "1 kg", emoji: "🫘", base: 320, drift: 0.0009, vol: 0.007 },
    { slug: "chana-dal-pk", name: "Chana Dal", unit: "1 kg", emoji: "🫘", base: 280, drift: 0.0008, vol: 0.007 },
  ],
  "dairy-eggs": [
    { slug: "milk-pk", name: "Milk Pack (Olpers)", brand: "Olpers", unit: "1 L", emoji: "🥛", base: 250, drift: 0.0005, vol: 0.006 },
    { slug: "eggs-pk", name: "Farm Eggs", unit: "12 pcs", emoji: "🥚", base: 280, drift: 0.0012, vol: 0.012 },
    { slug: "onion-pk", name: "Onion (Pyaaz)", unit: "1 kg", emoji: "🧅", base: 90, drift: 0.002, vol: 0.03 },
    { slug: "potato-pk", name: "Potato (Aloo)", unit: "1 kg", emoji: "🥔", base: 60, drift: 0.0014, vol: 0.02 },
  ],
};

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
const USERS = [
  // Multi-role local account: the SAME user can be a customer, admin AND shop owner.
  // `role` = active role (switch in /me); `roles` = every granted role.
  { email: LOCAL_ACCOUNT_EMAIL, name: "Site Admin", phone: "+8801700000000", role: "ADMIN", roles: ["USER", "ADMIN", "SHOP_OWNER", "PRODUCER"], handle: "admin", avatarEmoji: "🛡️", bio: "Runs MyPriceLens — also shops for the family and tests every role tool." },
  { email: "rahim@example.com", name: "Rahim Ahmed", phone: "+8801712345678", role: "USER", roles: ["USER"], handle: "rahim", avatarEmoji: "🧺", bio: "Weekly Karwan Bazar shopper. I report prices I actually pay." },
  { email: "nusrat@example.com", name: "Nusrat Jahan", phone: "+8801812345678", role: "USER", roles: ["USER"], handle: "nusrat", avatarEmoji: "🥬", bio: "Comparing vegetable prices across Dhaka wet markets." },
  { email: "tanvir@example.com", name: "Tanvir Hasan", phone: "+8801912345678", role: "USER", roles: ["USER"], handle: "tanvir", avatarEmoji: "🛒" },
  { email: "farhana@example.com", name: "Farhana Akter", phone: "+8801612345678", role: "USER", roles: ["USER"], handle: "farhana", avatarEmoji: "🍳", bio: "Cooking for six — budget planner power user." },
  { email: "kamal@example.com", name: "Kamal Uddin", phone: "+8801512345678", role: "USER", roles: ["USER"], handle: "kamal", avatarEmoji: "🏪" },
  { email: "sabbir@example.com", name: "Sabbir Rahman", phone: "+8801312345678", role: "USER", roles: ["USER"], handle: "sabbir", avatarEmoji: "📦" },
  { email: "mim@example.com", name: "Mim Akter", phone: "+8801412345678", role: "USER", roles: ["USER"], handle: "mim", avatarEmoji: "💐" },
  { email: "arif@example.com", name: "Arif Chowdhury", phone: "+8801798765432", role: "USER", roles: ["USER"], handle: "arif", avatarEmoji: "🚲", bio: "Mess-manager for a 12-person hostel — bulk prices matter." },
  { email: "priya@example.com", name: "Priya Sharma", phone: "+919812345678", role: "USER", roles: ["USER"], handle: "priya", avatarEmoji: "🌿" },
  { email: "ali@example.com", name: "Ali Raza", phone: "+923001234567", role: "USER", roles: ["USER"], handle: "ali", avatarEmoji: "🌶️" },
  { email: "meena@example.com", name: "Meena Haque", phone: "+8801711223344", role: "SHOP_OWNER", roles: ["USER", "SHOP_OWNER"], handle: "meena", avatarEmoji: "🏪", bio: "Meena Bazar owner — keeps my shelf prices honest in the dashboard." },
  { email: "karim@example.com", name: "Karim Mia (farmer)", phone: "+8801715566778", role: "PRODUCER", roles: ["USER", "PRODUCER"], handle: "karim", avatarEmoji: "🌾", bio: "Pabna farmer. Onion & potato harvests, listed in the Market." },
  { email: "roshni@example.com", name: "Roshni Devi (grower)", phone: "+919855667788", role: "PRODUCER", roles: ["USER", "PRODUCER"], handle: "roshni", avatarEmoji: "🍅" },
];

// These stable fixture identities cover the main account roles. Their shared
// password is supplied only through the ignored .env.local file and is hashed
// before any user row is created.
const PASSWORD_USER_EMAILS = new Set([
  LOCAL_ACCOUNT_EMAIL,
  "rahim@example.com",
  "meena@example.com",
  "karim@example.com",
]);

// ---------------------------------------------------------------------------
// Price series generator
// ---------------------------------------------------------------------------
function roundPrice(p: number, base: number): number {
  const floor = base * 0.8;
  const ceil = base * 1.3;
  const clamped = Math.min(Math.max(p, floor), ceil);
  if (clamped >= 1000) return Math.round(clamped / 5) * 5;
  if (clamped >= 200) return Math.round(clamped / 2) * 2;
  return Math.round(clamped);
}

function makeSeries(seed: P, shop: ShopSeed, days: Date[], shockIdx: number) {
  const fair = seed.base * shop.multiplier * rand(0.985, 1.015);
  const prices: { price: number; recordedAt: Date; inStock: boolean }[] = [];
  let deviation = gauss(0, seed.vol * 0.5);
  let current = fair;
  const oos = rng() < 0.04;

  for (let i = 0; i < days.length; i++) {
    let driftToday = seed.drift * shop.multiplier;
    if (seed.slug === "onion" && i === shockIdx) driftToday += 0.16;
    if (seed.slug === "onion" && i > shockIdx && i < shockIdx + 6) driftToday -= 0.02;
    const promoWindow = i >= days.length - 8 && i < days.length - 4;
    const promoEligible = (shop.key === "bd-daraz" || shop.key === "bd-othoba") && rng() < 0.14;
    if (promoWindow && promoEligible) driftToday -= 0.02;

    current = current * (1 + driftToday + gauss(0, seed.vol * shop.volatility * 0.35));
    deviation = deviation * 0.72 + gauss(0, seed.vol * shop.volatility * 0.6);
    const shown = roundPrice(current * (1 + deviation), seed.base * shop.multiplier);

    if (oos && i >= days.length - Math.floor(rand(1, 3))) continue;
    prices.push({ price: shown, recordedAt: days[i], inStock: !oos });
  }
  return { prices, oos };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function seedAll(passwordHash: string) {
  console.log("🌱 Seeding MyPriceLens international ...");

  // wipe (FK order)
  await db.activityReaction.deleteMany();
  await db.activityComment.deleteMany();
  await db.communityPost.deleteMany();
  await db.syncLog.deleteMany();
  await db.syncRun.deleteMany();
  await db.priceRecord.deleteMany();
  await db.comment.deleteMany();
  await db.contentReport.deleteMany();
  await db.feedback.deleteMany();
  await db.userReport.deleteMany();
  await db.loginCode.deleteMany();
  await db.authAttempt.deleteMany();
  await db.notification.deleteMany();
  await db.favorite.deleteMany();
  await db.producerBid.deleteMany();
  await db.producerOffer.deleteMany();
  await db.productMetric.deleteMany();
  await db.listing.deleteMany();
  await db.product.deleteMany();
  await db.categoryMeta.deleteMany();
  await db.category.deleteMany();
  await db.sourceSubmission.deleteMany();
  await db.serviceRequest.deleteMany();
  await db.providerService.deleteMany();
  await db.shop.deleteMany();
  await db.session.deleteMany();
  await db.ticketMessage.deleteMany();
  await db.supportTicket.deleteMany();
  await db.provider.deleteMany();
  await db.emailLog.deleteMany();
  await db.ad.deleteMany();
  await db.costEntry.deleteMany();
  await db.apiKey.deleteMany();
  await db.follow.deleteMany();
  await db.user.deleteMany();
  await db.country.deleteMany();
  await db.siteConfig.deleteMany();

  // countries
  const countries: Record<string, { id: string; slug: string; symbol: string; name: string }> = {};
  for (const c of COUNTRIES) {
    const row = await db.country.create({ data: c });
    countries[c.slug] = { id: row.id, slug: row.slug, symbol: c.currencySymbol, name: c.name };
  }

  // users — multi-role capable (role = active, roles = every granted role)
  const users: Record<string, string> = {};
  for (const u of USERS) {
    const row = await db.user.create({
      data: {
        email: u.email, name: u.name, phone: u.phone,
        role: u.role,
        roles: JSON.stringify(u.roles ?? [u.role]),
        handle: u.handle ?? null,
        bio: u.bio ?? null,
        avatarEmoji: u.avatarEmoji ?? "🙂",
        profilePublic: true,
        passwordHash: PASSWORD_USER_EMAILS.has(u.email) ? passwordHash : "otp",
      },
    });
    users[u.email] = row.id;
  }

  // date axes
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const bdDays: Date[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    bdDays.push(d);
  }
  const otherDays: Date[] = [];
  for (let i = 20; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    otherDays.push(d);
  }
  const shockIdx = Math.floor(bdDays.length * 0.45);

  const descriptionFor = (p: P, countryName: string, n: number) =>
    `Track the price of ${p.name}${p.brand ? ` (${p.brand})` : ""} ${p.unit ? "— " + p.unit : ""} across ${n} shops in ${countryName}. ` +
    `MyPriceLens keeps reviewed provider snapshots and community-reported prices side by side (never mixed), ` +
    `plus 30-day price history, best-price highlights and market trend signals so you can decide fast.`;

  // ---------------------------------------------------------------------------
  // catalog builder for a country
  // ---------------------------------------------------------------------------
  async function seedCountryCatalog(
    countrySlug: string,
    categories: CategorySeed[],
    productsByCat: Record<string, P[]>,
    shops: ShopSeed[],
    days: Date[],
    extraProductCallback?: (productId: string, matchKey: string) => Promise<void>
  ) {
    const country = countries[countrySlug];
    // two passes: top-level categories first, then subcategories (parentSlug)
    const catRows: Record<string, string> = {};
    for (const c of categories.filter((x) => !x.parentSlug)) {
      const row = await db.category.create({ data: { slug: c.slug, name: c.name, emoji: c.emoji, sortOrder: c.sortOrder, countryId: country.id } });
      catRows[c.slug] = row.id;
    }
    for (const c of categories.filter((x) => x.parentSlug)) {
      const parentId = catRows[c.parentSlug!];
      if (!parentId) throw new Error(`seed: unknown parent category ${c.parentSlug}`);
      const row = await db.category.create({ data: { slug: c.slug, name: c.name, emoji: c.emoji, sortOrder: c.sortOrder, countryId: country.id, parentId } });
      catRows[c.slug] = row.id;
    }
    // subcategory-level product meta map (units / brands / keywords / aliases)
    for (const c of categories) {
      if (!c.meta) continue;
      await db.categoryMeta.create({
        data: {
          categoryId: catRows[c.slug],
          units: JSON.stringify(c.meta.units ?? []),
          brands: JSON.stringify(c.meta.brands ?? []),
          keywords: JSON.stringify(c.meta.keywords ?? []),
          aliases: JSON.stringify(c.meta.aliases ?? []),
          priceMin: c.meta.priceMin ?? null,
          priceMax: c.meta.priceMax ?? null,
        },
      });
    }
    const shopRows: Record<string, string> = {};
    for (const s of shops) {
      const row = await db.shop.create({
        data: {
          countryId: country.id,
          // The single all-role local account owns one stable Bangladesh shop so
          // every social actor-switch path can be exercised without changing
          // accounts. Other seeded owner stories (for example Meena Bazar)
          // remain intact.
          ownerId: countrySlug === "bd" && s.key === "bd-chaldal" ? users[LOCAL_ACCOUNT_EMAIL] : null,
          key: s.key,
          slug: s.slug,
          name: s.name,
          tagline: s.tagline,
          website: s.website,
          color: s.color,
          siteCategory: "grocery",
          status: "ACTIVE",
          adapterKey: s.adapterKey,
          adapterMode: "simulation",
          adapterConfig: JSON.stringify(s.adapterConfig),
          syncEnabled: false,
          syncIntervalHours: s.intervalHours,
          deliveryMode: s.delivery.mode,
          deliveryAmount: s.delivery.amount,
          deliveryMinOrder: s.delivery.minOrder ?? null,
          deliveryFreeOver: s.delivery.freeOver ?? null,
          deliveryNote: s.delivery.note ?? null,
        },
      });
      shopRows[s.key] = row.id;
    }

    let listingCount = 0;
    let recordCount = 0;
    const productIds: { id: string; slug: string; matchKey: string }[] = [];

    for (const [catSlug, items] of Object.entries(productsByCat)) {
      for (const seed of items) {
        // REAL shop-sourced image (URL only — bytes are never stored).
        // SHOP_IMAGES comes from the shops' own product pages (Othoba/Daraz)
        // — never stock/random online images.
        const shopImage = SHOP_IMAGES[seed.slug] ?? null;
        const imageUrl = shopImage?.url ?? null;
        const imageShopKey = shopImage?.shop ?? null;
        const product = await db.product.create({
          data: {
            countryId: country.id,
            categoryId: catRows[catSlug],
            slug: seed.slug,
            name: seed.name,
            brand: seed.brand ?? null,
            unit: seed.unit,
            description: descriptionFor(seed, country.name, shops.length),
            emoji: seed.emoji,
            note: seed.note ?? null,
            matchKey: seed.slug,
            origin: "PROVIDER",
            status: "ACTIVE",
            imageUrl,
            imageStatus: imageUrl ? "OK" : null,
            imageCheckedAt: imageUrl ? new Date() : null,
            imageSource: imageShopKey,
          },
        });
        productIds.push({ id: product.id, slug: seed.slug, matchKey: seed.slug });

        for (const shop of shops) {
          if (shop.missing.includes(seed.slug)) continue;
          const { prices, oos } = makeSeries(seed, shop, days, shockIdx);
          if (!prices.length) continue;
          // the listing whose shop supplied the image carries it (fetch-time
          // URL, validated; source URLs kept for future expansion)
          const isImageShop = imageShopKey === shop.key;
          const listing = await db.listing.create({
            data: {
              productId: product.id,
              shopId: shopRows[shop.key],
              matchKey: seed.slug,
              shopProductName: seed.name,
              url: shop.website,
              ...(isImageShop && imageUrl
                ? { imageUrl, imageUrls: JSON.stringify([imageUrl]) }
                : {}),
              inStock: !oos,
              status: "ACTIVE",
              firstSeenAt: days[0],
              lastSeenAt: days[days.length - 1],
            },
          });
          listingCount++;
          await db.priceRecord.createMany({
            data: prices.map((p) => ({
              listingId: listing.id,
              price: p.price,
              inStock: p.inStock,
              recordedAt: p.recordedAt,
              source: "SEED",
            })),
          });
          recordCount += prices.length;
        }
      }
    }
    return { catRows, shopRows, productIds, listingCount, recordCount };
  }

  // ---------------------------------------------------------------------------
  // Bangladesh
  // ---------------------------------------------------------------------------
  const bd = await seedCountryCatalog("bd", BD_CATEGORIES, BD_PRODUCTS, BD_SHOPS, bdDays);
  console.log(`🇧🇩 BD: ${bd.productIds.length} products, ${bd.listingCount} listings, ${bd.recordCount} records`);

  // ---------------------------------------------------------------------------
  // India & Pakistan
  // ---------------------------------------------------------------------------
  const india = await seedCountryCatalog("in", IN_CATEGORIES, IN_PRODUCTS, IN_SHOPS, otherDays);
  console.log(`🇮🇳 IN: ${india.productIds.length} products, ${india.listingCount} listings, ${india.recordCount} records`);
  const pak = await seedCountryCatalog("pk", PK_CATEGORIES, PK_PRODUCTS, PK_SHOPS, otherDays);
  console.log(`🇵🇰 PK: ${pak.productIds.length} products, ${pak.listingCount} listings, ${pak.recordCount} records`);

  // ---------------------------------------------------------------------------
  // Community-listed products (users adding their own products)
  // ---------------------------------------------------------------------------
  const bdCatIdUnused = bd.catRows;
  void bdCatIdUnused;
  const deshiGhee = await db.product.create({
    data: {
      countryId: countries.bd.id,
      categoryId: bd.catRows["ghee-butter"],
      slug: "deshi-ghee-250g",
      name: "Deshi Ghee (Vatir Ghee)",
      unit: "250 g",
      emoji: "🍯",
      description: "Home-made cow ghee listed by a community member. Provider shops don't carry this item yet — community-reported prices are the main signal until a shop picks it up.",
      matchKey: "deshi-ghee-250-g",
      origin: "COMMUNITY",
      status: "ACTIVE",
      submittedById: users["rahim@example.com"],
    },
  });
  const localHoney = await db.product.create({
    data: {
      countryId: countries.bd.id,
      categoryId: (await db.category.findFirst({ where: { countryId: countries.bd.id, slug: "pantry-staples" } }))!.id,
      slug: "sundarban-honey-500g",
      name: "Sundarban Honey",
      unit: "500 g",
      emoji: "🍯",
      description: "Wild Sundarban honey listed by a community member — pending review by an admin before it appears in the public catalog.",
      matchKey: "sundarban-honey-500-g",
      origin: "COMMUNITY",
      status: "PENDING",
      submittedById: users["nusrat@example.com"],
    },
  });
  void localHoney;
  console.log("🧑‍🤝‍🧑 Community products: deshi-ghee-250g (ACTIVE), sundarban-honey-500g (PENDING)");

  // ---------------------------------------------------------------------------
  // Community price reports (user-submitted — SEPARATE from provider data)
  // Strong mode concentration so consensus is clearly visible.
  // ---------------------------------------------------------------------------
  const bdProductBySlug = new Map(bd.productIds.map((p) => [p.slug, p.id]));
  const bdShopByKey: Record<string, string> = bd.shopRows;

  type ReportSeed = {
    product: string; user: string; prices: number[]; // repeated value = frequency
    shopKey?: string; notes?: (string | null)[];
    store?: string; location?: string; channel?: "store" | "online";
  };
  const REPORTS: ReportSeed[] = [
    { product: "farm-eggs", user: "rahim@example.com", prices: [145, 148, 145], notes: ["morning batch", null, "Savar branch"], store: "Karwan Bazar corner shop", location: "Karwan Bazar, Dhaka" },
    { product: "farm-eggs", user: "nusrat@example.com", prices: [145, 145, 150], store: "Gulshan Daily Needs", location: "Gulshan-2, Dhaka" },
    { product: "farm-eggs", user: "tanvir@example.com", prices: [145, 148], store: "Meat & Egg Point", location: "Mohakhali, Dhaka" },
    { product: "farm-eggs", user: "mim@example.com", prices: [148], shopKey: "bd-chaldal", channel: "online" },
    { product: "farm-eggs", user: "arif@example.com", prices: [150], store: "New Market kacha bazar", location: "New Market, Dhaka" },
    { product: "onion", user: "rahim@example.com", prices: [138, 140, 138], notes: ["Local variety", null, null], store: "Jashim Uddin bazar", location: "Mirpur-10, Dhaka" },
    { product: "onion", user: "farhana@example.com", prices: [138, 135], store: "Shimulia bazar", location: "Dhanmondi, Dhaka" },
    { product: "onion", user: "kamal@example.com", prices: [138, 138], store: "Karwan Bazar wholesale", location: "Karwan Bazar, Dhaka" },
    { product: "onion", user: "sabbir@example.com", prices: [140], store: "Local grocery", location: "Uttara sector-4" },
    { product: "broiler-chicken", user: "tanvir@example.com", prices: [200, 195, 200], store: "Mohakhali wet market", location: "Mohakhali, Dhaka" },
    { product: "broiler-chicken", user: "arif@example.com", prices: [195, 200], store: "Katra bazar chicken stall", location: "Old Dhaka" },
    { product: "broiler-chicken", user: "kamal@example.com", prices: [200, 205], store: "Mirpur-1 bazar", location: "Mirpur, Dhaka" },
    { product: "beef", user: "rahim@example.com", prices: [830, 820, 830], notes: ["bone-in", null, null], store: "Kawran Bazar beef ghor", location: "Karwan Bazar, Dhaka" },
    { product: "beef", user: "sabbir@example.com", prices: [830, 850], store: "Bashundhara meat shop", location: "Bashundhara R/A" },
    { product: "potato", user: "nusrat@example.com", prices: [45, 42, 45], store: "Shimulia bazar", location: "Dhanmondi, Dhaka" },
    { product: "potato", user: "farhana@example.com", prices: [45, 42], store: "Road-28 grocery", location: "Shyamoli, Dhaka" },
    { product: "potato", user: "mim@example.com", prices: [42, 45], store: "Kacha bazar", location: "Jigatola, Dhaka" },
    { product: "miniket-rice", user: "kamal@example.com", prices: [460, 455, 460], shopKey: "bd-daraz", channel: "online" },
    { product: "miniket-rice", user: "tanvir@example.com", prices: [460, 470], store: "Chalk bazar rice ara", location: "Chawkbazar, Dhaka" },
    { product: "milk-vita", user: "mim@example.com", prices: [100, 102, 100], shopKey: "bd-chaldal", channel: "online" },
    { product: "milk-vita", user: "farhana@example.com", prices: [100, 100], store: "Vita milk booth", location: "Farmgate, Dhaka" },
    { product: "masoor-dal", user: "sabbir@example.com", prices: [150, 145, 150], store: "Gausia dal shop", location: "Azimpur, Dhaka" },
    { product: "masoor-dal", user: "arif@example.com", prices: [150, 145], store: "Neighborhood grocer", location: "Banani, Dhaka" },
    { product: "tomato", user: "nusrat@example.com", prices: [75, 78, 75], store: "Shimulia bazar", location: "Dhanmondi, Dhaka" },
    { product: "tomato", user: "rahim@example.com", prices: [78, 75], store: "Karwan Bazar", location: "Karwan Bazar, Dhaka" },
    { product: "sugar", user: "mim@example.com", prices: [145, 142, 145], store: "Mouchak market", location: "Mouchak, Dhaka" },
    { product: "sugar", user: "tanvir@example.com", prices: [142], store: "Malibagh grocer", location: "Malibagh, Dhaka" },
    { product: "coca-cola", user: "arif@example.com", prices: [90, 95, 90], shopKey: "bd-chaldal", channel: "online" },
    { product: "banana", user: "farhana@example.com", prices: [100, 110, 100], store: "Weekly bazar", location: "Rampura, Dhaka" },
    { product: "deshi-ghee-250g", user: "rahim@example.com", prices: [650, 640, 650], store: "Aarong outlet", location: "Dhanmondi, Dhaka" },
    { product: "deshi-ghee-250g", user: "nusrat@example.com", prices: [650, 650], store: "Ghee bhandar", location: "Chawkbazar, Dhaka" },
    { product: "deshi-ghee-250g", user: "mim@example.com", prices: [640], shopKey: "bd-othoba", channel: "online" },
  ];

  let reportCount = 0;
  for (const r of REPORTS) {
    const productId = bdProductBySlug.get(r.product) ?? (r.product === "deshi-ghee-250g" ? deshiGhee.id : null);
    if (!productId) continue;
    for (let idx = 0; idx < r.prices.length; idx++) {
      const price = r.prices[idx];
      const daysAgo = Math.floor(rand(0, 20));
      const at = new Date(today);
      at.setUTCDate(at.getUTCDate() - daysAgo);
      at.setUTCHours(Math.floor(rand(8, 21)), Math.floor(rand(0, 59)), 0, 0);
      const note = r.notes && r.notes[idx % r.notes.length] ? r.notes[idx % r.notes.length] : null;
      await db.userReport.create({
        data: {
          productId,
          userId: users[r.user],
          shopId: r.shopKey ? bdShopByKey[r.shopKey] : null,
          channel: r.shopKey || r.channel === "online" ? "online" : "store",
          storeName: r.store ?? null,
          location: r.location ?? null,
          price,
          note,
          createdAt: at,
        },
      });
      reportCount++;
    }
  }
  console.log(`💬 Community reports created: ${reportCount}`);

  // India & Pakistan reports
  const inProductBySlug = new Map(india.productIds.map((p) => [p.slug, p.id]));
  const pkProductBySlug = new Map(pak.productIds.map((p) => [p.slug, p.id]));
  const inReports: [string, string, number, number][] = [
    ["onion-in", "priya@example.com", 38, 3],
    ["onion-in", "priya@example.com", 36, 8],
    ["onion-in", "priya@example.com", 38, 12],
    ["amul-milk", "priya@example.com", 66, 2],
    ["amul-milk", "priya@example.com", 65, 9],
    ["potato-in", "priya@example.com", 32, 5],
  ];
  for (const [slug, email, price, daysAgo] of inReports) {
    const at = new Date(today);
    at.setUTCDate(at.getUTCDate() - daysAgo);
    at.setUTCHours(Math.floor(rand(9, 20)), 15, 0, 0);
    await db.userReport.create({
      data: { productId: inProductBySlug.get(slug)!, userId: users[email], price, createdAt: at },
    });
    reportCount++;
  }
  const pkReports: [string, string, number, number][] = [
    ["onion-pk", "ali@example.com", 95, 2],
    ["onion-pk", "ali@example.com", 90, 7],
    ["eggs-pk", "ali@example.com", 285, 4],
  ];
  for (const [slug, email, price, daysAgo] of pkReports) {
    const at = new Date(today);
    at.setUTCDate(at.getUTCDate() - daysAgo);
    at.setUTCHours(Math.floor(rand(9, 20)), 30, 0, 0);
    await db.userReport.create({
      data: { productId: pkProductBySlug.get(slug)!, userId: users[email], price, createdAt: at },
    });
    reportCount++;
  }
  console.log(`💬 Total community reports: ~${reportCount}`);

  // ---------------------------------------------------------------------------
  // Public source submissions (intake pipeline)
  // ---------------------------------------------------------------------------
  const daysAgoDate = (n: number, hour = 14) => {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - n);
    d.setUTCHours(hour, 0, 0, 0);
    return d;
  };

  const approvedSub = await db.sourceSubmission.create({
    data: {
      submitterName: "Shahriar Kabir",
      submitterEmail: "shahriar@example.com",
      submitterPhone: "+8801755667788",
      siteName: "Meena Bazar",
      siteUrl: "https://www.meenabazar.com.bd/",
      countryId: countries.bd.id,
      siteCategory: "grocery",
      dataNotes: "Supermarket chain — daily grocery, vegetables, dairy. Prices shown on product pages.",
      categoriesCsv: "Rice & Grains,Vegetables,Dairy & Eggs,Bakery & Pantry",
      status: "APPROVED",
      reviewNote: "Approved — public price pages, good coverage of staples.",
      reviewedAt: daysAgoDate(9, 11),
      createdAt: daysAgoDate(11),
    },
  });

  await db.sourceSubmission.create({
    data: {
      submitterName: "Mahmud Hasan",
      submitterEmail: "mahmud@example.com",
      submitterPhone: "+8801733445566",
      siteName: "Kacha Bazar",
      siteUrl: "https://kachabazar.com.bd/",
      countryId: countries.bd.id,
      siteCategory: "grocery",
      dataNotes: "Vegetables & fruits focus, daily bazar rates on homepage.",
      categoriesCsv: "Vegetables,Fruits",
      status: "PENDING",
      createdAt: daysAgoDate(3),
    },
  });
  await db.sourceSubmission.create({
    data: {
      submitterName: "Rashed Khan",
      submitterEmail: "rashed@example.com",
      submitterPhone: "+8801888997766",
      siteName: "Priyo Shop",
      siteUrl: "https://priyoshop.com/",
      countryId: countries.bd.id,
      siteCategory: "grocery",
      dataNotes: "Full grocery catalog incl. packaged goods and household items.",
      categoriesCsv: "Bakery & Pantry,Household & Care,Beverages",
      status: "PENDING",
      createdAt: daysAgoDate(2),
    },
  });
  await db.sourceSubmission.create({
    data: {
      submitterName: "Nadia Islam",
      submitterEmail: "nadia@example.com",
      submitterPhone: "+8801944556677",
      siteName: "Unimart Online",
      siteUrl: "https://www.unimart.com.bd/",
      countryId: countries.bd.id,
      siteCategory: "grocery",
      dataNotes: "Superchain with weekly promo prices — good for discount tracking.",
      categoriesCsv: "Rice & Grains,Oil & Ghee,Dal & Pulses",
      status: "PENDING",
      createdAt: daysAgoDate(1, 16),
    },
  });
  await db.sourceSubmission.create({
    data: {
      submitterName: "Deepak Mehta",
      submitterEmail: "deepak@example.com",
      submitterPhone: "+919900112233",
      siteName: "DMart Ready",
      siteUrl: "https://www.dmart.in/",
      countryId: countries.in.id,
      siteCategory: "grocery",
      dataNotes: "Lowest-price chain — would be a strong 'best price' anchor for India.",
      categoriesCsv: "Rice, Atta & Grains,Oil & Ghee,Dal & Pulses",
      status: "PENDING",
      createdAt: daysAgoDate(4),
    },
  });
  await db.sourceSubmission.create({
    data: {
      submitterName: "Jahangir Alam",
      submitterEmail: "jahangir@example.com",
      submitterPhone: "+8801677889900",
      siteName: "Flash Deals BD",
      siteUrl: "https://example-flash-deals.xyz/",
      countryId: countries.bd.id,
      siteCategory: "general",
      dataNotes: "Claims lowest prices.",
      status: "REJECTED",
      reviewNote: "Rejected — site does not display prices publicly (login-gated), unverifiable.",
      reviewedAt: daysAgoDate(5, 10),
      createdAt: daysAgoDate(6),
    },
  });
  console.log("📥 Source submissions: 4 pending, 1 approved (Meena Bazar → shop), 1 rejected");

  // approved submission became a real shop: Meena Bazar with its own listings/records
  {
    const meena = await db.shop.create({
      data: {
        countryId: countries.bd.id,
        ownerId: users["meena@example.com"],
        key: BD_MEENA.key,
        slug: BD_MEENA.slug,
        name: BD_MEENA.name,
        tagline: BD_MEENA.tagline,
        website: BD_MEENA.website,
        color: BD_MEENA.color,
        siteCategory: "grocery",
        status: "ACTIVE",
        adapterKey: BD_MEENA.adapterKey,
        adapterMode: "simulation",
        adapterConfig: JSON.stringify(BD_MEENA.adapterConfig),
        syncEnabled: false,
        syncIntervalHours: 24,
        deliveryMode: BD_MEENA.delivery.mode,
        deliveryAmount: BD_MEENA.delivery.amount,
        deliveryMinOrder: BD_MEENA.delivery.minOrder ?? null,
        deliveryFreeOver: BD_MEENA.delivery.freeOver ?? null,
        deliveryNote: BD_MEENA.delivery.note ?? null,
        sourceSubmissionId: approvedSub.id,
      },
    });
    await db.sourceSubmission.update({ where: { id: approvedSub.id }, data: { createdShopId: meena.id } });

    const staples = ["miniket-rice", "teer-atta", "sugar", "salt", "onion", "potato", "tomato", "farm-eggs", "milk-vita", "masoor-dal"];
    let mRecords = 0;
    for (const slug of staples) {
      const product = await db.product.findFirst({ where: { countryId: countries.bd.id, slug } });
      if (!product) continue;
      const seedP = Object.values(BD_PRODUCTS).flat().find((x) => x.slug === slug)!;
      const listing = await db.listing.create({
        data: {
          productId: product.id,
          shopId: meena.id,
          matchKey: slug,
          shopProductName: product.name,
          url: BD_MEENA.website,
          inStock: true,
          status: "ACTIVE",
          firstSeenAt: daysAgoDate(8),
          lastSeenAt: today,
        },
      });
      const { prices } = makeSeries(seedP, BD_MEENA, otherDays.slice(-12), shockIdx);
      await db.priceRecord.createMany({
        data: prices.map((p) => ({ listingId: listing.id, price: p.price, inStock: p.inStock, recordedAt: p.recordedAt, source: "SEED" })),
      });
      mRecords += prices.length;
    }
    console.log(`🛒 Meena Bazar shop: ${staples.length} listings, ${mRecords} records (deterministic matchKey join)`);
  }

  // ---------------------------------------------------------------------------
  // Sync run history (what /admin shows)
  // ---------------------------------------------------------------------------
  const syncSeeds: { shopKey: string; run: Record<string, unknown>; logs: [string, string][] }[] = [];
  const addRun = (
    shopKey: string,
    at: Date,
    status: string,
    trigger: string,
    itemsFound: number,
    matched: number,
    updated: number,
    newL: number,
    newP: number,
    errors: number,
    message: string,
    logs: [string, string][],
    durationMs: number
  ) => {
    syncSeeds.push({
      shopKey,
      run: { trigger: "SEED", status, adapter: "sim", mode: "simulation", startedAt: at, finishedAt: new Date(at.getTime() + durationMs), itemsFound, itemsMatched: matched, itemsUpdated: updated, itemsNew: newL, newProducts: newP, errorsCount: errors, durationMs, message: `Seed fixture — ${message}` },
      logs,
    });
  };

  const allShops = await db.shop.findMany({ select: { id: true, key: true, adapterKey: true } });
  const shopKeyToId: Record<string, string> = {};
  const shopKeyToAdapter: Record<string, string> = {};
  for (const s of allShops) {
    shopKeyToId[s.key] = s.id;
    shopKeyToAdapter[s.key] = s.adapterKey;
  }

  // 14 daily runs for the 4 main BD shops
  for (const shop of BD_SHOPS) {
    const listingsCount = 170 + Math.floor(rand(-8, 8));
    for (let d = 13; d >= 0; d--) {
      const at = new Date(today);
      at.setUTCDate(at.getUTCDate() - d);
      at.setUTCHours(6, Math.floor(rand(0, 45)), Math.floor(rand(0, 59)), 0);
      const updated = Math.floor(listingsCount * rand(0.35, 0.65));
      const status = d === 6 && shop.key === "bd-daraz" ? "FAILED" : d === 9 && shop.key === "bd-shwapno" ? "PARTIAL" : "SUCCESS";
      const logs: [string, string][] = [
        ["INFO", `Scheduled run started — shop "${shop.name}", adapter=${shop.adapterKey}, mode=simulation`],
        ["INFO", `Simulation adapter produced ${listingsCount} items`],
        ["INFO", `Deterministic match — ${listingsCount} listings matched by matchKey, 0 new products`],
        ["INFO", `Upserted ${listingsCount} price records for ${dayKey(at)}`],
      ];
      if (status === "FAILED") {
        logs.push(["ERROR", "Live fetch failed: connect ECONNREFUSED 2600:9000:... (shop temporarily unreachable)"]);
        logs.push(["INFO", "Run finished in 6120ms — FAILED"]);
        addRun(shop.key, at, "FAILED", "SCHEDULED", 0, 0, 0, 0, 0, 1, "Live fetch failed — connect ECONNREFUSED", logs, 6120);
        continue;
      }
      if (status === "PARTIAL") {
        logs.push(["WARN", "Price jump beyond 25% tolerance — Onion (Local): 118 → 152 (+28.8%)"]);
        logs.push(["WARN", "2 listings returned no data — skipped this cycle"]);
        logs.push(["INFO", "Run finished in 1420ms — PARTIAL"]);
        addRun(shop.key, at, "PARTIAL", "SCHEDULED", listingsCount, listingsCount, updated, 0, 0, 0, `${listingsCount} items → ${updated} price updates, 2 warnings`, logs, 1420);
        continue;
      }
      if (rng() < 0.25) {
        logs.push(["INFO", "Stock change — Pran Sour Curd (Doi): in stock → OUT OF STOCK"]);
      }
      if (rng() < 0.15) {
        logs.push(["WARN", `Price jump beyond 25% tolerance — Hilsa (Ilish) Medium: 1580 → 2005 (+26.9%)`]);
      }
      logs.push(["INFO", `Run finished in ${Math.floor(rand(600, 2400))}ms — SUCCESS`]);
      addRun(shop.key, at, "SUCCESS", "SCHEDULED", listingsCount, listingsCount, updated, 0, 0, 0, `${listingsCount} items → ${updated} price updates`, logs, Math.floor(rand(600, 2400)));
    }
  }
  // Meena Bazar: initial catalog build + today's refresh
  {
    const at1 = daysAgoDate(8, 7);
    addRun("bd-meena", at1, "SUCCESS", "MANUAL", 10, 10, 10, 10, 0, 0, "Catalog build — 10 items matched to existing canonical products by matchKey", [
      ["INFO", "Manual run started — first sync after approval of source submission"],
      ["INFO", "Simulation adapter produced 10 items (catalog build from country catalog)"],
      ["INFO", "Deterministic match — 10 items matched existing products (Miniket Rice, Teer Atta, Refined Sugar, ...) by matchKey"],
      ["INFO", "0 new products created — all items matched the canonical catalog"],
      ["INFO", "Upserted 10 price records for " + dayKey(at1)],
      ["INFO", "Run finished in 940ms — SUCCESS"],
    ], 940);
    const at2 = new Date(today);
    at2.setUTCHours(6, 25, 12, 0);
    addRun("bd-meena", at2, "SUCCESS", "SCHEDULED", 10, 10, 4, 0, 0, 0, "10 items → 4 price updates", [
      ["INFO", "Scheduled run started — shop \"Meena Bazar\", mode=simulation"],
      ["INFO", "Simulation adapter produced 10 items"],
      ["INFO", `Upserted 10 price records for ${dayKey(today)}`],
      ["INFO", "Run finished in 710ms — SUCCESS"],
    ], 710);
  }
  // 7 daily runs for IN + PK shops
  for (const shop of [...IN_SHOPS, ...PK_SHOPS]) {
    const listingsCount = 10 + Math.floor(rand(0, 6));
    for (let d = 6; d >= 0; d--) {
      const at = new Date(today);
      at.setUTCDate(at.getUTCDate() - d);
      at.setUTCHours(7, Math.floor(rand(0, 40)), 0, 0);
      const updated = Math.floor(listingsCount * rand(0.4, 0.7));
      addRun(shop.key, at, "SUCCESS", "SCHEDULED", listingsCount, listingsCount, updated, 0, 0, 0, `${listingsCount} items → ${updated} price updates`, [
        ["INFO", `Scheduled run started — shop "${shop.name}", mode=simulation`],
        ["INFO", `Simulation adapter produced ${listingsCount} items`],
        ["INFO", `Upserted ${listingsCount} price records for ${dayKey(at)}`],
        ["INFO", `Run finished in ${Math.floor(rand(500, 1800))}ms — SUCCESS`],
      ], Math.floor(rand(500, 1800)));
    }
  }

  // set each shop's lastSync fields from its latest run
  const lastByShop = new Map<string, { at: Date; status: string; message: string }>();
  for (const s of syncSeeds) {
    const at = s.run.startedAt as Date;
    if (!lastByShop.has(s.shopKey) || (lastByShop.get(s.shopKey)!.at as Date) < at) {
      lastByShop.set(s.shopKey, { at, status: s.run.status as string, message: s.run.message as string });
    }
  }

  for (const s of syncSeeds) {
    const run = await db.syncRun.create({ data: { shopId: shopKeyToId[s.shopKey], adapter: shopKeyToAdapter[s.shopKey] ?? "generic", trigger: (s.run as Record<string, unknown>).trigger as string, status: (s.run as Record<string, unknown>).status as string, mode: (s.run as Record<string, unknown>).mode as string, startedAt: s.run.startedAt as Date, finishedAt: s.run.finishedAt as Date, itemsFound: s.run.itemsFound as number, itemsMatched: s.run.itemsMatched as number, itemsUpdated: s.run.itemsUpdated as number, itemsNew: s.run.itemsNew as number, newProducts: s.run.newProducts as number, errorsCount: s.run.errorsCount as number, durationMs: s.run.durationMs as number, message: s.run.message as string } });
    await db.syncLog.createMany({
      data: s.logs.map(([level, message], i) => ({
        runId: run.id,
        level,
        message,
        createdAt: new Date((s.run.startedAt as Date).getTime() + i * 250),
      })),
    });
  }
  for (const [key, info] of lastByShop) {
    await db.shop.update({
      where: { id: shopKeyToId[key] },
      data: { lastSyncAt: info.at, lastSyncStatus: info.status, lastSyncMessage: info.message },
    });
  }
  console.log(`🔄 Sync history: ${syncSeeds.length} runs with detailed logs`);

  // ---------------------------------------------------------------------------
  // Community-expandable categories (from public submission forms)
  // ---------------------------------------------------------------------------
  await db.category.create({
    data: {
      countryId: countries.bd.id, slug: "baby-food", name: "Baby Food", emoji: "🍼",
      origin: "COMMUNITY", status: "ACTIVE", sortOrder: 99,
    },
  });
  const poultryCat = await db.category.create({
    data: {
      countryId: countries.bd.id, slug: "poultry-feed", name: "Poultry & Feed", emoji: "🌾",
      origin: "COMMUNITY", status: "PENDING", sortOrder: 100,
    },
  });
  // a pending community product inside the pending category (released on approval)
  await db.product.create({
    data: {
      countryId: countries.bd.id, categoryId: poultryCat.id, slug: "layer-feed-50kg",
      name: "Layer Feed 50kg", unit: "50 kg sack", emoji: "🌾",
      matchKey: "layer|feed|50|kg", origin: "COMMUNITY", status: "PENDING",
      submittedById: users["rahim@example.com"],
      description: "Poultry layer feed sack, listed by a community farmer awaiting category approval.",
    },
  });
  console.log("🏷️ Community categories: baby-food (ACTIVE), poultry-feed (PENDING, 1 product inside)");

  // ---------------------------------------------------------------------------
  // Product comments (community discussion)
  // ---------------------------------------------------------------------------
  const commentSeeds: [string, string, string, number][] = [
    ["onion", "rahim@example.com", "Prices at Karwan Bazar drop every Friday evening — worth timing your shopping.", 2],
    ["onion", "farhana@example.com", "Same in Dhanmondi! Shimulia bazar follows a day later.", 1],
    ["farm-eggs", "nusrat@example.com", "Egg prices went up ৳3 at my local shop this week, matching the chart here.", 3],
    ["broiler-chicken", "tanvir@example.com", "Mohakhali wet market is usually cheaper than the app prices by evening.", 4],
    ["deshi-ghee-250g", "mim@example.com", "Real vatir ghee is hard to find — check the Chawkbazar ghee bhandars.", 6],
  ];
  let commentCount = 0;
  for (const [slug, email, body, daysAgo] of commentSeeds) {
    const productId = bdProductBySlug.get(slug) ?? (slug === "deshi-ghee-250g" ? deshiGhee.id : null);
    if (!productId) continue;
    const at = new Date(today);
    at.setUTCDate(at.getUTCDate() - daysAgo);
    at.setUTCHours(Math.floor(rand(10, 21)), Math.floor(rand(0, 59)), 0, 0);
    await db.comment.create({ data: { productId, userId: users[email], body, createdAt: at } });
    commentCount++;
  }
  console.log(`💬 Comments: ${commentCount}`);

  // ---------------------------------------------------------------------------
  // Feedback (public /feedback page queue)
  // ---------------------------------------------------------------------------
  const feedbackSeeds: { email: string | null; kind: string; message: string; page: string | null; status: string; daysAgo: number }[] = [
    { email: null, kind: "IDEA", message: "Please add Rangeler Bazar and Agora — their prices are usually lower for vegetables in Dhaka.", page: "/bd", status: "NEW", daysAgo: 1 },
    { email: "shopper23@example.com", kind: "BUG", message: "The 7-day chart on the potato page looks cut off on my phone (small screen).", page: "/bd/marketplace/products/potato", status: "NEW", daysAgo: 2 },
    { email: null, kind: "PRAISE", message: "Love that auto prices and community prices are separate. So much clearer than other sites.", page: "/bd", status: "REVIEWED", daysAgo: 5 },
    { email: "nusrat@example.com", kind: "IDEA", message: "A weekly email digest of my basket items would be amazing.", page: null, status: "DONE", daysAgo: 9 },
  ];
  for (const f of feedbackSeeds) {
    const at = new Date(today);
    at.setUTCDate(at.getUTCDate() - f.daysAgo);
    at.setUTCHours(12, 30, 0, 0);
    await db.feedback.create({
      data: {
        userId: f.email && users[f.email] ? users[f.email] : null,
        email: f.email && !users[f.email] ? f.email : null,
        kind: f.kind, message: f.message, page: f.page, status: f.status, createdAt: at,
      },
    });
  }
  console.log("💌 Feedback: 2 new, 1 reviewed, 1 done");

  // ---------------------------------------------------------------------------
  // Content reports (community flags)
  // ---------------------------------------------------------------------------
  const flaggedReport = await db.userReport.findFirst({
    where: { product: { slug: "farm-eggs" }, price: 150 },
    orderBy: { createdAt: "asc" },
  });
  if (flaggedReport) {
    await db.contentReport.create({
      data: {
        reporterId: users["kamal@example.com"], targetType: "PRICE_REPORT", targetId: flaggedReport.id,
        reason: "wrong_price", note: "৳150 is the hali (12) price, not per dozen — likely a unit mix-up.",
        createdAt: daysAgoDate(1, 9),
      },
    });
  }
  const spamComment = await db.comment.findFirst({ where: { body: { contains: "Chawkbazar ghee" } } });
  if (spamComment) {
    await db.contentReport.create({
      data: {
        reporterId: users["arif@example.com"], targetType: "COMMENT", targetId: spamComment.id,
        reason: "spam", note: "Looks like an ad for a specific shop — maybe fine, but flagging for a look.",
        createdAt: daysAgoDate(2, 15),
      },
    });
  }
  const beefProduct = await db.product.findFirst({ where: { slug: "beef" } });
  if (beefProduct) {
    await db.contentReport.create({
      data: {
        reporterId: users["sabbir@example.com"], targetType: "PRODUCT", targetId: beefProduct.id,
        reason: "outdated", note: "The Othoba price looks stale — shows the same value for 5 days.",
        status: "RESOLVED",
        createdAt: daysAgoDate(6, 11),
      },
    });
  }
  console.log("🚩 Content reports: 2 open, 1 resolved");

  // ---------------------------------------------------------------------------
  // Impression matrix — views & outbound link opens (popularity signals)
  // ---------------------------------------------------------------------------
  {
    const rng = mulberry32(20260901);
    const bdProducts = await db.product.findMany({
      where: { countryId: countries.bd.id, status: "ACTIVE" },
      select: { id: true, slug: true, origin: true },
      orderBy: { slug: "asc" },
    });
    const hot = new Set(["onion", "miniket-rice", "farm-eggs", "soybean-oil", "potato", "beef", "milk-vita", "sugar"]);
    for (const p of bdProducts) {
      const isHot = hot.has(p.slug);
      const views = isHot
        ? 2400 + Math.floor(rng() * 5200)
        : 120 + Math.floor(rng() * 1400);
      const linkOpens = Math.floor(views * (0.04 + rng() * 0.10));
      await db.productMetric.create({
        data: { productId: p.id, views, linkOpens },
      });
    }
    const inPk = await db.product.findMany({ where: { countryId: countries.in.id, status: "ACTIVE" }, select: { id: true }, orderBy: { slug: "asc" } });
    for (const p of inPk) {
      await db.productMetric.create({
        data: { productId: p.id, views: 80 + Math.floor(rng() * 900), linkOpens: Math.floor(rng() * 60) },
      });
    }
    const pk = await db.product.findMany({ where: { countryId: countries.pk.id, status: "ACTIVE" }, select: { id: true }, orderBy: { slug: "asc" } });
    for (const p of pk) {
      await db.productMetric.create({
        data: { productId: p.id, views: 60 + Math.floor(rng() * 700), linkOpens: Math.floor(rng() * 45) },
      });
    }
    console.log(`👁 Product metrics: ${bdProducts.length + inPk.length + pk.length} products with views/link opens`);
  }

  // ---------------------------------------------------------------------------
  // Favorites (watch list) — drive the notification system
  // ---------------------------------------------------------------------------
  {
    const bySlug = async (slug: string) =>
      db.product.findFirst({ where: { countryId: countries.bd.id, slug }, select: { id: true } });
    const watchSpecs: { email: string; slug: string; targetPrice?: number }[] = [
      { email: "rahim@example.com", slug: "onion", targetPrice: 95 },
      { email: "rahim@example.com", slug: "miniket-rice" },
      { email: "rahim@example.com", slug: "fresh-mustard-oil" },
      { email: "nusrat@example.com", slug: "onion" },
      { email: "nusrat@example.com", slug: "farm-eggs", targetPrice: 140 },
      { email: "mim@example.com", slug: "beef", targetPrice: 750 },
      { email: "mim@example.com", slug: "onion" },
      { email: "tanvir@example.com", slug: "potato", targetPrice: 38 },
      { email: "farhana@example.com", slug: "sugar" },
      { email: "meena@example.com", slug: "onion" },
    ];
    for (const [watchIndex, w] of watchSpecs.entries()) {
      const p = await bySlug(w.slug);
      if (!p) continue;
      await db.favorite.create({
        data: {
          userId: users[w.email],
          productId: p.id,
          targetPrice: w.targetPrice ?? null,
          createdAt: daysAgoDate(6 + ((watchIndex * 7) % 12)),
        },
      }).catch(() => {}); // ignore dup
    }
    console.log(`⭐ Favorites: ${watchSpecs.length} watches (${watchSpecs.filter((w) => w.targetPrice).length} with target-price alerts)`);
  }

  // ---------------------------------------------------------------------------
  // Notifications — a few seeded price alerts for watched products
  // ---------------------------------------------------------------------------
  {
    const onion = await db.product.findFirst({ where: { countryId: countries.bd.id, slug: "onion" } });
    if (onion) {
      await db.notification.createMany({
        data: [
          {
            userId: users["rahim@example.com"], type: "PRICE_MOVE",
            title: "Seed history: onion moved at Chaldal",
            body: "Seed fixture only — historical simulation data is not a current provider price.",
            link: "/bd/marketplace/products/onion", productId: onion.id,
            createdAt: daysAgoDate(0, 9),
          },
          {
            userId: users["nusrat@example.com"], type: "PRICE_MOVE",
            title: "Seed history: onion price moved",
            body: "Seed fixture only — historical simulation data is not a current provider price.",
            link: "/bd/marketplace/products/onion", productId: onion.id,
            createdAt: daysAgoDate(1, 14),
          },
          {
            userId: users["rahim@example.com"], type: "PRICE_MOVE",
            title: "Seed history: onion spike",
            body: "Seed fixture only — historical simulation data is not a current provider price.",
            link: "/bd/marketplace/products/onion", productId: onion.id,
            createdAt: daysAgoDate(3, 10), readAt: daysAgoDate(2, 8),
          },
        ],
      });
    }
    console.log("🔔 Notifications: 3 price alerts for watchers");
  }

  // ---------------------------------------------------------------------------
  // Producer exchange — supply listings with live bids
  // ---------------------------------------------------------------------------
  {
    const findP = async (countrySlug: string, slug: string) =>
      db.product.findFirst({ where: { countryId: countries[countrySlug].id, slug }, select: { id: true } });
    const offerSpecs: {
      country: "bd" | "in"; producer: string; productSlug?: string; title: string; unit: string;
      qty: number; ask: number; note: string; loc: string; status?: string;
      bids: { bidder: string; price: number; qty: number; msg?: string; status?: string; d: number }[];
    }[] = [
      {
        country: "bd", producer: "karim@example.com", productSlug: "onion", title: "Fresh onion harvest — 3 acres", unit: "kg", qty: 4000, ask: 78,
        note: "Pabna red onion, dry, graded. Pick up from farm or arrange transport.",
        loc: "Pabna Sadar, Rajshahi",
        bids: [
          { bidder: "meena@example.com", price: 82, qty: 500, msg: "Can pick up tomorrow morning.", d: 2 },
          { bidder: "arif@example.com", price: 79, qty: 1200, msg: "Weekly restock for my shop.", d: 1 },
        ],
      },
      {
        country: "bd", producer: "karim@example.com", productSlug: "potato", title: "Diamond potato — cold storage lot", unit: "kg", qty: 12000, ask: 32,
        note: "Sorted, no green. Can supply in 50kg bags weekly.",
        loc: "Rangpur",
        bids: [
          { bidder: "meena@example.com", price: 34, qty: 2000, d: 1 },
          { bidder: "sabbir@example.com", price: 33, qty: 800, msg: "If you can deliver to Dhaka depot.", d: 0 },
        ],
      },
      {
        country: "bd", producer: "karim@example.com", title: "Ridge gourd & seasonal vegetables bundle", unit: "kg", qty: 600, ask: 45,
        note: "Mixed lot — jhinga, barabegun, borboti. Great for local shops.",
        loc: "Jessore",
        bids: [
          { bidder: "nusrat@example.com", price: 47, qty: 60, msg: "Small restaurant order.", d: 0 },
        ],
      },
      {
        country: "bd", producer: "karim@example.com", productSlug: "farm-eggs", title: "Farm eggs — daily supply contract", unit: "dozen", qty: 900, ask: 132,
        note: "Layed yesterday. Can commit 30 dozen/day at fixed rate for a month.",
        loc: "Savar, Dhaka", bids: [],
      },
      {
        country: "in", producer: "roshni@example.com", productSlug: "tomato-in", title: "Tomato — poly-house grade A", unit: "kg", qty: 1500, ask: 22,
        note: "Hybrid, firm, transport-safe. Packing available.",
        loc: "Nashik, Maharashtra", bids: [],
      },
    ];

    for (const o of offerSpecs) {
      const productId = o.productSlug ? (await findP(o.country, o.productSlug))?.id ?? null : null;
      const offer = await db.producerOffer.create({
        data: {
          countryId: countries[o.country].id,
          producerId: users[o.producer],
          productId,
          title: o.title, unit: o.unit, quantity: o.qty, askingPrice: o.ask,
          note: o.note, location: o.loc, status: o.status ?? "OPEN",
          expiresAt: new Date(today.getTime() + 10 * 24 * 3600 * 1000),
          createdAt: daysAgoDate(3 + o.bids.length),
        },
      });
      for (const b of o.bids) {
        await db.producerBid.create({
          data: {
            offerId: offer.id, bidderId: users[b.bidder], price: b.price, quantity: b.qty,
            message: b.msg ?? null, status: b.status ?? "PLACED",
            createdAt: daysAgoDate(b.d),
          },
        });
      }
    }
    console.log(`🧑‍🌾 Producer exchange: ${offerSpecs.length} offers (BD + IN) with live bids`);
  }

  // -----------------------------------------------------------------------
  // v5: Provider directory (manufacturers / transport / wholesale / farms)
  // -----------------------------------------------------------------------
  const providerCount = await db.provider.count();
  if (providerCount === 0) {
    const bd = await db.country.findUnique({ where: { slug: "bd" } });
    const inr = await db.country.findUnique({ where: { slug: "in" } });
    const providerSpecs: {
      countrySlug: string; type: string; name: string; website: string; description: string;
      location: string; contactEmail: string; emoji: string;
    }[] = [
      // BD manufacturers
      { countrySlug: "bd", type: "MANUFACTURER", name: "PRAN Agro Ltd.", website: "https://www.pranfoods.net", description: "One of the largest food & beverage manufacturers — juices, spices, snacks and dairy under PRAN and RFL.", location: "Dhaka", contactEmail: "info@pranfoods.net", emoji: "🏭" },
      { countrySlug: "bd", type: "MANUFACTURER", name: "Square Food & Beverage", website: "https://www.squaregroup.com", description: "Manufacturers of Radhuni spices, mustard oil and packaged staples — a household name in Bangladesh kitchens.", location: "Gazipur", contactEmail: "foods@squaregroup.com", emoji: "🏭" },
      { countrySlug: "bd", type: "MANUFACTURER", name: "BD Foods Ltd.", website: "https://bdfoods.example.com", description: "Regional processor of flour, pulses and edible oil; supplies wet markets and supermarkets nationwide.", location: "Narayanganj", contactEmail: "sales@bdfoods.example.com", emoji: "🏭" },
      { countrySlug: "bd", type: "MANUFACTURER", name: "Fresh Foods Industries", website: "https://freshfoods.example.com", description: "Frozen vegetables, packaged fish and ready-to-cook lines; strong cold-chain in Dhaka & Chattogram.", location: "Chattogram", contactEmail: "hello@freshfoods.example.com", emoji: "🧊" },
      // BD transport
      { countrySlug: "bd", type: "TRANSPORT", name: "ColdChain BD", website: "https://coldchainbd.example.com", description: "Refrigerated trucking for perishables — Dhaka to divisional cities, 2–8°C controlled.", location: "Dhaka", contactEmail: "dispatch@coldchainbd.example.com", emoji: "🚚" },
      { countrySlug: "bd", type: "TRANSPORT", name: "Padma Logistics", website: "https://palmalogistics.example.com", description: "Dry-goods fleet and last-mile delivery partnerships with superstores; per-kg wholesale rates.", location: "Munshiganj", contactEmail: "ops@palmalogistics.example.com", emoji: "🚚" },
      { countrySlug: "bd", type: "TRANSPORT", name: "Steadfast Cargo", website: "https://steadfast.com.bd", description: "Nationwide parcel network with cold-pack add-on for grocery e-commerce sellers.", location: "Dhaka", contactEmail: "support@steadfast.example.com", emoji: "📦" },
      // BD wholesale & farms
      { countrySlug: "bd", type: "WHOLESALE", name: "Karwan Bazar Wholesale Depot", website: "", description: "The country's largest wholesale hub for vegetables and rice — spot prices move retail across Dhaka.", location: "Karwan Bazar, Dhaka", contactEmail: "", emoji: "📦" },
      { countrySlug: "bd", type: "WHOLESALE", name: "Shyambazar Rice Traders", website: "", description: "Rice & paddy wholesalers: min 50kg lots, broker network reaching millers in Naogaon & Dinajpur.", location: "Shyambazar, Dhaka", contactEmail: "", emoji: "🌾" },
      { countrySlug: "bd", type: "FARM", name: "Pabna Green Farms", website: "", description: "12-acre seasonal vegetable farm; supplies Dhaka wet markets and the producer exchange.", location: "Pabna Sadar", contactEmail: "", emoji: "🌾" },
      // BD cold storage & distributors
      { countrySlug: "bd", type: "COLD_STORAGE", name: "Snow Cold Storage", website: "https://snowcold.example.com", description: "Potato & onion cold storage — 15,000-ton capacity, seasonal rental for traders and farms.", location: "Savar, Dhaka", contactEmail: "store@snowcold.example.com", emoji: "❄️" },
      { countrySlug: "bd", type: "COLD_STORAGE", name: "Rangpur Agro Cold Chain", website: "", description: "Cold rooms + reefer parking for northern-district vegetables heading to Dhaka.", location: "Rangpur", contactEmail: "", emoji: "❄️" },
      { countrySlug: "bd", type: "DISTRIBUTOR", name: "Akij Distribution", website: "https://www.akij.net", description: "FMCG distributor covering 64 districts — groceries, beverages and personal care to retail points.", location: "Dhaka", contactEmail: "sales@akij.net", emoji: "🏬" },
      { countrySlug: "bd", type: "DISTRIBUTOR", name: "Bengal Distribution House", website: "", description: "Regional distributor for packaged staples; min order 50k ৳, 48h delivery inside Dhaka.", location: "Tejgaon, Dhaka", contactEmail: "", emoji: "🏬" },
      // IN
      { countrySlug: "in", type: "MANUFACTURER", name: "Tata Consumer Products", website: "https://www.tataconsumer.com", description: "Tea, salt, pulses and staples giant behind Tata Salt and Tata Sampann.", location: "Mumbai", contactEmail: "care@tataconsumer.com", emoji: "🏭" },
      { countrySlug: "in", type: "TRANSPORT", name: "Dehradun Cold Express", website: "https://dccold.example.com", description: "Hill-state reefer fleet — apples and off-season vegetables to Delhi mandis overnight.", location: "Dehradun", contactEmail: "ops@dccold.example.com", emoji: "🚚" },
      { countrySlug: "in", type: "DISTRIBUTOR", name: "Metro Cash & Carry India", website: "https://www.metro.in", description: "Cash-and-carry wholesale distributor serving kirana stores and HoReCa.", location: "Bengaluru", contactEmail: "", emoji: "🏬" },
    ];
    for (const p of providerSpecs) {
      const countryId = p.countrySlug === "bd" ? bd!.id : inr!.id;
      await db.provider.create({
        data: {
          countryId, type: p.type, slug: slugify(p.name), name: p.name, website: p.website, description: p.description,
          location: p.location, contactEmail: p.contactEmail || null, emoji: p.emoji, status: "ACTIVE",
        },
      });
    }
    // Claim and verification fixture — PRAN is attached to the single all-role
    // local account so user, shop, and provider actor identities are all
    // testable from one login. Square stays verified (unclaimed), while BD
    // Foods retains its pending-claim story.
    // Square verified (unclaimed), BD Foods has a PENDING claim
    const providerRows = await db.provider.findMany();
    const pran = providerRows.find((p) => p.name.startsWith("PRAN"));
    const square = providerRows.find((p) => p.name.startsWith("Square"));
    const bdFoods = providerRows.find((p) => p.name.startsWith("BD Foods"));
    const tata = providerRows.find((p) => p.name.startsWith("Tata Consumer"));
    if (pran) {
      await db.provider.update({
        where: { id: pran.id },
        data: { claimedById: users[LOCAL_ACCOUNT_EMAIL], claimStatus: "APPROVED", claimedAt: daysAgoDate(9), verifiedAt: daysAgoDate(9) },
      });
    }
    if (square) {
      await db.provider.update({ where: { id: square.id }, data: { verifiedAt: daysAgoDate(21) } });
    }
    if (bdFoods) {
      await db.provider.update({
        where: { id: bdFoods.id },
        data: { claimedById: users["nusrat@example.com"], claimStatus: "PENDING", claimedAt: daysAgoDate(1) },
      });
    }
    if (tata) {
      await db.provider.update({
        where: { id: tata.id },
        data: { claimedById: users[LOCAL_ACCOUNT_EMAIL], claimStatus: "APPROVED", claimedAt: daysAgoDate(7), verifiedAt: daysAgoDate(7) },
      });
    }
    console.log(`🏭 Provider directory: ${providerSpecs.length} entries — one local user controls separate approved BD and IN entities`);

    // a few PENDING typed submissions so the admin review queue shows all kinds
    const pendingSubs = await db.sourceSubmission.findMany({ where: { status: "PENDING" }, orderBy: [{ siteUrl: "asc" }, { siteName: "asc" }] });
    let idx = 0;
    for (const type of ["MANUFACTURER", "TRANSPORT", "WHOLESALE"]) {
      const target = pendingSubs[idx];
      if (target) {
        await db.sourceSubmission.update({ where: { id: target.id }, data: { providerType: type } });
        idx++;
      }
    }
    console.log("📥 Typed pending submissions: 1 manufacturer, 1 transport, 1 wholesale (admin approve → provider directory)");
  }

  // -----------------------------------------------------------------------
  // v5: Support tickets (AI handoff + human thread fixture)
  // -----------------------------------------------------------------------
  const ticketCount = await db.supportTicket.count();
  if (ticketCount === 0) {
    const rahim = users["rahim@example.com"];
    const meena = users["meena@example.com"];
    await db.supportTicket.create({
      data: {
        userId: rahim, email: "rahim@example.com", name: "Rahim Ahmed",
        subject: "Onion price at Chaldal looks stale", category: "PRICING", priority: "HIGH",
        status: "STAFF_REPLY", page: "/bd/marketplace/products/onion", source: "SUPPORT",
        messages: {
          create: [
            { sender: "USER", senderName: "Rahim Ahmed", body: "The Chaldal row for onion (1kg) still shows ৳118 but I checked their site this morning and it's ৳132. Can you sync it again?", createdAt: daysAgoDate(2, 10) },
            { sender: "STAFF", senderName: "MyPriceLens Support", body: "Thanks for the catch! We re-ran the Chaldal adapter — the listing now reflects ৳132. The price trail on the product page shows both steps so you can verify. Here's a notification copy too.", createdAt: daysAgoDate(2, 16) },
          ],
        },
      },
    });
    // Notify rahim of the staff reply (bell fixture)
    await db.notification.create({
      data: { userId: rahim, type: "SYSTEM", title: "Seeded support reply", body: "Seed fixture only — open the support center to inspect the example conversation.", link: "/support" },
    });
    await db.supportTicket.create({
      data: {
        userId: meena, email: "meena@example.com", name: "Meena Khatun",
        subject: "Claiming a second shop for /dash", category: "ACCOUNT", priority: "NORMAL",
        status: "OPEN", page: "/dash", source: "SUPPORT",
        messages: {
          create: [
            { sender: "USER", senderName: "Meena Khatun", body: "I run two branches — the Mirpur shop is already claimed in my dashboard. Can the Uttara branch be linked to the same account?", createdAt: daysAgoDate(1, 9) },
          ],
        },
      },
    });
    await db.supportTicket.create({
      data: {
        userId: rahim, email: "rahim@example.com", name: "Rahim Ahmed",
        subject: "AI chat couldn't find mustard oil", category: "QUESTION", priority: "LOW",
        status: "RESOLVED", page: "/bd/marketplace/products", source: "CHATBOT",
        messages: {
          create: [
            { sender: "USER", senderName: "Rahim Ahmed", body: "The bubble didn't know mustard oil prices — is it broken?", createdAt: daysAgoDate(5, 12) },
            { sender: "STAFF", senderName: "MyPriceLens Support", body: "Not broken — mustard oil just had no published provider snapshot that day. The assistant only quotes verified catalog records, so it says so instead of guessing. Try again after a provider publishes a new snapshot.", createdAt: daysAgoDate(5, 15) },
            { sender: "USER", senderName: "Rahim Ahmed", body: "Got it, thanks — it answers fine now.", createdAt: daysAgoDate(5, 18) },
          ],
        },
      },
    });
    console.log("🎫 Support tickets: 3 (staff-replied, open, resolved-from-chat)");
  }

  // -----------------------------------------------------------------------
  // v6: Email outbox fixture — every "sent" notification email lands here
  // -----------------------------------------------------------------------
  const emailCount = await db.emailLog.count();
  if (emailCount === 0) {
    await db.emailLog.createMany({
      data: [
        {
          toEmail: "rahim@example.com", subject: "We received your ticket — \"Onion price at Chaldal looks stale\"",
          body: "Hi Rahim,\n\nWe got your ticket and the support team is on it. You'll get an email here every time we reply; the live thread is at /support.\n\n— MyPriceLens Support",
          kind: "TICKET", status: "SEEDED", createdAt: daysAgoDate(2, 10),
        },
        {
          toEmail: "rahim@example.com", subject: "Support replied — \"Onion price at Chaldal looks stale\"",
          body: "We re-ran the Chaldal adapter — the listing now reflects ৳132. The price trail on the product page shows both steps so you can verify.\n\n— MyPriceLens Support",
          kind: "TICKET", status: "SEEDED", createdAt: daysAgoDate(2, 16),
        },
        {
          toEmail: "mim@example.com", subject: "Weekly watchlist digest — 3 prices moved",
          body: "Your watched prices this week:\n• Onion (Local): ৳118 → ৳131\n• Beef (Local): ৳815 → ৳805\n• Farm Eggs: ৳146 → ৳143\n\nSee full history on your watchlist pages.\n\n— MyPriceLens",
          kind: "DIGEST", status: "SEEDED", createdAt: daysAgoDate(1, 8),
        },
        {
          toEmail: "tanvir@example.com", subject: "🎯 Potato (Local) hit your target ৳38",
          body: "Best price is now ৳37 at Daraz Mart — at or below the ৳38 you asked for. Link: /bd/marketplace/products/potato\n\n— MyPriceLens",
          kind: "TARGET", status: "SEEDED", createdAt: daysAgoDate(0, 11),
        },
      ],
    });
    console.log("📧 Email outbox: 4 non-deliverable seed fixtures (never sent by the scheduler)");
  }

  // -----------------------------------------------------------------------
  // v7: Provider services + service requests — providers list what they offer
  // under "services" (public page + Market services tab); buyers send requests.
  // -----------------------------------------------------------------------
  {
    const providerRows = await db.provider.findMany();
    const byName = (n: string) => providerRows.find((p) => p.name.startsWith(n));
    const shopRows = await db.shop.findMany();
    const shopByKey = (k: string) => shopRows.find((s) => s.key === k);

    const serviceSpecs: {
      provider?: string; shopKey?: string; title: string; description: string; emoji: string;
      unit: string; rate?: number; rateNote?: string; area?: string; minOrder?: string;
    }[] = [
      { provider: "ColdChain BD", title: "Reefer truck — Dhaka city loop", description: "2–8°C refrigerated truck with driver; loading help included. Same-day dispatch before 4pm.", emoji: "🚚", unit: "per trip", rate: 4500, rateNote: "negotiable for nightly contracts", area: "Dhaka + 50km", minOrder: "1 trip" },
      { provider: "ColdChain BD", title: "Divisional reefer line (Dhaka → Chattogram)", description: "Overnight temperature-controlled linehaul for palletized perishables.", emoji: "🚚", unit: "per kg", rate: 3.2, area: "Dhaka–Chattogram corridor", minOrder: "500 kg" },
      { provider: "Padma Logistics", title: "Dry-goods last-mile fleet", description: "Van + pickup fleet for superstore replenishment; per-kg rate, 24h SLA.", emoji: "📦", unit: "per kg", rate: 5.5, area: "Dhaka, Narayanganj, Gazipur", minOrder: "200 kg" },
      { provider: "Steadfast Cargo", title: "Cold-pack parcel add-on", description: "Insulated pouch + gel pack for grocery e-commerce parcels, any Steadfast point.", emoji: "🧊", unit: "per parcel", rate: 40, area: "Nationwide" },
      { provider: "Snow Cold Storage", title: "Potato cold-storage season rental", description: "15,000-ton facility; 10–15°C, humidity-controlled crates, graded intake.", emoji: "❄️", unit: "per 100 kg per month", rate: 220, rateNote: "seasonal — Dec to Mar", area: "Savar, Dhaka", minOrder: "1,000 kg" },
      { provider: "Snow Cold Storage", title: "Onion ripening + store room", description: "Ventilated onion store with graders; intake from 2 tons.", emoji: "🧅", unit: "per 100 kg per month", rate: 180, area: "Savar, Dhaka" },
      { provider: "Rangpur Agro Cold Chain", title: "Pre-cooling + reefer parking bay", description: "Field-heat removal for northern vegetables before Dhaka dispatch; parking with power hookups.", emoji: "❄️", unit: "per pallet-day", rate: 60, area: "Rangpur" },
      { provider: "Karwan Bazar Wholesale Depot", title: "Bulk vegetable lot brokerage", description: "Spot lots from the wholesale hub with grading and wet-market delivery.", emoji: "📦", unit: "per lot", rate: 0, rateNote: "brokerage 2% of lot value", area: "Karwan Bazar, Dhaka", minOrder: "500 kg" },
      { provider: "Shyambazar Rice Traders", title: "Mill-direct rice lots", description: "Miniket / Nazirshail straight from Naogaon mills; 50kg bag lots, broker network.", emoji: "🌾", unit: "per 50 kg bag", rate: 0, rateNote: "market-rate — ask for the day's quote", area: "Shyambazar, Dhaka", minOrder: "20 bags" },
      { provider: "Pabna Green Farms", title: "Contract vegetable growing", description: "Grow-to-order seasonal vegetables with agreed price and weekly delivery.", emoji: "🌾", unit: "per kg (contract)", rate: 0, rateNote: "contract pricing", area: "Pabna → Dhaka" },
      { provider: "Akij Distribution", title: "FMCG distribution to 64 districts", description: "Full-case distribution with DSD vans; 48h replenishment SLA.", emoji: "🏬", unit: "per case", rate: 12, rateNote: "volume slabs", area: "Nationwide", minOrder: "50k ৳ per order" },
      { provider: "Bengal Distribution House", title: "Dhaka metro B2B delivery", description: "Packaged staples to retail points inside Dhaka; same-day for orders before noon.", emoji: "🏬", unit: "per order", rate: 250, area: "Dhaka metro", minOrder: "50k ৳ per order" },
      { provider: "PRAN Agro", title: "Bulk factory-direct supply", description: "PRAN juice/spice/snack lines factory-direct for retailers and mess operators.", emoji: "🏭", unit: "per carton", rate: 0, rateNote: "trade price on request", area: "Dhaka & Gazipur", minOrder: "20 cartons" },
      { provider: "Metro Cash & Carry India", title: "Kirana wholesale membership", description: "Cash-and-carry bulk purchase with member pricing and GST invoices.", emoji: "🏬", unit: "per membership-year", rate: 1000, area: "India — select cities" },
      { shopKey: "bd-chaldal", title: "30–60 min express grocery delivery", description: "Chaldal's own fleet — fresh groceries at your door in under an hour inside Dhaka.", emoji: "🛵", unit: "per order", rate: 29, rateNote: "free over ৳700", area: "Dhaka: Mirpur, Dhanmondi, Gulshan, Banani…", minOrder: "৳100" },
      { shopKey: "bd-chaldal", title: "Same-day corporate & mess supply", description: "Weekly grocery contracts for offices and hostels — dedicated account manager, consolidated invoicing.", emoji: "🏢", unit: "per delivery window", rate: 0, rateNote: "negotiable on volume", area: "Dhaka", minOrder: "৳10,000 weekly" },
      { shopKey: "bd-daraz", title: "Daraz Mart 2-day scheduled slots", description: "Choose a 2-hour delivery slot at checkout; groceries packed from Daraz Mart warehouses.", emoji: "📦", unit: "per order", rate: 49, rateNote: "free over ৳1,500", area: "Dhaka, Chattogram, Sylhet…", minOrder: "৳200" },
    ];

    let serviceCount = 0;
    for (const s of serviceSpecs) {
      const provider = s.provider ? byName(s.provider) : null;
      const shop = s.shopKey ? shopByKey(s.shopKey) : null;
      if (!provider && !shop) continue;
      await db.providerService.create({
        data: {
          ownerId: shop?.ownerId ?? provider?.claimedById ?? null,
          providerId: provider?.id ?? null,
          shopId: shop?.id ?? null,
          title: s.title,
          description: s.description,
          emoji: s.emoji,
          unit: s.unit,
          rate: s.rate ?? null,
          rateNote: s.rateNote ?? null,
          area: s.area ?? null,
          minOrder: s.minOrder ?? null,
          status: "ACTIVE",
        },
      });
      serviceCount++;
    }

    // A couple of incoming requests for the seed dataset (one NEW, one ACCEPTED)
    const reefer = await db.providerService.findFirst({ where: { title: { contains: "Reefer truck" } } });
    const coldStore = await db.providerService.findFirst({ where: { title: { contains: "Potato cold-storage" } } });
    if (reefer) {
      await db.serviceRequest.create({
        data: {
          serviceId: reefer.id, userId: users["rahim@example.com"],
          name: "Rahim Ahmed", email: "rahim@example.com",
          message: "Need one reefer this Friday 6am — 400kg onion from Karwan Bazar to Mirpur-1 cold room. Can you confirm the rate and a chiller pad?",
          quantity: "1 truck · 400 kg", status: "NEW",
        },
      });
    }
    if (coldStore) {
      await db.serviceRequest.create({
        data: {
          serviceId: coldStore.id, userId: users["arif@example.com"],
          name: "Arif Chowdhury", email: "arif@example.com",
          message: "Storing 3 tons of diamond potato for the hostel mess — Dec to Feb window please.",
          quantity: "3,000 kg", status: "REPLIED",
        },
      });
    }
    console.log(`🔧 Provider services: ${serviceCount} listed (transport, cold storage, wholesale, factories + shop fleets) · 2 requests`);
  }

  // -----------------------------------------------------------------------
  // v7: Advertising — 2 live placements + 1 pending for the admin queue
  // -----------------------------------------------------------------------
  {
    await db.ad.createMany({
      data: [
        {
          placement: "cart-aside", title: "Meena Bazar — weekly bazar bundle",
          body: "Seed fixture placement — provider snapshots are published only after a live mapping is reviewed.",
          ctaLabel: "See the bundle", link: "https://www.meenabazar.com.bd/",
          contactName: "Meena Haque", contactEmail: "meena@example.com", contactPhone: "+8801711223344",
          note: "Happy to run a cart-page placement for the trial week.",
          status: "ACTIVE", impressions: 214, clicks: 18, startsAt: daysAgoDate(6), createdAt: daysAgoDate(7),
        },
        {
          placement: "products-top", title: "Karwan Bazar spot prices — SMS every morning",
          body: "The wholesale depot posts overnight rates at 5:30am. Get the highlights before you shop.",
          ctaLabel: "About the depot", link: "/bd/community/karwan-bazar-wholesale-depot",
          contactName: "Depot Office", contactEmail: "karwan@example.com",
          note: "Would like a products-page banner, monthly budget discussed by email.",
          status: "ACTIVE", impressions: 989, clicks: 61, startsAt: daysAgoDate(12), createdAt: daysAgoDate(14),
        },
        {
          placement: "market-top", title: "ColdChain BD — move your harvest cold",
          body: "Reefer trucks from ৳4,500 per trip. Dhaka + divisional lines.",
          ctaLabel: "See services", link: "/bd/community/coldchain-bd",
          contactName: "Dispatch Desk", contactEmail: "dispatch@coldchainbd.example.com",
          note: "Interested in a banner above the Market for the onion season.",
          status: "PENDING", impressions: 0, clicks: 0, createdAt: daysAgoDate(1),
        },
      ],
    });
    console.log("📢 Ads: 2 active placements + 1 pending in the admin queue");
  }

  // -----------------------------------------------------------------------
  // v7: Personal cost tracker + budget plan (smart calculator fixture)
  // -----------------------------------------------------------------------
  {
    const rahim = users["rahim@example.com"];
    const farhana = users["farhana@example.com"];
    await db.user.update({
      where: { id: farhana },
      data: {
        budgetPlan: JSON.stringify({
          householdSize: 6, mealsPerDay: 3, routine: "weekly",
          monthlyBudget: 18000,
          items: [
            { slug: "onion", qty: 4, freq: 4 }, { slug: "potato", qty: 5, freq: 4 },
            { slug: "farm-eggs", qty: 3, freq: 4 }, { slug: "miniket-rice", qty: 1, freq: 1 },
            { slug: "rupchanda-soybean", qty: 1, freq: 1, }, { slug: "masoor-dal", qty: 2, freq: 2 },
            { slug: "beef", qty: 2, freq: 2 }, { slug: "milk-vita", qty: 6, freq: 4 },
            { slug: "sugar", qty: 2, freq: 1 }, { slug: "tea", qty: 1, freq: 1 },
          ],
        }),
      },
    });
    const costSpecs: { userId: string; daysAgo: number; label: string; amount: number; category: string; note?: string }[] = [
      { userId: rahim, daysAgo: 26, label: "Monthly bazar — Karwan Bazar", amount: 4120, category: "groceries", note: "Rice, oil, dal restock" },
      { userId: rahim, daysAgo: 19, label: "Weekly vegetables — Karwan Bazar", amount: 980, category: "groceries" },
      { userId: rahim, daysAgo: 19, label: "CNG + rickshaw", amount: 260, category: "transport" },
      { userId: rahim, daysAgo: 12, label: "Weekly vegetables + fish", amount: 1480, category: "groceries" },
      { userId: rahim, daysAgo: 12, label: "Prepaid electricity", amount: 700, category: "utilities" },
      { userId: rahim, daysAgo: 5, label: "Weekly bazar — Shwapno online", amount: 1160, category: "groceries", note: "Delivered; split with Chaldal prices" },
      { userId: rahim, daysAgo: 1, label: "Vegetables — Karwan Bazar", amount: 640, category: "groceries" },
      { userId: farhana, daysAgo: 24, label: "Monthly staples — Chaldal", amount: 6350, category: "groceries" },
      { userId: farhana, daysAgo: 15, label: "Weekly vegetables — wet market", amount: 1250, category: "groceries" },
      { userId: farhana, daysAgo: 8, label: "Weekly vegetables + meat", amount: 2100, category: "groceries" },
      { userId: farhana, daysAgo: 2, label: "Top-up — Meena Bazar", amount: 890, category: "groceries" },
      { userId: farhana, daysAgo: 2, label: "Gas cylinder", amount: 1450, category: "utilities" },
    ];
    await db.costEntry.createMany({
      data: costSpecs.map((c) => ({
        userId: c.userId,
        date: daysAgoDate(c.daysAgo, 11),
        label: c.label,
        amount: c.amount,
        category: c.category,
        note: c.note ?? null,
      })),
    });
    console.log(`🧮 Cost tracker: ${costSpecs.length} entries (rahim + farhana) · budget plan saved for farhana`);
  }

  // -----------------------------------------------------------------------
  // v7: Social graph — follows between community members
  // -----------------------------------------------------------------------
  {
    const followSpecs: [string, string][] = [
      ["rahim@example.com", "nusrat@example.com"], ["rahim@example.com", "karim@example.com"],
      ["nusrat@example.com", "rahim@example.com"], ["tanvir@example.com", "rahim@example.com"],
      ["mim@example.com", "nusrat@example.com"], ["farhana@example.com", "rahim@example.com"],
      ["farhana@example.com", "arif@example.com"], ["kamal@example.com", "meena@example.com"],
      ["sabbir@example.com", "karim@example.com"], ["arif@example.com", "farhana@example.com"],
    ];
    await db.follow.createMany({
      data: followSpecs.map(([a, b]) => ({ followerId: users[a], followingId: users[b] })),
    });
    // One follower notification for the local account
    await db.notification.create({
      data: {
        userId: users["rahim@example.com"], type: "SYSTEM",
        title: "Nusrat Jahan followed you",
        body: "Your price reports now show up in Nusrat's community feed.",
        link: "/u/rahim", createdAt: daysAgoDate(2, 9),
      },
    });
    console.log("👥 Social: 10 follows across the community");
  }

  // site config
  const { CONFIG_DEFS } = await import("../src/lib/config");
  if ((await db.siteConfig.count()) === 0) {
    await db.siteConfig.createMany({
      data: CONFIG_DEFS.map((def) => ({
        key: def.key,
        value: String(def.default),
        type: def.type,
        category: def.category,
        label: def.label,
        hint: def.hint,
      })),
    });
  }
  console.log("⚙️ Site config seeded");

  console.log("\n✅ Done. Password-enabled local fixture accounts:");
  console.log(`   ${LOCAL_ACCOUNT_EMAIL} (customer + admin + shop owner + producer)`);
  console.log("   rahim@example.com (customer)");
  console.log("   meena@example.com (customer + shop owner)");
  console.log("   karim@example.com (customer + producer)");
  console.log("   Their shared password comes from DEV_SEED_PASSWORD in the ignored .env.local file and is never printed.");
  console.log("   New emails create an account after a delivered one-time code (local development may display it only when explicitly enabled).");
}

// Real-data baseline: this is intentionally non-synthetic. It creates only
// the country taxonomy, the five Bangladesh provider targets, site defaults,
// and the single super-admin account. Products, listings, snapshots, reports,
// and additional users must enter through the real importer or user flows.
async function seedRealBaseline(passwordHash: string) {
  console.log("🌱 Seeding real-data baseline (no demo catalog)");
  const countries: Record<string, { id: string }> = {};
  for (const country of COUNTRIES) {
    const row = await db.country.upsert({
      where: { slug: country.slug },
      update: { name: country.name, code: country.code, currency: country.currency, currencySymbol: country.currencySymbol, flag: country.flag, isDefault: country.isDefault, active: true, sortOrder: country.sortOrder },
      create: country,
    });
    countries[country.slug] = { id: row.id };
  }

  await db.user.upsert({
    where: { email: LOCAL_ACCOUNT_EMAIL },
    update: { name: "MyPriceLens Admin", role: "SUPER_ADMIN", roles: JSON.stringify(["USER", "SUPER_ADMIN"]), passwordHash, active: true },
    create: { email: LOCAL_ACCOUNT_EMAIL, name: "MyPriceLens Admin", role: "SUPER_ADMIN", roles: JSON.stringify(["USER", "SUPER_ADMIN"]), passwordHash, active: true },
  });

  const shops = [...BD_SHOPS, BD_MEENA];
  for (const shop of shops) {
    await db.shop.upsert({
      where: { key: shop.key },
      update: { countryId: countries.bd.id, slug: shop.slug, name: shop.name, tagline: shop.tagline, website: shop.website, color: shop.color, adapterKey: shop.adapterKey, adapterMode: "live", adapterConfig: null, syncEnabled: false, syncIntervalHours: shop.intervalHours, lastSyncAt: null, lastSyncStatus: null, lastSyncMessage: null },
      create: { countryId: countries.bd.id, key: shop.key, slug: shop.slug, name: shop.name, tagline: shop.tagline, website: shop.website, color: shop.color, siteCategory: "grocery", status: "ACTIVE", adapterKey: shop.adapterKey, adapterMode: "live", adapterConfig: null, syncEnabled: false, syncIntervalHours: shop.intervalHours },
    });
  }

  const { CONFIG_DEFS } = await import("../src/lib/config");
  for (const def of CONFIG_DEFS) {
    await db.siteConfig.upsert({ where: { key: def.key }, update: {}, create: { key: def.key, value: String(def.default), type: def.type, category: def.category, label: def.label, hint: def.hint } });
  }
  await db.siteConfig.updateMany({ where: { key: "sync.adapterMode" }, data: { value: "live" } });
  console.log(`✅ Real baseline ready: ${shops.length} Bangladesh importer targets; no synthetic products or snapshots created.`);
}

async function main() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) throw new Error("DATABASE_URL is required for the local seed");
  const seedPassword = process.env.DEV_SEED_PASSWORD?.trim() ?? "";
  if (seedPassword.length < 8 || seedPassword.length > 256) {
    throw new Error("DEV_SEED_PASSWORD must contain 8 to 256 characters in the ignored .env.local file");
  }
  const url = new URL(rawUrl);
  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost" && url.hostname !== "::1") {
    throw new Error("Refusing destructive seed: DATABASE_URL must target loopback PostgreSQL");
  }
  if (databaseName !== "mypricelens_local" && process.env.PRICE_LENS_ALLOW_DESTRUCTIVE_SEED !== "true") {
    throw new Error("Refusing destructive seed outside mypricelens_local; set PRICE_LENS_ALLOW_DESTRUCTIVE_SEED=true only for an explicitly disposable database");
  }
  const passwordHash = await hashPassword(seedPassword);
  await rootDb.$transaction(async (transaction) => {
    db = transaction;
    await seedRealBaseline(passwordHash);
  }, { maxWait: 15_000, timeout: 10 * 60_000 });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => rootDb.$disconnect());
