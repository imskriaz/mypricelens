import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { Providers } from "@/components/site/providers";
import { AuthModal } from "@/components/site/auth-modal";
import { AiAssistant } from "@/components/site/ai-assistant";
import { PwaRegistrar } from "@/components/site/pwa-registrar";
import { getCountries } from "@/lib/market";
import { getSiteConfig } from "@/lib/config";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "PriceLens — Market intelligence & marketplace",
    template: "%s · PriceLens",
  },
  description:
    "Compare prices, follow market movements, discover providers, and connect through a marketplace for products and services — with provider snapshots and community reports kept distinct.",
  keywords: [
    "market intelligence",
    "price comparison",
    "product marketplace",
    "service marketplace",
    "provider directory",
    "daily price history",
    "market trends",
  ],
  authors: [{ name: "PriceLens" }],
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icon-192.png" }],
  },
  appleWebApp: {
    capable: true,
    title: "PriceLens",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#059669",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // country list + config for the global auth modal & AI assistant (cached 30s)
  const [countries, config] = await Promise.all([
    getCountries(true).catch(() => []),
    getSiteConfig().catch(() => ({}) as Record<string, string | number | boolean>),
  ]);

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        <a
          href="#main-content"
          className="fixed left-3 top-3 z-[100] -translate-y-20 rounded-md bg-background px-3 py-2 text-sm font-semibold shadow-lg transition-transform focus:translate-y-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Skip to main content
        </a>
        <Providers>{children}</Providers>
        <AuthModal />
        <AiAssistant
          countries={countries.map((c) => ({ slug: c.slug, currencySymbol: c.currencySymbol, name: c.name }))}
          defaultCountry={String(config["site.defaultCountry"] ?? "bd")}
          enabled={config["chat.enabled"] !== false}
        />
        <PwaRegistrar />
        <Toaster />
      </body>
    </html>
  );
}
