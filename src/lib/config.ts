// Website-level configuration with typed defaults + DB overrides (see /admin/config)
import { db } from "./db";

export type ConfigValue = string | number | boolean;

export type ConfigDef = {
  key: string;
  label: string;
  hint?: string;
  type: "string" | "number" | "boolean";
  category: "general" | "sync" | "community" | "intake" | "display";
  default: ConfigValue;
};

export const CONFIG_DEFS: ConfigDef[] = [
  // general
  { key: "site.name", label: "Site name", type: "string", category: "general", default: "PriceLens" },
  { key: "site.tagline", label: "Tagline", type: "string", category: "general", default: "Market intelligence and marketplace across providers" },
  { key: "site.defaultCountry", label: "Default country slug", type: "string", category: "general", default: "bd" },
  { key: "site.maintenance", label: "Maintenance mode", hint: "Shows a banner on public pages", type: "boolean", category: "general", default: false },
  // auth (passwordless)
  { key: "auth.otpDevDisplay", label: "Show OTP code on screen (demo)", hint: "No SMTP in this environment — sign-in codes display in the UI. Turn off in production with a mail provider.", type: "boolean", category: "general", default: true },
  // sync
  { key: "sync.defaultIntervalHours", label: "Default sync interval (hours)", type: "number", category: "sync", default: 24 },
  { key: "sync.maxRunsPerShopPerDay", label: "Max manual syncs per shop / day", type: "number", category: "sync", default: 4 },
  { key: "sync.adapterMode", label: "Global adapter mode", hint: "Fallback when a shop has no override: simulation | live", type: "string", category: "sync", default: "simulation" },
  { key: "sync.liveFetchTimeoutMs", label: "Live fetch timeout (ms)", type: "number", category: "sync", default: 8000 },
  { key: "sync.priceTolerancePct", label: "Price jump alert threshold (%)", hint: "Jumps beyond this are flagged as warnings in sync logs", type: "number", category: "sync", default: 25 },
  { key: "sync.imageValidationEnabled", label: "Validate fetched image URLs", hint: "Load-check provider image URLs at sync time (URL-only storage, never mirrored)", type: "boolean", category: "sync", default: true },
  { key: "sync.imageCheckPerRun", label: "Image URL checks per sync run", hint: "Network checks are capped so syncs stay fast; verdicts are cached 24h per URL", type: "number", category: "sync", default: 8 },
  // community
  { key: "chat.enabled", label: "AI assistant (chat bubble)", hint: "Floating AI helper with live price context on every page", type: "boolean", category: "community", default: true },
  { key: "support.ticketsEnabled", label: "Support tickets", hint: "Guest-capable support form and human ticket queue in the admin console", type: "boolean", category: "community", default: true },
  { key: "support.ticketEmailNotifications", label: "Ticket email notifications", hint: "Email the requester when a ticket is opened and when staff replies (see the Emails outbox)", type: "boolean", category: "community", default: true },
  { key: "community.reportsEnabled", label: "Community price reports", hint: "Let users report prices on product pages", type: "boolean", category: "community", default: true },
  { key: "community.requireLogin", label: "Require login to report", hint: "When off, guests can report with name/email/phone (account auto-created)", type: "boolean", category: "community", default: false },
  { key: "community.consensusWindowDays", label: "Consensus window (days)", hint: "Only reports inside this window count toward the most-frequent base price", type: "number", category: "community", default: 30 },
  { key: "community.userProductsEnabled", label: "User product listings", hint: "Let users add products to the catalog themselves", type: "boolean", category: "community", default: true },
  { key: "community.commentsEnabled", label: "Product comments", hint: "Community discussion under each product", type: "boolean", category: "community", default: true },
  { key: "community.categoriesEnabled", label: "Community categories", hint: "Let users expand the category list when submitting products/sites", type: "boolean", category: "community", default: true },
  { key: "community.categoryModeration", label: "New categories need review", hint: "Community-added categories start PENDING until an admin approves them", type: "boolean", category: "community", default: true },
  { key: "feedback.enabled", label: "Feedback form", hint: "Feedback form in the shared support entry point and footer modal", type: "boolean", category: "community", default: true },
  { key: "feedback.guestEmail", label: "Ask guests for email", hint: "Guests may leave an email so we can reply", type: "boolean", category: "community", default: true },
  { key: "contentReports.enabled", label: "Content flagging", hint: "'Report' buttons on products, prices, comments and shops", type: "boolean", category: "community", default: true },
  // intake
  { key: "intake.publicSourceForm", label: "Public source submissions", hint: "'Submit a website' form for the public", type: "boolean", category: "intake", default: true },
  { key: "intake.autoApproveShops", label: "Auto-activate approved shops", hint: "Approved submissions start syncing immediately", type: "boolean", category: "intake", default: false },
  { key: "intake.guestAccounts", label: "Auto-create accounts on guest submit", hint: "Guest submissions create an account and sign the user in", type: "boolean", category: "intake", default: true },
  // display
  { key: "display.historyDays", label: "History chart default (days)", type: "number", category: "display", default: 30 },
  { key: "display.rowsPerPage", label: "Product rows per page", type: "number", category: "display", default: 24 },
  { key: "display.unitPrices", label: "Show per kg / per L unit prices", hint: "Normalizes pack sizes so different sizes can be compared by true value", type: "boolean", category: "display", default: true },
];

export type SiteConfigMap = Record<string, ConfigValue>;

export async function getSiteConfig(): Promise<SiteConfigMap> {
  const map: SiteConfigMap = {};
  for (const def of CONFIG_DEFS) map[def.key] = def.default;
  try {
    const rows = await db.siteConfig.findMany();
    for (const row of rows) {
      const def = CONFIG_DEFS.find((d) => d.key === row.key);
      if (!def) continue;
      if (def.type === "boolean") map[row.key] = row.value === "true";
      else if (def.type === "number") map[row.key] = Number(row.value);
      else map[row.key] = row.value;
    }
  } catch {
    // DB not ready — fall back to defaults
  }
  return map;
}

export async function setConfigValue(key: string, value: ConfigValue): Promise<void> {
  const def = CONFIG_DEFS.find((d) => d.key === key);
  if (!def) throw new Error(`Unknown config key: ${key}`);
  await db.siteConfig.upsert({
    where: { key },
    update: { value: String(value), updatedAt: new Date() },
    create: {
      key,
      value: String(value),
      type: def.type,
      category: def.category,
      label: def.label,
      hint: def.hint,
    },
  });
}

export async function seedConfigIfEmpty(): Promise<void> {
  const count = await db.siteConfig.count();
  if (count > 0) return;
  for (const def of CONFIG_DEFS) {
    await db.siteConfig.create({
      data: {
        key: def.key,
        value: String(def.default),
        type: def.type,
        category: def.category,
        label: def.label,
        hint: def.hint,
      },
    });
  }
}
