"use client";

import { useCallback, useSyncExternalStore } from "react";
import { Check, Plus, ShoppingCart, Minus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

// ---------------------------------------------------------------------------
// Country-level cart — stored in localStorage, NO account needed.
// Switching countries switches carts. Synced across components via a
// storage event + in-page subscribers (useSyncExternalStore).
// ---------------------------------------------------------------------------
const KEY = (country: string) => `pl_cart_${country}`;
const EVENT = "pl-cart-change";

export type CartItem = { slug: string; name: string; emoji: string; unit: string };

const EMPTY: CartItem[] = [];

// getSnapshot must return a STABLE reference (React requirement) — we cache
// the parsed cart per country and only invalidate when a write happens.
let version = 0;
const snapCache = new Map<string, { v: number; items: CartItem[] }>();

function parse(raw: string | null): CartItem[] {
  if (!raw) return EMPTY;
  try {
    const parsed = JSON.parse(raw) as CartItem[];
    return Array.isArray(parsed) ? parsed.slice(0, 60) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function read(country: string): CartItem[] {
  if (typeof window === "undefined") return EMPTY;
  const key = KEY(country);
  const hit = snapCache.get(key);
  if (hit && hit.v === version) return hit.items;
  const items = parse(window.localStorage.getItem(key));
  snapCache.set(key, { v: version, items });
  return items;
}

function write(country: string, items: CartItem[]) {
  try {
    window.localStorage.setItem(KEY(country), JSON.stringify(items.slice(0, 60)));
    version += 1;
    window.dispatchEvent(new CustomEvent(EVENT, { detail: country }));
  } catch { /* storage full / private mode */ }
}

const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener(EVENT, () => {
    version += 1;
    listeners.forEach((l) => l());
  });
  window.addEventListener("storage", (e) => {
    if (e.key && e.key.startsWith("pl_cart_")) {
      version += 1;
      listeners.forEach((l) => l());
    }
  });
}

export function useCart(country: string) {
  const subscribe = useCallback((cb: () => void) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }, []);
  const items = useSyncExternalStore(
    subscribe,
    () => read(country),
    () => EMPTY
  );

  const add = useCallback(
    (item: CartItem) => {
      const cur = read(country);
      if (cur.some((x) => x.slug === item.slug)) return false;
      write(country, [...cur, item]);
      return true;
    },
    [country]
  );

  const remove = useCallback(
    (slug: string) => write(country, read(country).filter((x) => x.slug !== slug)),
    [country]
  );

  const clear = useCallback(() => write(country, []), [country]);

  const has = useCallback((slug: string) => items.some((x) => x.slug === slug), [items]);

  return { items, add, remove, clear, has };
}

// ---------------------------------------------------------------------------
// Add-to-cart button — used on product rows, product pages & quick view
// ---------------------------------------------------------------------------
export function AddToCartButton({
  country,
  item,
  className,
  size = "icon",
  withLabel = false,
}: {
  country: string;
  item: CartItem;
  className?: string;
  size?: "icon" | "sm";
  withLabel?: boolean;
}) {
  const { add, has } = useCart(country);
  const { toast } = useToast();
  const inCart = has(item.slug);

  const onClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (inCart) return;
    if (add(item)) {
      toast({
        title: `${item.name} added to cart`,
        description: "Prices are shown for this country — see the cart for your full basket.",
      });
    }
  };

  if (withLabel) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition-colors",
          inCart
            ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
            : "bg-card hover:bg-accent",
          className
        )}
      >
        {inCart ? <Check className="size-4" /> : <ShoppingCart className="size-4" />}
        {inCart ? "In cart" : "Add to cart"}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={inCart ? `${item.name} is in the cart` : `Add ${item.name} to cart`}
      title={inCart ? "In cart" : "Add to cart"}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-lg transition-colors",
        size === "icon" ? "size-8" : "size-7",
        inCart
          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
        className
      )}
    >
      {inCart ? <Check className={size === "icon" ? "size-4" : "size-3.5"} /> : <Plus className={size === "icon" ? "size-4" : "size-3.5"} />}
    </button>
  );
}

export { ShoppingCart, Minus, X };
