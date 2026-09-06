"use client";

import { useEffect, useRef, useState } from "react";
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
  // Keep the active label alive while the pointer crosses a trigger's
  // expanding hit area. Without a small grace period, the rail can collapse
  // between mouseleave/mouseenter events (most noticeably on the last item).
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelRevealClose = () => {
    if (revealTimer.current) {
      clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
  };

  const closeRevealSoon = () => {
    cancelRevealClose();
    revealTimer.current = setTimeout(() => {
      setRevealed(null);
      revealTimer.current = null;
    }, 280);
  };

  useEffect(() => () => {
    if (revealTimer.current) clearTimeout(revealTimer.current);
  }, []);

  return (
    <nav
      aria-label={label}
      className={cn("pl-scroll flex w-max items-center gap-0.5 rounded-full border bg-card/95 p-1 shadow-sm", className)}
      onMouseEnter={cancelRevealClose}
      onMouseLeave={closeRevealSoon}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) closeRevealSoon();
      }}
    >
      {items.map(({ value, label: itemLabel, href, icon, count }) => {
        const selected = active === value;
        // The selected tab is the stable context anchor. Keep its label visible
        // while another item is previewed so the rail does not appear to swap
        // or jump underneath the pointer.
        const expanded = selected || revealed === value;
        return (
          <Link
            key={value}
            href={href}
            aria-current={selected ? "page" : undefined}
            aria-label={itemLabel}
            title={itemLabel}
            onMouseEnter={() => { cancelRevealClose(); setRevealed(value); }}
            onFocus={() => { cancelRevealClose(); setRevealed(value); }}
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
