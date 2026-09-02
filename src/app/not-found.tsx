import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <Compass className="size-10 text-muted-foreground" />
      <h1 className="text-xl font-bold">Page not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        This country or product doesn&apos;t exist (or isn&apos;t active). Try the Bangladesh hub — or pick another
        country from the header switcher.
      </p>
      <div className="flex gap-2">
        <Link href="/bd" className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          🇧🇩 Bangladesh
        </Link>
        <Link href="/in" className="rounded-full border bg-card px-4 py-2 text-sm font-semibold hover:bg-accent">
          🇮🇳 India
        </Link>
        <Link href="/pk" className="rounded-full border bg-card px-4 py-2 text-sm font-semibold hover:bg-accent">
          🇵🇰 Pakistan
        </Link>
      </div>
    </div>
  );
}
