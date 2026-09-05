import {
  Boxes, Building2, Factory, PackageSearch, Snowflake, Store, Truck, Users, Warehouse, Wrench, Wheat,
} from "lucide-react";
import { IconRail } from "@/components/site/icon-rail";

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
    <div data-page-tabs className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
      <div className="pl-scroll min-w-0 overflow-x-auto pb-1">
        <IconRail
          items={marketplaceSections.map(({ value, label, icon: Icon }) => ({ value, label, icon: <Icon className="size-4 shrink-0" aria-hidden />, href: `/${countrySlug}/marketplace/${value}` }))}
          active={active}
          label="Marketplace sections"
        />
      </div>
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
  active: "providers" | "people" | "shops" | "manufacturers" | "distributors" | "wholesale" | "cold-storage" | "transport";
  action?: React.ReactNode;
}) {
  const sections = [
    { value: "providers", label: "Providers", href: `/${countrySlug}/community`, icon: Boxes },
    { value: "people", label: "People", href: `/${countrySlug}/community/people`, icon: Users },
    { value: "shops", label: "Shops", href: `/${countrySlug}/community/shops`, icon: Store },
    { value: "manufacturers", label: "Manufacturers", href: `/${countrySlug}/community/manufacturers`, icon: Factory },
    { value: "distributors", label: "Distributors", href: `/${countrySlug}/community/distributors`, icon: Building2 },
    { value: "wholesale", label: "Wholesale & farms", href: `/${countrySlug}/community/wholesale`, icon: Warehouse },
    { value: "cold-storage", label: "Cold storage", href: `/${countrySlug}/community/cold-storage`, icon: Snowflake },
    { value: "transport", label: "Transport", href: `/${countrySlug}/community/transport`, icon: Truck },
  ];

  return (
    <div data-page-tabs className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
      <div className="pl-scroll min-w-0 overflow-x-auto pb-1">
        <IconRail items={sections.map(({ icon: Icon, ...item }) => ({ ...item, icon: <Icon className="size-4 shrink-0" aria-hidden /> }))} active={active} label="Community sections" />
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
