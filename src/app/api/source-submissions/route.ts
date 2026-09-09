import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser, resolveGuestUser } from "@/lib/auth";
import { getSiteConfig, isOtpDevDisplayEnabled } from "@/lib/config";
import { PROVIDER_TYPES, type ProviderType } from "@/lib/providers";

// POST — public provider intake ("submit a provider we should track/list").
// providerType = SHOP (legacy default: approve → Shop + sync adapter) or a
// directory type (MANUFACTURER / TRANSPORT / WHOLESALE / FARM: approve →
// Provider entry on /:country/community/{type}). Signed-out visitors get an account
// created only after passwordless email confirmation (all guest emails get a
// one-time code).
export async function POST(req: NextRequest) {
  const config = await getSiteConfig();
  if (!config["intake.publicSourceForm"]) {
    return NextResponse.json({ error: "Public submissions are closed" }, { status: 403 });
  }

  try {
    const body = await req.json();
    // signed-in users: identity comes from the session (contact fields are
    // hidden in the form); guests provide their name and email.
    const sessionUser = await getCurrentUser();
    const submitterEmail =
      String(body.submitterEmail ?? "").trim().toLowerCase() || sessionUser?.email || "";
    const submitterName = String(body.submitterName ?? "").trim() || sessionUser?.name || "";
    const submitterPhone = String(body.submitterPhone ?? "").trim();
    const siteName = String(body.siteName ?? "").trim();
    const siteUrl = String(body.siteUrl ?? "").trim();
    const countrySlug = String(body.country ?? "");
    const requestedSiteCategory = String(body.siteCategory ?? "market");
    const siteCategory = ["grocery", "groceries"].includes(requestedSiteCategory) ? "market" : requestedSiteCategory;
    const dataNotes = String(body.dataNotes ?? "").trim();
    const location = String(body.location ?? "").trim();
    const categoriesCsv = String(body.categoriesCsv ?? "").trim() || null;
    const notes = String(body.notes ?? "").trim() || null;
    const providerType = (PROVIDER_TYPES as readonly string[]).includes(String(body.providerType))
      ? (String(body.providerType) as ProviderType)
      : "SHOP";
    const isShop = providerType === "SHOP";

    if (submitterName.length < 2 || submitterName.length > 100) {
      return NextResponse.json({ error: "Enter your name (2–100 characters)" }, { status: 400 });
    }
    if (!submitterEmail) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }
    if (!/^\S+@\S+\.\S+$/.test(submitterEmail)) {
      return NextResponse.json({ error: "Enter a valid email" }, { status: 400 });
    }
    if (!siteName) {
      return NextResponse.json({ error: "The provider name is required" }, { status: 400 });
    }
    if (siteUrl) {
      if (!/^https?:\/\/.+\..+/.test(siteUrl)) {
        return NextResponse.json({ error: "Website URL must start with http(s)://" }, { status: 400 });
      }
    } else if (isShop) {
      return NextResponse.json({ error: "A shop needs a website URL so we can track its prices" }, { status: 400 });
    }
    if (!dataNotes) {
      return NextResponse.json({ error: "Tell us a little about the provider (required)" }, { status: 400 });
    }

    const country = await db.country.findFirst({ where: { slug: countrySlug, active: true } });
    if (!country) return NextResponse.json({ error: "Invalid country" }, { status: 400 });

    let user = sessionUser;
    let accountCreated = false;

    // guest → create account & sign in so the submission is linked (passwordless)
    if (!user && config["intake.guestAccounts"]) {
      const guest = await resolveGuestUser({
        name: submitterName,
        email: submitterEmail,
        phone: submitterPhone || undefined,
      }, isOtpDevDisplayEnabled(config, process.env.NODE_ENV, submitterEmail));
      if ("otpRequired" in guest && guest.otpRequired) {
        return NextResponse.json(
          { otpRequired: true, email: guest.email, devCode: guest.devCode, error: guest.error },
          { status: 200 }
        );
      }
      if (guest.ok) {
        user = { id: guest.user.id, name: guest.user.name, email: guest.user.email, role: guest.user.role, roles: guest.user.roles ?? [guest.user.role], capabilities: { shopOwner: false, claimedProvider: false, producer: false }, phone: null, handle: null, avatarEmoji: "🙂", locale: "en" };
        accountCreated = guest.created;
      } else if (!("otpRequired" in guest)) {
        return NextResponse.json({ error: guest.error }, { status: guest.status });
      }
    }

    // de-dup: same site (or same named provider of this type) already submitted?
    const dup = await db.sourceSubmission.findFirst({
      where: isShop
        ? { siteUrl, status: { in: ["PENDING", "APPROVED"] } }
        : { siteName, providerType, countryId: country.id, status: { in: ["PENDING", "APPROVED"] } },
    });
    if (dup) {
      return NextResponse.json({ error: "This provider was already submitted and is in review (or live)" }, { status: 409 });
    }

    const submission = await db.sourceSubmission.create({
      data: {
        submitterName,
        submitterEmail,
        submitterPhone,
        siteName,
        siteUrl,
        countryId: country.id,
        siteCategory,
        providerType,
        dataNotes,
        categoriesCsv,
        notes: [notes, location ? `location: ${location}` : ""].filter(Boolean).join(" · ") || null,
        status: "PENDING",
        submittedById: user?.id ?? null,
      },
    });
    return NextResponse.json({ ok: true, id: submission.id, accountCreated });
  } catch {
    return NextResponse.json({ error: "Could not submit — please try again" }, { status: 500 });
  }
}
