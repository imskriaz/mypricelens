import Link from "next/link";
import { BarChart3, Calculator, ClipboardList } from "lucide-react";

export type AccountTab = "activity" | "dashboard" | "tools";

const tabs: Array<{ id: AccountTab; label: string; icon: typeof ClipboardList }> = [
  { id: "activity", label: "Activity", icon: ClipboardList },
  { id: "dashboard", label: "Dashboard", icon: BarChart3 },
  { id: "tools", label: "Tools", icon: Calculator },
];

export function AccountTabs({ activeTab }: { activeTab: AccountTab }) {
  return (
    <div className="mb-6 flex items-center border-b pb-2">
      <nav aria-label="Account sections" className="flex items-center gap-0.5 rounded-full border bg-card p-0.5">
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = id === activeTab;
          return (
            <Link
              key={id}
              href={id === "tools" ? "/me/tools/budget" : `/me/${id}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors ${
                active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
