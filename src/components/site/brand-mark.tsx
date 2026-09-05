import type { SVGProps } from "react";

/** MyPriceLens brand mark: a market-price trace viewed through a lens. */
export function BrandMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 48 48"
      role="img"
      aria-label="MyPriceLens"
      focusable="false"
      {...props}
    >
      <rect width="48" height="48" rx="14" fill="#047857" />
      <path d="M5 36.5 36.5 5H48v14L19 48H14A14 14 0 0 1 5 36.5Z" fill="#065F46" opacity=".55" />
      <circle cx="21" cy="20" r="10.5" fill="#ECFDF5" fillOpacity=".08" stroke="#F0FDF4" strokeWidth="3" />
      <path d="m13.5 23 4.3-4.5 3.7 2.9 6-7" fill="none" stroke="#FBBF24" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
      <circle cx="27.5" cy="14.4" r="2" fill="#FEF3C7" />
      <path d="m28.6 27.7 8 8" fill="none" stroke="#F0FDF4" strokeLinecap="round" strokeWidth="4" />
      <path d="M13 10.8a13.4 13.4 0 0 1 7.2-3.2" fill="none" stroke="#A7F3D0" strokeLinecap="round" strokeWidth="1.5" opacity=".75" />
    </svg>
  );
}
