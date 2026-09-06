export type KnownListingTarget = {
  matchKey: string;
  name: string;
  slug: string;
  unit: string;
  url: string | null;
  sources: Array<{
    url: string;
    kind: string;
    locatorType: string | null;
    itemLocator: string | null;
    fieldMap: string | null;
    isPrimary: boolean;
  }>;
};

export type HarvestedItem = {
  matchKey: string;
  shopProductName: string;
  url?: string;
  price: number;
  inStock: boolean;
  imageUrl?: string;
  unit?: string;
  brand?: string;
  sourceKind?: "DETAIL_PAGE" | "LIST_PAGE" | "CATEGORY_PAGE" | "API_ENDPOINT";
  locatorType?: "CSS" | "TEXT" | "JSON_PATH" | "PRODUCT_ID" | "URL_PATTERN";
  itemLocator?: string;
};

export type ShopAdapterInput = {
  id?: string;
  key: string;
  website: string;
  adapterKey: string;
  adapterConfig: string | null;
  targets: KnownListingTarget[];
  timeoutMs: number;
  maxItems: number;
  /** Active database-owned definition. Drivers may only execute the matching
   * adapter/version and must treat this config as the runtime source of truth. */
  definition?: {
    key: string;
    adapterKey: string;
    version: string;
    strategy: string;
    enabled: boolean;
    config: string;
  };
};

export type ProviderHarvestResult = {
  items: HarvestedItem[];
  strategy: "HTTP" | "JSON" | "BROWSER";
  requestedUrl: string;
  finalUrl?: string;
  responseHash: string;
  adapterVersion: string;
  metadata: Record<string, unknown>;
};

export type HarvestDriver = {
  adapterKey: string;
  version: string;
  harvest(input: ShopAdapterInput): Promise<ProviderHarvestResult>;
};
