import { redirect } from "next/navigation";

// /:country/shops → /:country/providers — "Shops" is now the first tab of the
// Providers page. The old URL keeps working (SEO / old links).
type Params = { params: Promise<{ country: string }> };

export default async function ShopsRedirect({ params }: Params) {
  const { country } = await params;
  redirect(`/${country}/providers`);
}
