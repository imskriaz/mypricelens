type HarvestMetadataDisclosureProps = {
  metadata: string | null;
  brand?: string | null;
  imageUrl?: string | null;
  inStock?: boolean | null;
};

function parseMetadata(raw: string | null): Array<[string, unknown]> {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.entries(value as Record<string, unknown>);
    }
    return [["Raw value", value]];
  } catch {
    // A bounded worker payload can be truncated before persistence. Retain the
    // evidence for review instead of hiding the malformed tail.
    return [["Raw value", raw]];
  }
}

function labelFor(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

function valueFor(value: unknown): string {
  if (value === null) return "Not provided";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "string") return value || "Not provided";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function HarvestMetadataDisclosure({ metadata, brand, imageUrl, inStock }: HarvestMetadataDisclosureProps) {
  const parsed = parseMetadata(metadata);
  const knownEntries: Array<[string, unknown]> = [
    ...(brand ? [["Brand", brand] as [string, unknown]] : []),
    ...(typeof inStock === "boolean" ? [["In stock", inStock] as [string, unknown]] : []),
    ...(imageUrl ? [["Image URL", imageUrl] as [string, unknown]] : []),
  ];
  const knownKeys = new Set(knownEntries.map(([key]) => key.toLowerCase().replaceAll(" ", "")));
  const entries = [
    ...knownEntries,
    ...parsed.filter(([key]) => !knownKeys.has(key.toLowerCase().replace(/[_-]+/g, ""))),
  ];

  if (!entries.length) return null;

  return (
    <details className="group mt-2 rounded-md border bg-muted/20 text-[11px]">
      <summary className="cursor-pointer select-none rounded-md px-2 py-1.5 font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Harvested metadata · {entries.length} {entries.length === 1 ? "field" : "fields"}
      </summary>
      <dl className="grid max-h-56 gap-x-3 gap-y-2 overflow-auto border-t px-2 py-2 sm:grid-cols-[minmax(7rem,10rem)_minmax(0,1fr)]">
        {entries.map(([key, value], index) => (
          <div key={`${key}-${index}`} className="contents">
            <dt className="font-medium text-muted-foreground">{labelFor(key)}</dt>
            <dd className="min-w-0 whitespace-pre-wrap break-words font-mono text-[10px] text-foreground">{valueFor(value)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
