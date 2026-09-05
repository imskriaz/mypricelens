import { cn } from "@/lib/utils";

type CountryFlagProps = {
  flag?: string | null;
  code?: string | null;
  slug?: string | null;
  className?: string;
};

/**
 * A small, deterministic flag renderer. Native emoji flags are missing on a
 * number of Windows/browser font stacks, so the country selector must not
 * depend on the operating system's emoji font.
 */
export function CountryFlag({ flag, code, slug, className }: CountryFlagProps) {
  const key = `${code ?? ""} ${slug ?? ""} ${flag ?? ""}`.toLowerCase();
  const kind = key.includes("bd") || key.includes("🇧🇩") ? "bd" : key.includes("in") || key.includes("🇮🇳") ? "in" : key.includes("pk") || key.includes("🇵🇰") ? "pk" : "globe";
  const label = kind === "bd" ? "Bangladesh" : kind === "in" ? "India" : kind === "pk" ? "Pakistan" : "Country";

  return (
    <span
      aria-label={label}
      role="img"
      className={cn("inline-flex size-4 shrink-0 items-center justify-center align-[-0.15em]", className)}
    >
      <svg viewBox="0 0 32 22" aria-hidden="true" className="size-full overflow-hidden rounded-[2px] shadow-[0_0_0_1px_rgb(0_0_0/0.10)]">
        {kind === "bd" && <><rect width="32" height="22" fill="#006a4e" /><circle cx="14" cy="11" r="6.5" fill="#f42a41" /></>}
        {kind === "in" && <><rect width="32" height="7.34" fill="#ff9933" /><rect y="7.34" width="32" height="7.34" fill="#fff" /><rect y="14.68" width="32" height="7.32" fill="#138808" /><circle cx="16" cy="11" r="3" fill="none" stroke="#2255a4" strokeWidth="0.8" /><circle cx="16" cy="11" r="0.8" fill="#2255a4" /></>}
        {kind === "pk" && <><rect width="32" height="22" fill="#01411c" /><rect width="7" height="22" fill="#fff" /><circle cx="19" cy="10" r="5.3" fill="#fff" /><circle cx="21" cy="8.5" r="5.3" fill="#01411c" /><path d="m25 5.2.7 2.1 2.2.1-1.7 1.3.6 2.1-1.8-1.2-1.8 1.2.6-2.1-1.7-1.3 2.2-.1z" fill="#fff" /></>}
        {kind === "globe" && <><circle cx="16" cy="11" r="9" fill="#e8f3f1" stroke="#078b68" strokeWidth="1.5" /><path d="M7 11h18M16 2c3 3 4.5 6 4.5 9S19 17 16 20M16 2c-3 3-4.5 6-4.5 9S13 17 16 20" fill="none" stroke="#078b68" strokeWidth="1" /></>}
      </svg>
    </span>
  );
}
