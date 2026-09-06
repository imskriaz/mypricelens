"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, RefreshCw, Inbox, Store, Package, Settings2, Users,
  MessageSquareHeart, Shapes, LifeBuoy, Megaphone, Newspaper,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AdminAiAssistant } from "@/components/admin/admin-ai-assistant";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/support", label: "Support", icon: LifeBuoy },
  { href: "/admin/sync", label: "Price updates", icon: RefreshCw },
  { href: "/admin/sources", label: "Sources", icon: Inbox },
  { href: "/admin/providers", label: "Providers & shops", icon: Store },
  { href: "/admin/products", label: "Products", icon: Package },
  { href: "/admin/ads", label: "Ads", icon: Megaphone },
  { href: "/admin/feedback", label: "Feedback", icon: MessageSquareHeart },
  { href: "/admin/content", label: "Content & social", icon: Newspaper },
  { href: "/admin/config", label: "Settings", icon: Settings2 },
  { href: "/admin/users", label: "Users", icon: Users },
];

export function AdminShell({
  children,
  badges = {},
}: {
  children: React.ReactNode;
  badges?: Record<string, number>;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-w-0 flex-col rounded-xl border bg-muted/30">
      {/* mobile nav */}
      <nav className="flex gap-1 overflow-x-auto border-b bg-background px-3 py-1.5 lg:hidden" aria-label="Admin mobile">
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

      <div className="flex flex-1">
        {/* sidebar — fixed while the content scrolls */}
        <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-52 shrink-0 overflow-y-auto border-r bg-background p-3 lg:block">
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

        <div className="min-w-0 flex-1 p-4 sm:p-6"><div className="mb-3 flex justify-end"><AdminAiAssistant /></div>{children}</div>
      </div>
    </div>
  );
}
