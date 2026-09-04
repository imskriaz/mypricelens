import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getDefaultCountry, getCountries } from "@/lib/market";
import { parsePlan, getCostSummary } from "@/lib/calculator";
import { getLang } from "@/lib/i18n-server";
import { db } from "@/lib/db";
import { SmartToolsClient } from "@/components/site/smart-tools";

type ToolsUser = Awaited<ReturnType<typeof getCurrentUser>>;

export async function ToolsContent({ user, initialTab = "budget" }: { user: ToolsUser; initialTab?: "budget" | "tracker" }) {
  const [country, countries] = await Promise.all([getDefaultCountry(), getCountries(true)]);
  if (!country) redirect("/");

  const row = user
    ? await db.user.findUnique({ where: { id: user.id }, select: { budgetPlan: true } })
    : null;
  const plan = parsePlan(row?.budgetPlan ?? null);
  const costSummary = user ? await getCostSummary(user.id) : null;

  return (
    <div className="mx-auto max-w-3xl">
      <SmartToolsClient
        countries={countries.map((c) => ({ slug: c.slug, name: c.name, flag: c.flag, currencySymbol: c.currencySymbol }))}
        countrySlug={country.slug}
        signedIn={!!user}
        userName={user?.name ?? null}
        initialPlan={plan}
        initialCost={costSummary}
        initialTab={initialTab}
        lang={await getLang()}
      />
    </div>
  );
}
