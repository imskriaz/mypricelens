import { Lightbulb, MessageSquareHeart, ShieldCheck } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getSiteConfig } from "@/lib/config";
import { FeedbackForm } from "@/components/site/feedback-form";

type FeedbackUser = Awaited<ReturnType<typeof getCurrentUser>>;

export async function FeedbackContent({ user, page = "account support" }: { user: FeedbackUser; page?: string }) {
  const config = await getSiteConfig();
  const enabled = Boolean(config["feedback.enabled"]);

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Feedback &amp; ideas</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          MyPriceLens grows around what shoppers actually need. Spot a bug, wish for a feature,
          or want a shop tracked? This goes straight to the team — no account required.
        </p>
      </div>

      <div className="mb-6 grid gap-2.5 sm:grid-cols-3">
        {[
          { icon: <Lightbulb className="size-4 text-primary" />, title: "Shape the roadmap", text: "Popular requests get built first — ideas from real shoppers win." },
          { icon: <MessageSquareHeart className="size-4 text-primary" />, title: "No account needed", text: "Guests can send feedback anonymously or leave an email for a reply." },
          { icon: <ShieldCheck className="size-4 text-primary" />, title: "Read by humans", text: "Every message lands in the admin console, triaged daily." },
        ].map((x) => (
          <div key={x.title} className="rounded-xl border p-3">
            <div className="flex items-center gap-1.5 text-xs font-bold">{x.icon} {x.title}</div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{x.text}</p>
          </div>
        ))}
      </div>

      {enabled ? (
        <FeedbackForm page={page || "feedback page"} signedIn={!!user} userEmail={user?.email ?? null} />
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-10 text-center">
          <ShieldCheck className="size-8 text-muted-foreground" />
          <p className="text-sm font-medium">Feedback is currently closed</p>
          <p className="text-xs text-muted-foreground">The site admin can re-open it from /admin/config.</p>
        </div>
      )}
    </div>
  );
}
