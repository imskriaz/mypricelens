import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { SiteFrame } from "@/components/site/site-frame";
import { redirect } from "next/navigation";
import { KeyRound, LifeBuoy } from "lucide-react";
import { AuthPanel } from "@/components/site/auth-panel";
import { getCurrentUser } from "@/lib/auth";
import { BrandMark } from "@/components/site/brand-mark";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Passwordless sign-in — we email you a one-time code. New here? Create an account with the same ease, no passwords anywhere.",
};

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect("/me/activity");

  return (
    <SiteFrame><main id="main-content" tabIndex={-1} className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col justify-center px-4 py-10">
      <Link href="/" className="mb-6 flex items-center justify-center gap-2 text-lg font-bold">
        <BrandMark className="size-9 shrink-0 drop-shadow-sm" />
        PriceLens
      </Link>
      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <h1 className="flex items-center gap-2 text-lg font-bold">
          <KeyRound className="size-4.5 text-primary" /> Sign in or create an account
        </h1>
        <p className="mt-0.5 mb-4 text-sm text-muted-foreground">
          Choose email or phone, then use a one-time code or password. Demo access is prefilled for local development.
        </p>
        <Suspense>
          <AuthPanel initialMode="login" />
        </Suspense>
      </div>
      <p className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-[11px] text-muted-foreground">
        <Link href="/support" className="flex items-center gap-1 hover:text-foreground">
          <LifeBuoy className="size-3" /> Need help? Support &amp; tickets
        </Link>
        <span aria-hidden>·</span>
        <Link href="/admin" className="hover:text-foreground">Admin console</Link> uses the same sign-in.
      </p>
    </main></SiteFrame>
  );
}
