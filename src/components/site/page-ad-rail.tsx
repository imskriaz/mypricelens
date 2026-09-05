import { AdSlot } from "./ad-slot";

/** Reserved, consistent ad space. Empty when no active campaign exists. */
export function PageAdRail({ placement = "site-aside" }: { placement?: string }) {
  return <aside data-site-ad-sidebar aria-label="Sponsored" className="hidden min-w-0 lg:block">
    <div className="sticky top-20 space-y-3"><AdSlot placement={placement} variant="aside" /></div>
  </aside>;
}
