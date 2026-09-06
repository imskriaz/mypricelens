"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, RefreshCw, Inbox, Store, Package, Settings2, Users, ExternalLink, LogOut,
  MessageSquareHeart, Shapes, LifeBuoy, Megaphone,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/site/brand-mark";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/support", label: "Support", icon: LifeBuoy },
  { href: "/admin/sync", label: "Price updates", icon: RefreshCw },
  { href: "/admin/sources", label: "Sources", icon: Inbox },
  { href: "/admin/shops", label: "Shops", icon: Store },
  { href: "/admin/products", label: "Products", icon: Package },
  { href: "/admin/ads", label: "Ads", icon: Megaphone },
  { href: "/admin/feedback", label: "Feedback", icon: MessageSquareHeart },
  { href: "/admin/config", label: "Settings", icon: Settings2 },
  { href: "/admin/users", label: "Users", icon: Users },
];

export function AdminShell({
  children,
  adminName,
  scopeLabel = "all countries",
  badges = {},
}: {
  children: React.ReactNode;
  adminName: string;
  scopeLabel?: string;
  badges?: Record<string, number>;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-w-0 flex-col rounded-xl border bg-muted/30">
      {/* top bar */}
      <div className="border-b bg-background">
        <div className="flex h-13 items-center gap-3 px-4 py-2">
          <Link href="/admin" className="flex items-center gap-2 font-bold">
            <BrandMark className="size-7 shrink-0" />
            MyPriceLens <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-primary">admin</span>
          </Link>
          <span className="hidden text-[11px] text-muted-foreground sm:inline">manage {scopeLabel}</span>
          <div className="ml-auto flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="rounded-full text-[13px]">
              <Link href="/bd"><ExternalLink className="mr-1 size-3.5" /> View site</Link>
            </Button>
            <span className="hidden items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs font-medium sm:flex">
              <span className="flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                {adminName.slice(0, 1).toUpperCase()}
              </span>
              {adminName}
            </span>
            <form action="/api/auth/logout" method="post">
              <button className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Sign out">
                <LogOut className="size-4" />
              </button>
            </form>
          </div>
        </div>
        {/* mobile nav */}
        <nav className="flex gap-1 overflow-x-auto border-t px-3 py-1.5 lg:hidden" aria-label="Admin mobile">
          {NAV.map((n) => {
            const active = n.exact ? pathname === n.href : pathname.startsWith(n.href);
            const badge = badges[n.href] ?? 0;
            return (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium",
                  active ? "bg-primary text-primary-foreground" : "bg-card hover:bg-accent"
                )}
              >
                <n.icon className="size-3.5" /> {n.label}
                {badge ? <span className="rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">{badge}</span> : null}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-1">
        {/* sidebar — fixed while the content scrolls */}
        <aside className="sticky top-[76px] hidden h-[calc(100vh-76px)] w-52 shrink-0 overflow-y-auto border-r bg-background p-3 lg:block">
          <nav className="space-y-1" aria-label="Admin">
            {NAV.map((n) => {
              const active = n.exact ? pathname === n.href : pathname.startsWith(n.href);
              const badge = badges[n.href] ?? 0;
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
                    active ? "bg-primary/10 text-primary" : "text-foreground/80 hover:bg-accent"
                  )}
                >
                  <n.icon className={cn("size-4", active ? "text-primary" : "text-muted-foreground")} />
                  {n.label}
                  {badge ? (
                    <span className="ml-auto rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{badge}</span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
          <div className="mt-6 rounded-xl border bg-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Price updates</p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Each shop has its own update schedule. Review shop settings before publishing prices. Private tests stay unpublished.
            </p>
          </div>
          <div className="mt-3 rounded-xl border bg-card p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <Shapes className="size-3" /> Data policy
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Shop prices and community reports are shown separately so their sources stay clear.
            </p>
          </div>
        </aside>

        <div className="min-w-0 flex-1 p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
}
