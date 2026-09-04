import Link from "next/link";
import { Boxes, PackageSearch, Users, Wrench, Wheat } from "lucide-react";
import { cn } from "@/lib/utils";

type MarketplaceSection = "products" | "services" | "offers";

const marketplaceSections = [
  { value: "products" as const, label: "Products", icon: PackageSearch },
  { value: "services" as const, label: "Services", icon: Wrench },
  { value: "offers" as const, label: "Offers", icon: Wheat },
];

export function MarketplaceTabs({
  countrySlug,
  active,
  action,
}: {
  countrySlug: string;
  active: MarketplaceSection;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 border-b pb-2">
      <nav className="flex items-center gap-0.5 rounded-full border bg-card p-0.5" aria-label="Marketplace sections">
        {marketplaceSections.map(({ value, label, icon: Icon }) => (
          <Link
            key={value}
            href={`/${countrySlug}/marketplace/${value}`}
            aria-current={active === value ? "page" : undefined}
            title={label}
            className={cn(
              "flex size-9 items-center justify-center rounded-full text-[12px] font-semibold transition-colors sm:size-auto sm:min-h-9 sm:gap-1.5 sm:px-3",
              active === value
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <Icon className="size-4" />
            <span className="sr-only sm:not-sr-only">{label}</span>
          </Link>
        ))}
      </nav>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function CommunityTabs({
  countrySlug,
  active,
  action,
}: {
  countrySlug: string;
  active: "providers" | "people";
  action?: React.ReactNode;
}) {
  const sections = [
    { value: "providers" as const, label: "Providers", href: `/${countrySlug}/community/shops`, icon: Boxes },
    { value: "people" as const, label: "People", href: `/${countrySlug}/community/people`, icon: Users },
  ];

  return (
    <div className="flex items-center justify-between gap-2 border-b pb-2">
      <nav className="flex items-center gap-0.5 rounded-full border bg-card p-0.5" aria-label="Community sections">
        {sections.map(({ value, label, href, icon: Icon }) => (
          <Link
            key={value}
            href={href}
            aria-current={active === value ? "page" : undefined}
            title={label}
            className={cn(
              "flex min-h-9 items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors",
              active === value
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <Icon className="size-4" />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
