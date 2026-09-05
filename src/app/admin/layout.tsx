import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { AdminShell } from "@/components/admin/shell";
import { SiteFrame } from "@/components/site/site-frame";

export const metadata: Metadata = {
  title: "Admin console",
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    redirect("/login?next=/admin");
  }

  // queue badges for the sidebar / mobile nav
  const [pendingSources, pendingCategories, newFeedback, openReports, activeTickets] = await Promise.all([
    db.sourceSubmission.count({ where: { status: "PENDING" } }),
    db.category.count({ where: { status: "PENDING" } }),
    db.feedback.count({ where: { status: "NEW" } }),
    db.contentReport.count({ where: { status: "OPEN" } }),
    db.supportTicket.count({ where: { status: { in: ["OPEN", "USER_REPLY"] } } }),
  ]);

  const badges: Record<string, number> = {
    "/admin/sources": pendingSources,
    "/admin/products": pendingCategories,
    "/admin/feedback": newFeedback + openReports,
    "/admin/support": activeTickets,
  };

  return <SiteFrame><AdminShell adminName={user.name} badges={badges}>{children}</AdminShell></SiteFrame>;
}
