// Website-level configuration with typed defaults + DB overrides (see /admin/config)
import { db } from "./db";
import { isLocalAccountEmail } from "./local-account";
import { cache, invalidateCachePrefix } from "./cache";

export type ConfigValue = string | number | boolean;

export type ConfigDef = {
  key: string;
  label: string;
  hint?: string;
  type: "string" | "number" | "boolean";
  category: "general" | "email" | "sync" | "community" | "intake" | "display";
  default: ConfigValue;
  /** Secret values are accepted server-side but never serialized to a client. */
  secret?: boolean;
};

export const REDACTED_CONFIG_VALUE = "__PRICE_LENS_SECRET_CONFIGURED__";

// Public RSS search feeds keep the default installation useful without
// coupling the app to a single publisher. Harvested rows retain each item's
// publisher URL and feed source for attribution and auditability.
export const DEFAULT_ARTICLE_FEEDS = [
  { country: "bd", name: "Bangladesh market news", url: "https://news.google.com/rss/search?q=Bangladesh+food+prices+market&hl=en-BD&gl=BD&ceid=BD:en" },
  { country: "in", name: "India market news", url: "https://news.google.com/rss/search?q=India+food+prices+market&hl=en-IN&gl=IN&ceid=IN:en" },
  { country: "pk", name: "Pakistan market news", url: "https://news.google.com/rss/search?q=Pakistan+food+prices+market&hl=en-PK&gl=PK&ceid=PK:en" },
] as const;

export const CONFIG_DEFS: ConfigDef[] = [
  // general
  { key: "site.name", label: "Site name", type: "string", category: "general", default: "MyPriceLens" },
  { key: "site.tagline", label: "Tagline", type: "string", category: "general", default: "Market intelligence and marketplace across providers" },
  { key: "site.defaultCountry", label: "Default country slug", type: "string", category: "general", default: "bd" },
  { key: "site.maintenance", label: "Maintenance mode", hint: "Shows a banner on public pages", type: "boolean", category: "general", default: false },
  // authentication
  { key: "auth.otpDevDisplay", label: "Show OTP code on screen (development only)", hint: "Local development can show sign-in codes when delivery is unavailable. Production never exposes codes.", type: "boolean", category: "general", default: true },
  { key: "sms.httpUrl", label: "SMS HTTP endpoint", hint: "HTTPS adapter accepting POST JSON {to, body}; 2xx means accepted. HTTP is allowed only for loopback testing.", type: "string", category: "general", default: "" },
  { key: "sms.httpToken", label: "SMS bearer token", hint: "Server-only authorization for the SMS adapter. Leave unchanged to keep the configured token.", type: "string", category: "general", default: "", secret: true },
  // outbound email
  { key: "email.transport", label: "Email transport", hint: "auto uses configured SMTP first, then the EMAIL_API_* environment provider. Choose smtp or http to require one transport.", type: "string", category: "email", default: "auto" },
  { key: "email.from", label: "From address", hint: "Required for SMTP, for example MyPriceLens <no-reply@example.com>.", type: "string", category: "email", default: "" },
  { key: "email.smtpHost", label: "SMTP host", hint: "Mail server hostname. Leave blank until SMTP is ready.", type: "string", category: "email", default: "" },
  { key: "email.smtpPort", label: "SMTP port", hint: "Usually 587 for STARTTLS or 465 for implicit TLS.", type: "number", category: "email", default: 587 },
  { key: "email.smtpSecure", label: "Use implicit TLS", hint: "Enable for port 465. Port 587 upgrades with STARTTLS when the server offers it.", type: "boolean", category: "email", default: false },
  { key: "email.smtpUser", label: "SMTP username", hint: "Optional for trusted local relays; username and password must otherwise both be set.", type: "string", category: "email", default: "" },
  { key: "email.smtpPassword", label: "SMTP password", hint: "Stored server-side. Leave the field unchanged or blank to keep the current password.", type: "string", category: "email", default: "", secret: true },
  { key: "email.smtpReplyTo", label: "Reply-to address", hint: "Optional address for replies to outbound messages.", type: "string", category: "email", default: "" },
  // sync
  { key: "sync.defaultIntervalHours", label: "Default sync interval (hours)", type: "number", category: "sync", default: 24 },
  { key: "sync.maxRunsPerShopPerDay", label: "Max manual syncs per shop / day", type: "number", category: "sync", default: 4 },
  { key: "sync.adapterMode", label: "Global adapter mode", hint: "Fallback when a shop has no override: live. Simulation must be enabled explicitly for fixture runs.", type: "string", category: "sync", default: "live" },
  { key: "sync.liveFetchTimeoutMs", label: "Live fetch timeout (ms)", type: "number", category: "sync", default: 8000 },
  { key: "sync.priceTolerancePct", label: "Price jump alert threshold (%)", hint: "Jumps beyond this are flagged as warnings in sync logs", type: "number", category: "sync", default: 25 },
  { key: "sync.imageValidationEnabled", label: "Validate fetched image URLs", hint: "Load-check provider image URLs at sync time (URL-only storage, never mirrored)", type: "boolean", category: "sync", default: true },
  { key: "sync.imageCheckPerRun", label: "Image URL checks per sync run", hint: "Network checks are capped so syncs stay fast; verdicts are cached 24h per URL", type: "number", category: "sync", default: 8 },
  // community
  { key: "chat.enabled", label: "Market assistant (chat bubble)", hint: "Grounded helper that uses published catalog data and an optional configured AI model", type: "boolean", category: "community", default: true },
  { key: "support.ticketsEnabled", label: "Support tickets", hint: "Guest-capable support form and human ticket queue in the admin console", type: "boolean", category: "community", default: true },
  { key: "support.ticketEmailNotifications", label: "Ticket email notifications", hint: "Email the requester when a ticket is opened and when staff replies (see the Emails outbox)", type: "boolean", category: "community", default: true },
  { key: "community.reportsEnabled", label: "Community price reports", hint: "Let users report prices on product pages", type: "boolean", category: "community", default: true },
  { key: "community.requireLogin", label: "Require login to report", hint: "When off, guests can report with name/email/phone (account auto-created)", type: "boolean", category: "community", default: false },
  { key: "community.consensusWindowDays", label: "Consensus window (days)", hint: "Only reports inside this window count toward the most-frequent base price", type: "number", category: "community", default: 30 },
  { key: "community.userProductsEnabled", label: "User product listings", hint: "Let users add products to the catalog themselves", type: "boolean", category: "community", default: true },
  { key: "community.commentsEnabled", label: "Product comments", hint: "Community discussion under each product", type: "boolean", category: "community", default: true },
  { key: "articles.autoHarvestEnabled", label: "Auto-collected articles", hint: "Fetch configured public RSS/Atom feeds into the Articles activity tab", type: "boolean", category: "community", default: true },
  { key: "articles.feedSources", label: "Article feed sources", hint: "JSON array of {country,name,url,homepageUrl?,intervalHours?}; feed URLs must be public HTTP(S)", type: "string", category: "community", default: JSON.stringify(DEFAULT_ARTICLE_FEEDS) },
  { key: "community.categoriesEnabled", label: "Community categories", hint: "Let users expand the category list when submitting products/sites", type: "boolean", category: "community", default: true },
  { key: "community.categoryModeration", label: "New categories need review", hint: "Community-added categories start PENDING until an admin approves them", type: "boolean", category: "community", default: true },
  { key: "feedback.enabled", label: "Feedback form", hint: "Feedback form in the shared support entry point and footer modal", type: "boolean", category: "community", default: true },
  { key: "feedback.guestEmail", label: "Ask guests for email", hint: "Guests may leave an email so we can reply", type: "boolean", category: "community", default: true },
  { key: "contentReports.enabled", label: "Content flagging", hint: "'Report' buttons on products, prices, comments and shops", type: "boolean", category: "community", default: true },
  // intake
  { key: "intake.publicSourceForm", label: "Public source submissions", hint: "'Submit a website' form for the public", type: "boolean", category: "intake", default: true },
  { key: "intake.autoApproveShops", label: "Auto-activate approved shops", hint: "Activation does not enable sync; a reviewed live mapping is still required", type: "boolean", category: "intake", default: false },
  { key: "intake.guestAccounts", label: "Auto-create accounts on guest submit", hint: "Guest submissions create an account and sign the user in", type: "boolean", category: "intake", default: true },
  // display
  { key: "display.historyDays", label: "History chart default (days)", type: "number", category: "display", default: 30 },
  { key: "display.rowsPerPage", label: "Product rows per page", type: "number", category: "display", default: 24 },
  { key: "display.unitPrices", label: "Show per kg / per L unit prices", hint: "Normalizes pack sizes so different sizes can be compared by true value", type: "boolean", category: "display", default: true },
];

export type SiteConfigMap = Record<string, ConfigValue>;

export function isOtpDevDisplayEnabled(
  config: SiteConfigMap,
  environment = process.env.NODE_ENV,
  email?: unknown,
): boolean {
  return environment !== "production"
    && config["auth.otpDevDisplay"] === true
    && isLocalAccountEmail(email);
}

export function redactSecretConfig(config: SiteConfigMap): SiteConfigMap {
  const safe = { ...config };
  for (const def of CONFIG_DEFS) {
    if (!def.secret) continue;
    safe[def.key] = String(config[def.key] ?? "").length > 0 ? REDACTED_CONFIG_VALUE : "";
  }
  return safe;
}

export async function getSiteConfig(): Promise<SiteConfigMap> {
  try {
    // Callers receive their own map; failed DB reads must not cache defaults.
    return { ...await cache("site-config", loadSiteConfig, 30_000) };
  } catch {
    return Object.fromEntries(CONFIG_DEFS.map((def) => [def.key, def.default]));
  }
}

async function loadSiteConfig(): Promise<SiteConfigMap> {
  const map: SiteConfigMap = {};
  for (const def of CONFIG_DEFS) map[def.key] = def.default;
  const rows = await db.siteConfig.findMany();
  for (const row of rows) {
    const def = CONFIG_DEFS.find((d) => d.key === row.key);
    if (!def) continue;
    if (def.type === "boolean") map[row.key] = row.value === "true";
    else if (def.type === "number") map[row.key] = Number(row.value);
    else map[row.key] = row.value;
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
  invalidateCachePrefix("site-config");
}

/**
 * Apply values received from the admin UI without allowing a redacted or blank
 * secret field to erase the stored credential.
 */
export async function applyAdminConfigUpdates(
  updates: Record<string, unknown>,
  clearSecrets: string[] = [],
): Promise<string[]> {
  const operations = new Map<string, ConfigValue>();
  const applied: string[] = [];
  for (const key of clearSecrets) {
    const def = CONFIG_DEFS.find((candidate) => candidate.key === key);
    if (def?.secret) operations.set(key, "");
  }
  for (const [key, value] of Object.entries(updates)) {
    const def = CONFIG_DEFS.find((candidate) => candidate.key === key);
    if (!def) continue;
    if (clearSecrets.includes(key)) continue;

    if (def.secret) {
      const secret = typeof value === "string" ? value : "";
      if (!secret.trim() || secret === REDACTED_CONFIG_VALUE) continue;
      if (secret.length > 1024) throw new Error(`${def.label} is too long`);
      operations.set(key, secret);
    } else if (def.type === "number") {
      const numberValue = Number(value);
      if (!Number.isFinite(numberValue)) throw new Error(`${def.label} must be a number`);
      if (key === "email.smtpPort" && (!Number.isInteger(numberValue) || numberValue < 1 || numberValue > 65535)) {
        throw new Error("SMTP port must be between 1 and 65535");
      }
      operations.set(key, numberValue);
    } else if (def.type === "boolean") {
      const booleanValue = value === true || value === "true";
      operations.set(key, booleanValue);
    } else {
      const stringValue = String(value ?? "").slice(0, 200);
      if (key === "email.transport" && !["auto", "smtp", "http"].includes(stringValue)) {
        throw new Error("Email transport must be auto, smtp, or http");
      }
      operations.set(key, stringValue);
    }
  }
  await db.$transaction(async (tx) => {
    for (const [key, value] of operations) {
      const def = CONFIG_DEFS.find((candidate) => candidate.key === key)!;
      await tx.siteConfig.upsert({
        where: { key },
        update: { value: String(value), updatedAt: new Date() },
        create: { key, value: String(value), type: def.type, category: def.category, label: def.label, hint: def.hint },
      });
      applied.push(key);
    }
  });
  invalidateCachePrefix("site-config");
  return applied;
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
  invalidateCachePrefix("site-config");
}
