import { IconRail } from "./icon-rail";
import { BarChart3, Calculator, ClipboardList } from "lucide-react";

export type AccountTab = "activity" | "dashboard" | "tools";

const tabs: Array<{ id: AccountTab; label: string; icon: typeof ClipboardList }> = [
  { id: "activity", label: "Activity", icon: ClipboardList },
  { id: "dashboard", label: "Dashboard", icon: BarChart3 },
  { id: "tools", label: "Tools", icon: Calculator },
];

export function AccountTabs({ activeTab }: { activeTab: AccountTab }) {
  return (
    <div data-page-tabs className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
      <div className="pl-scroll min-w-0 overflow-x-auto pb-1">
        <IconRail label="Account sections" active={activeTab} items={tabs.map(({ id, label, icon: Icon }) => ({
          value: id, label, href: id === "tools" ? "/me/tools/budget" : `/me/${id}`,
          icon: <Icon className="size-4 shrink-0" aria-hidden />,
        }))} />
      </div>
    </div>
  );
}
