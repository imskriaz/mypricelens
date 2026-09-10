import { fetchSessionDocument, renderPublicDocument, type BrowserBootstrapStep } from "./browser";
import { hashItems, normalizeItem } from "./helpers";
import { fetchPublicRequest } from "../scraper";
import type { HarvestedItem, ShopAdapterInput } from "./types";

type FieldSpec = string | string[] | { when: string; equals?: unknown; then: FieldSpec; else?: FieldSpec };
type JsonMap = Record<string, FieldSpec>;
type StockRule = { path?: string; equals?: unknown; gt?: number; gte?: number; allOf?: StockRule[]; anyOf?: StockRule[]; not?: StockRule };
type Pagination = { type: "page" | "offset" | "cursor"; start?: number; step?: number };
type SeedConfig = { url: string; method?: "GET" | "POST"; headers?: Record<string, string>; body?: unknown; itemsPath: string; idPath: string };
export type JsonApiConfig = {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: unknown;
  itemsPath: string;
  fields: JsonMap;
  nextCursorPath?: string;
  completePath?: string;
  variantsPath?: string;
  stock?: StockRule;
  pagination?: Pagination;
  singlePage?: boolean;
  seed?: SeedConfig;
  session?: boolean;
  bootstrapUrl?: string;
  bootstrapSteps?: BrowserBootstrapStep[];
};

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function parseFieldSpec(value: unknown): FieldSpec | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (Array.isArray(value)) {
    const paths = value.filter((entry): entry is string => typeof entry === "string" && Boolean(entry.trim())).map((entry) => entry.trim());
    return paths.length ? paths : undefined;
  }
  const raw = object(value);
  if (typeof raw.when !== "string") return undefined;
  const then = parseFieldSpec(raw.then);
  if (!then) return undefined;
  const otherwise = raw.else == null ? undefined : parseFieldSpec(raw.else);
  return { when: raw.when.trim(), ...(Object.prototype.hasOwnProperty.call(raw, "equals") ? { equals: raw.equals } : {}), then, ...(otherwise ? { else: otherwise } : {}) };
}

function bootstrapSteps(value: unknown): BrowserBootstrapStep[] {
  if (!Array.isArray(value)) return [];
  const steps: BrowserBootstrapStep[] = [];
  for (const entry of value.slice(0, 12)) {
    const step = object(entry);
    if (step.action === "wait" && Number.isFinite(Number(step.milliseconds))) { steps.push({ action: "wait", milliseconds: Number(step.milliseconds) }); continue; }
    if (step.action === "click" && typeof step.selector === "string") { steps.push({ action: "click", selector: step.selector }); continue; }
    if ((step.action === "fill" || step.action === "select") && typeof step.selector === "string" && typeof step.valueFromEnv === "string") { steps.push({ action: step.action, selector: step.selector, valueFromEnv: step.valueFromEnv }); continue; }
    throw new Error("DEFINITION_CONFIG: invalid browser bootstrap step");
  }
  return steps;
}

function seedConfig(value: unknown): SeedConfig | undefined {
  const raw = object(value);
  if (!Object.keys(raw).length) return undefined;
  if (typeof raw.url !== "string" || typeof raw.itemsPath !== "string" || typeof raw.idPath !== "string") throw new Error("DEFINITION_CONFIG: api.seed requires url, itemsPath, and idPath");
  const headers: Record<string, string> = {};
  for (const [key, entry] of Object.entries(object(raw.headers))) if (typeof entry === "string") headers[key] = entry;
  return { url: raw.url, method: raw.method === "POST" ? "POST" : "GET", headers, body: raw.body, itemsPath: raw.itemsPath, idPath: raw.idPath };
}

export function parseJsonApiConfig(value: unknown): JsonApiConfig | null {
  const raw = object(value);
  if (!Object.keys(raw).length) return null;
  const method = raw.method === "POST" ? "POST" : "GET";
  const fields = object(raw.fields);
  if (typeof raw.url !== "string" || !raw.url.trim()) throw new Error("DEFINITION_CONFIG: api.url is required");
  if (typeof raw.itemsPath !== "string" || !raw.itemsPath.trim()) throw new Error("DEFINITION_CONFIG: api.itemsPath is required");
  const mapped: JsonMap = {};
  for (const [key, path] of Object.entries(fields)) {
    const parsed = parseFieldSpec(path);
    if (parsed) mapped[key] = parsed;
  }
  if (!mapped.name || !mapped.price) throw new Error("DEFINITION_CONFIG: api.fields must map name and price");
  const headers: Record<string, string> = {};
  for (const [key, entry] of Object.entries(object(raw.headers))) if (typeof entry === "string") headers[key] = entry;
  return {
    url: raw.url.trim(), method, headers, body: raw.body,
    itemsPath: raw.itemsPath.trim(), fields: mapped,
    nextCursorPath: typeof raw.nextCursorPath === "string" ? raw.nextCursorPath.trim() || undefined : undefined,
    completePath: typeof raw.completePath === "string" ? raw.completePath.trim() || undefined : undefined,
    variantsPath: typeof raw.variantsPath === "string" ? raw.variantsPath.trim() || undefined : undefined,
    stock: Object.keys(object(raw.stock)).length ? object(raw.stock) as StockRule : undefined,
    pagination: ["page", "offset", "cursor"].includes(String(object(raw.pagination).type)) ? {
      type: String(object(raw.pagination).type) as Pagination["type"],
      start: Number.isFinite(Number(object(raw.pagination).start)) ? Number(object(raw.pagination).start) : undefined,
      step: Number.isFinite(Number(object(raw.pagination).step)) ? Number(object(raw.pagination).step) : undefined,
    } : undefined,
    singlePage: raw.singlePage === true,
    seed: seedConfig(raw.seed),
    session: raw.session === true,
    bootstrapUrl: typeof raw.bootstrapUrl === "string" ? raw.bootstrapUrl.trim() || undefined : undefined,
    bootstrapSteps: bootstrapSteps(raw.bootstrapSteps),
  };
}

function pathParts(path: string): string[] {
  return path.trim().replace(/^\$\.?/, "").replace(/\[['"]([^'"]+)['"]\]/g, ".$1").replace(/\[(\d+|\*)\]/g, ".$1").split(".").filter(Boolean);
}

export function jsonPathValues(value: unknown, path: string): unknown[] {
  let values = [value];
  for (const part of pathParts(path)) {
    values = values.flatMap((entry) => {
      if (part === "*") return Array.isArray(entry) ? entry : Object.values(object(entry));
      if (Array.isArray(entry) && /^\d+$/.test(part)) return Number(part) < entry.length ? [entry[Number(part)]] : [];
      const row = object(entry);
      return Object.prototype.hasOwnProperty.call(row, part) ? [row[part]] : [];
    });
  }
  return values;
}

function first(value: unknown, path: string | string[]): unknown {
  for (const candidate of Array.isArray(path) ? path : [path]) {
    const found = jsonPathValues(value, candidate).find((entry) => entry != null && String(entry).trim() !== "");
    if (found != null) return found;
  }
  return undefined;
}

function scalar(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return scalar(value[0]);
  const row = object(value);
  return scalar(row.url ?? row.src ?? row.value ?? row.name ?? "");
}

function fieldValue(row: unknown, spec: FieldSpec, field?: string): string {
  if (typeof spec === "object" && !Array.isArray(spec)) {
    const observed = first(row, spec.when);
    const selected = Object.prototype.hasOwnProperty.call(spec, "equals")
      ? String(observed).toLowerCase() === String(spec.equals).toLowerCase() ? spec.then : spec.else
      : bool(observed) ? spec.then : spec.else;
    return selected ? fieldValue(row, selected, field) : "";
  }
  if (field === "barcode") {
    const values = (Array.isArray(spec) ? spec : [spec]).flatMap((path) => jsonPathValues(row, path));
    const barcode = values.flatMap((value) => Array.isArray(value) ? value : [value]).map(String).flatMap((value) => value.match(/(?:barcode|ean|gtin)[_ :#-]*([0-9]{6,20})/i)?.[1] ? [value.match(/(?:barcode|ean|gtin)[_ :#-]*([0-9]{6,20})/i)![1]] : []).find(Boolean);
    if (barcode) return barcode;
  }
  for (const candidate of Array.isArray(spec) ? spec : [spec]) {
    if (candidate.startsWith("template:") || candidate.startsWith("template-url:")) {
      const urlMode = candidate.startsWith("template-url:");
      const source = candidate.slice(urlMode ? 13 : 9);
      const rendered = source.replace(/\{([^{}]+)\}/g, (_, path: string) => {
        const value = scalar(first(row, path));
        return urlMode ? encodeURIComponent(value) : value;
      }).trim();
      if (rendered) return rendered;
      continue;
    }
    const value = scalar(first(row, candidate));
    if (value) return value;
  }
  return "";
}

type TemplateValues = { itemLocator?: string; matchKey?: string; sourceUrl?: string; seed?: unknown };

function cursorNumber(input: ShopAdapterInput, api: JsonApiConfig): number {
  const start = api.pagination?.start ?? (api.pagination?.type === "page" ? 1 : 0);
  return Number.isFinite(Number(input.cursor)) && String(input.cursor ?? "") !== "" ? Number(input.cursor) : start;
}

function template(value: string, input: ShopAdapterInput, values: TemplateValues = {}, api?: JsonApiConfig, encode = true): string {
  const numericCursor = api ? cursorNumber(input, api) : Number(input.cursor ?? 0) || 0;
  const safe = (entry: unknown) => encode ? encodeURIComponent(String(entry ?? "")) : String(entry ?? "");
  return value
    .replaceAll("{cursor}", safe(input.cursor ?? ""))
    .replaceAll("{limit}", safe(input.maxItems))
    .replaceAll("{offset}", safe(numericCursor))
    .replaceAll("{page}", safe(numericCursor))
    .replaceAll("{itemLocator}", safe(values.itemLocator ?? ""))
    .replaceAll("{matchKey}", safe(values.matchKey ?? ""))
    .replaceAll("{sourceUrl}", safe(values.sourceUrl ?? ""))
    .replace(/\{seed\.([^{}]+)\}/g, (_, path: string) => safe(first(values.seed, path)));
}

function templateBody(value: unknown, input: ShopAdapterInput, values: TemplateValues, api: JsonApiConfig): unknown {
  if (typeof value === "string") return template(value, input, values, api, false);
  if (Array.isArray(value)) return value.map((entry) => templateBody(entry, input, values, api));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, entry]) => [key, templateBody(entry, input, values, api)]));
  return value;
}

function boundedRawMeta(row: unknown): Record<string, unknown> {
  if (!row || typeof row !== "object" || Array.isArray(row)) return {};
  const entries = Object.entries(row as Record<string, unknown>).slice(0, 32).map(([key, value]) => {
    if (typeof value === "string") return [key, value.slice(0, 1_000)];
    if (typeof value === "number" || typeof value === "boolean" || value == null) return [key, value];
    return [key, JSON.stringify(value).slice(0, 2_000)];
  });
  return Object.fromEntries(entries);
}

function bool(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value > 0;
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return null;
  if (/^(?:true|yes|y|1|in[_ -]?stock|available|active)$/i.test(text)) return true;
  if (/^(?:false|no|n|0|out[_ -]?of[_ -]?stock|unavailable|sold[_ -]?out|inactive)$/i.test(text)) return false;
  return null;
}

function stockRule(row: unknown, rule: StockRule): boolean | null {
  if (Array.isArray(rule.allOf)) {
    const values = rule.allOf.map((entry) => stockRule(row, entry));
    return values.some((entry) => entry == null) ? null : values.every(Boolean);
  }
  if (Array.isArray(rule.anyOf)) {
    const values = rule.anyOf.map((entry) => stockRule(row, entry));
    return values.some(Boolean) ? true : values.some((entry) => entry == null) ? null : false;
  }
  if (rule.not) { const value = stockRule(row, rule.not); return value == null ? null : !value; }
  if (!rule.path) return null;
  const value = first(row, rule.path);
  if (Object.prototype.hasOwnProperty.call(rule, "equals")) return String(value).toLowerCase() === String(rule.equals).toLowerCase();
  const numeric = Number(value);
  if (rule.gt != null) return Number.isFinite(numeric) ? numeric > rule.gt : null;
  if (rule.gte != null) return Number.isFinite(numeric) ? numeric >= rule.gte : null;
  return bool(value);
}

export async function harvestConfiguredApi(api: JsonApiConfig, input: ShopAdapterInput, hosts: string[], values: TemplateValues = {}) {
  let seedCount = 0;
  let seedIndex: number | null = null;
  if (api.seed) {
    const seedUrl = template(api.seed.url, input, values, api);
    const seedBodyValue = api.seed.method === "POST" ? templateBody(api.seed.body ?? {}, input, values, api) : undefined;
    const seedBody = seedBodyValue == null ? undefined : typeof seedBodyValue === "string" ? seedBodyValue : JSON.stringify(seedBodyValue);
    const seedResponse = await fetchPublicRequest(seedUrl, { method: api.seed.method, headers: api.seed.headers, body: seedBody, timeoutMs: input.timeoutMs });
    const seedPayload = JSON.parse(seedResponse.text) as unknown;
    const seeds = jsonPathValues(seedPayload, api.seed.itemsPath).flatMap((entry) => Array.isArray(entry) ? entry : [entry]).filter((entry) => first(entry, api.seed!.idPath) != null);
    seedCount = seeds.length;
    seedIndex = Math.max(0, Number(input.cursor ?? 0) || 0);
    if (!seeds[seedIndex]) throw new Error(seedCount ? "CATALOG_CURSOR: seed index is outside the provider catalog" : "EMPTY_CATALOG: configured seed endpoint returned no catalog partitions");
    values = { ...values, seed: seeds[seedIndex] };
  }
  const url = template(api.url, input, values, api);
  const parsedUrl = new URL(url);
  if (!hosts.some((host) => parsedUrl.hostname.toLowerCase() === host || parsedUrl.hostname.toLowerCase().endsWith(`.${host}`))) {
    throw new Error("DEFINITION_CONFIG: api.url host is outside hosts allowlist");
  }
  const method = api.method ?? "GET";
  const bodyValue = method === "POST" ? templateBody(api.body ?? {}, input, values, api) : undefined;
  const body = bodyValue == null ? undefined : typeof bodyValue === "string" ? bodyValue : JSON.stringify(bodyValue);
  const sessionKey = input.id ?? input.key;
  if (api.session && api.bootstrapUrl) {
    const bootstrap = template(api.bootstrapUrl, input, values, api);
    await renderPublicDocument(bootstrap, input.timeoutMs, { sessionKey, discoverApi: true, allowedHosts: hosts, bootstrapSteps: api.bootstrapSteps });
  }
  const response = api.session
    ? await fetchSessionDocument(url, sessionKey, input.timeoutMs, { method, headers: api.headers, body, allowedHosts: hosts })
    : await fetchPublicRequest(url, { method, headers: api.headers, body, timeoutMs: input.timeoutMs });
  const payload = JSON.parse(response.text) as unknown;
  const baseRows = jsonPathValues(payload, api.itemsPath).flatMap((entry) => Array.isArray(entry) ? entry : [entry]);
  const rows = api.variantsPath ? baseRows.flatMap((parent) => jsonPathValues(parent, api.variantsPath!).flatMap((entry) => Array.isArray(entry) ? entry : [entry]).map((variant) => ({ ...object(parent), __variant: variant }))) : baseRows;
  const items = rows.flatMap((row) => {
    const mapped = Object.fromEntries(Object.entries(api.fields).map(([field, path]) => {
      const value = fieldValue(row, path, field);
      return [field, field === "unit" && /^default title$/i.test(value.trim()) ? "" : value];
    }));
    const item = normalizeItem(mapped, response.url);
    if (!item) return [];
    const stockField = api.fields.inStock ?? api.fields.availability;
    const explicitStock = api.stock ? stockRule(row, api.stock) : bool(stockField ? fieldValue(row, stockField) : undefined);
    const normalized: HarvestedItem = {
      ...item,
      ...(explicitStock == null ? {} : { inStock: explicitStock }),
      sourceKind: "API_ENDPOINT",
      locatorType: "JSON_PATH",
      itemLocator: item.sku || item.barcode || item.matchKey,
      rawMeta: { transport: "provider-api", record: boundedRawMeta(row) },
    };
    return [normalized];
  }).slice(0, input.maxItems);
  if (!items.length && !input.cursor) throw new Error("EMPTY_CATALOG: configured API returned no valid products");
  const nextValue = api.nextCursorPath ? first(payload, api.nextCursorPath) : undefined;
  if (api.nextCursorPath && input.cursor != null && nextValue != null && String(nextValue) === String(input.cursor)) {
    throw new Error("CATALOG_CURSOR: provider returned the same continuation cursor; stopping to prevent an infinite crawl");
  }
  const current = cursorNumber(input, api);
  if (api.pagination?.type === "page" && nextValue != null && String(nextValue) !== "") {
    const numericNext = Number(nextValue);
    if (Number.isFinite(numericNext) && numericNext <= current) {
      throw new Error(`CATALOG_CURSOR: provider returned non-forward page cursor ${numericNext} after ${current}`);
    }
  }
  const completeValue = api.completePath ? bool(first(payload, api.completePath)) : null;
  const complete = seedIndex != null
    ? seedIndex + 1 >= seedCount
    : api.singlePage
      ? true
      : completeValue ?? (api.nextCursorPath ? nextValue == null || String(nextValue) === "" : baseRows.length < input.maxItems);
  const fallbackNext = api.pagination?.type === "page" ? current + (api.pagination.step ?? 1) : current + rows.length;
  const nextCursor = complete ? null : seedIndex != null ? String(seedIndex + 1) : nextValue != null ? String(nextValue) : String(fallbackNext);
  return {
    items,
    strategy: "JSON" as const,
    requestedUrl: url,
    finalUrl: response.url,
    responseHash: hashItems(items),
    nextCursor,
    catalogComplete: complete,
    failures: [] as string[],
    metadata: {
      transport: "configured-api", method, session: api.session === true,
      rows: rows.length, harvested: items.length, itemsPath: api.itemsPath,
      cursor: input.cursor ?? null, nextCursor,
      ...(seedIndex == null ? {} : { partition: seedIndex + 1, partitions: seedCount }),
    },
  };
}
