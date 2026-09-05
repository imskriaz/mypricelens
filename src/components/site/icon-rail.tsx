"use client";

import { useState } from "react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type IconRailItem = {
  value: string;
  label: string;
  href: string;
  icon: ReactNode;
  count?: number;
};

export function IconRail({
  items,
  active,
  label,
  className,
}: {
  items: IconRailItem[];
  active: string;
  label: string;
  className?: string;
}) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const visible = revealed ?? active;

  return (
    <nav
      aria-label={label}
      className={cn("pl-scroll flex w-max items-center gap-0.5 rounded-full border bg-card/95 p-1 shadow-sm", className)}
      onMouseLeave={() => setRevealed(null)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setRevealed(null);
      }}
    >
      {items.map(({ value, label: itemLabel, href, icon, count }) => {
        const selected = active === value;
        const expanded = visible === value;
        return (
          <Link
            key={value}
            href={href}
            aria-current={selected ? "page" : undefined}
            aria-label={itemLabel}
            title={itemLabel}
            onMouseEnter={() => setRevealed(value)}
            onFocus={() => setRevealed(value)}
            className={cn(
              "group/rail-item flex min-h-11 items-center justify-center overflow-hidden rounded-full px-3 text-[12px] font-semibold outline-none transition-[color,background-color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
            )}
          >
            {icon}
            <span
              aria-hidden={!expanded}
              className={cn(
                "overflow-hidden whitespace-nowrap transition-[max-width,margin,opacity] duration-200",
                expanded ? "ml-1.5 max-w-36 opacity-100" : "ml-0 max-w-0 opacity-0",
              )}
            >
              {itemLabel}
            </span>
            {count != null ? (
              <span className={cn("overflow-hidden tabular-nums transition-[max-width,margin,opacity]", expanded ? "ml-1 max-w-12 opacity-75" : "ml-0 max-w-0 opacity-0")}>
                {count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
