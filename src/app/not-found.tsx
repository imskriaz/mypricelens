import Link from "next/link";
import { Compass } from "lucide-react";
import { SiteFrame } from "@/components/site/site-frame";
import { CountryFlag } from "@/components/site/country-flag";

export default function NotFound() {
  return (
    <SiteFrame publicOnly>
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 py-10 text-center">
      <Compass className="size-10 text-muted-foreground" />
      <h1 className="text-xl font-bold">Page not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        This country or product doesn&apos;t exist (or isn&apos;t active). Try the Bangladesh hub — or pick another
        country from the header switcher.
      </p>
      <div className="flex gap-2">
        <Link href="/bd" className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          <CountryFlag code="BD" slug="bd" /> Bangladesh
        </Link>
        <Link href="/in" className="rounded-full border bg-card px-4 py-2 text-sm font-semibold hover:bg-accent">
          <CountryFlag code="IN" slug="in" /> India
        </Link>
        <Link href="/pk" className="rounded-full border bg-card px-4 py-2 text-sm font-semibold hover:bg-accent">
          <CountryFlag code="PK" slug="pk" /> Pakistan
        </Link>
      </div>
    </div>
    </SiteFrame>
  );
}
