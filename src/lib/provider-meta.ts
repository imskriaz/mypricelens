// Client-safe provider metadata and URL/type resolution.
// Keep database-backed provider queries in providers.ts so client bundles never
// pull Prisma or DATABASE_URL validation into the browser.

export const PROVIDER_TYPES = ["SHOP", "MANUFACTURER", "TRANSPORT", "WHOLESALE", "FARM", "COLD_STORAGE", "DISTRIBUTOR"] as const;
export type ProviderType = (typeof PROVIDER_TYPES)[number];

export function isValidProviderType(v: string | undefined): v is ProviderType {
  return !!v && (PROVIDER_TYPES as readonly string[]).includes(v);
}

export function resolveProviderType(v: string | string[] | undefined, fallback: ProviderType = "SHOP"): ProviderType {
  const raw = Array.isArray(v) ? v[0] : v;
  if (!raw) return fallback;
  const upper = raw.trim().toUpperCase();
  if ((PROVIDER_TYPES as readonly string[]).includes(upper)) return upper as ProviderType;
  const singular = upper.endsWith("S") ? upper.slice(0, -1) : upper;
  if ((PROVIDER_TYPES as readonly string[]).includes(singular)) return singular as ProviderType;
  return fallback;
}

export function providerTypeLabel(type: string): string {
  switch (type) {
    case "MANUFACTURER": return "manufacturer";
    case "TRANSPORT": return "transport / logistics provider";
    case "WHOLESALE": return "wholesaler";
    case "FARM": return "farm / producer";
    case "COLD_STORAGE": return "cold storage / warehousing provider";
    case "DISTRIBUTOR": return "distributor";
    default: return "provider";
  }
}

export function providerTypeMeta(type: ProviderType): {
  label: string;
  emoji: string;
  submitTitle: string;
  siteNameLabel: string;
  urlRequired: boolean;
  notesLabel: string;
  notesPlaceholder: string;
  showCategories: boolean;
  showSiteCategory: boolean;
} {
  switch (type) {
    case "MANUFACTURER":
      return { label: "manufacturer", emoji: "🏭", submitTitle: "Submit a manufacturer", siteNameLabel: "Company name *", urlRequired: false, notesLabel: "What do they make? *", notesPlaceholder: "e.g. Packaged spices, rice bran oil, biscuits — brands and product lines", showCategories: true, showSiteCategory: false };
    case "TRANSPORT":
      return { label: "transport provider", emoji: "🚚", submitTitle: "Submit a transport / logistics provider", siteNameLabel: "Company name *", urlRequired: false, notesLabel: "Services & coverage *", notesPlaceholder: "e.g. Refrigerated trucking, Dhaka–Chattogram corridor, cold-chain warehousing", showCategories: false, showSiteCategory: false };
    case "WHOLESALE":
      return { label: "wholesaler", emoji: "📦", submitTitle: "Submit a wholesaler / depot", siteNameLabel: "Business name *", urlRequired: false, notesLabel: "What do they trade? *", notesPlaceholder: "e.g. Wholesale rice & lentils from Karwan Bazar depot, min. lot 50kg", showCategories: true, showSiteCategory: false };
    case "FARM":
      return { label: "farm", emoji: "🌾", submitTitle: "Submit a farm / producer", siteNameLabel: "Farm name *", urlRequired: false, notesLabel: "What do they grow or raise? *", notesPlaceholder: "e.g. Seasonal vegetables, 12 acres, Pabna; supplies Dhaka wet markets", showCategories: true, showSiteCategory: false };
    case "COLD_STORAGE":
      return { label: "cold storage", emoji: "❄️", submitTitle: "Submit a cold storage / warehousing provider", siteNameLabel: "Facility name *", urlRequired: false, notesLabel: "Capacity & conditions *", notesPlaceholder: "e.g. 10,000-ton potato cold store, 10–15°C, seasonal rental, Savar", showCategories: true, showSiteCategory: false };
    case "DISTRIBUTOR":
      return { label: "distributor", emoji: "🏬", submitTitle: "Submit a distributor", siteNameLabel: "Company name *", urlRequired: false, notesLabel: "Lines & coverage *", notesPlaceholder: "e.g. FMCG distribution across 64 districts, min. order 50k ৳, 48h delivery", showCategories: true, showSiteCategory: false };
    default:
      return { label: "shop", emoji: "🛒", submitTitle: "Submit a shop for daily price tracking", siteNameLabel: "Website / shop name *", urlRequired: true, notesLabel: "About the data *", notesPlaceholder: "e.g. Daily grocery & vegetables — prices shown on each product page, no login needed", showCategories: true, showSiteCategory: true };
  }
}
