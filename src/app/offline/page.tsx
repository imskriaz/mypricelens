import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { BrandMark } from "@/components/site/brand-mark";
import { OfflineSnapshot, RetryOnlineLink } from "@/components/site/offline-snapshot";
import { SiteFrame } from "@/components/site/site-frame";

export const metadata: Metadata = { title: "Offline — MyPriceLens" };

export default function OfflinePage() {
  return (
    <SiteFrame publicOnly><div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 py-8 text-center">
      <BrandMark className="size-16 rounded-2xl shadow-sm" />
      <div>
        <h1 className="flex items-center justify-center gap-2 text-xl font-bold tracking-tight">
          <WifiOff className="size-5 text-muted-foreground" /> You&apos;re offline
        </h1>
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
          Browse prices saved on this device. Reconnect to see the latest updates. Your account details are not saved for offline use.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <RetryOnlineLink />
      </div>
      <OfflineSnapshot />
    </div></SiteFrame>
  );
}
