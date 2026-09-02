import Link from "next/link";
import type { Metadata } from "next";
import { WifiOff, RefreshCw } from "lucide-react";
import { BrandMark } from "@/components/site/brand-mark";

export const metadata: Metadata = { title: "Offline — PriceLens" };

export default function OfflinePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center">
      <BrandMark className="size-16 rounded-2xl shadow-sm" />
      <div>
        <h1 className="flex items-center justify-center gap-2 text-xl font-bold tracking-tight">
          <WifiOff className="size-5 text-muted-foreground" /> You&apos;re offline
        </h1>
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
          Prices you viewed recently are still available — open them from your history. Reconnect to refresh
          today&apos;s snapshots from every shop we track.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <a href="/" className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
          <RefreshCw className="size-4" /> Try again
        </a>
        <Link href="/bd/products" className="flex items-center gap-1.5 rounded-full border bg-card px-4 py-2 text-sm font-semibold hover:bg-accent">
          Cached products
        </Link>
      </div>
      <p className="text-[11px] text-muted-foreground">
        PriceLens keeps the last-seen prices on your device for moments exactly like this.
      </p>
    </div>
  );
}
