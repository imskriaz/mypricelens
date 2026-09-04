"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { EmojiTile } from "./shared";

// Product image — renders the provider's ORIGINAL image URL directly.
// We never mirror or store provider images (URL-only policy, see
// src/lib/images.ts); every URL was load-checked server-side at sync time.
// If the remote still fails when the browser loads it (CDN hiccup, hotlink
// policy change…), we gracefully fall back to the product emoji tile.
export function ProductImage({
  src,
  alt,
  emoji,
  size = "md",
  className,
  rounded = "rounded-lg",
}: {
  src?: string | null;
  alt: string;
  emoji: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
  rounded?: string;
}) {
  const [failed, setFailed] = useState(false);

  const dims = {
    xs: "size-7 text-sm",
    sm: "size-9 text-lg",
    md: "size-11 text-xl",
    lg: "size-16 text-3xl sm:size-20 sm:text-4xl",
  }[size];

  if (!src || failed) {
    return <EmojiTile emoji={emoji} size={size === "xs" ? "sm" : size} className={cn(className)} />;
  }

  return (
    <span
      className={cn(
        "relative shrink-0 select-none overflow-hidden border bg-muted/40",
        rounded,
        dims,
        className
      )}
    >
      <img
        src={src}
        alt={alt}
        width={80}
        height={80}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    </span>
  );
}
