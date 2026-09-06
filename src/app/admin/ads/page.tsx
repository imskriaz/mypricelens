import { requireAdmin } from "@/lib/auth";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { AdsConsole } from "@/components/admin/ads-console";

export const metadata: Metadata = { title: "Ads — Administration" };

export default async function AdminAdsPage() {
  const admin = await requireAdmin();
  if (!admin) redirect("/login");
  return <AdsConsole />;
}
