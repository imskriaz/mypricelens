import { FeedbackConsole } from "@/components/admin/feedback-console";

export default function AdminFeedbackPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold tracking-tight">Feedback &amp; reports</h1>
        <p className="text-xs text-muted-foreground">
          Site feedback from visitors (ideas, bugs, praise) and content reports — wrong prices, spam or
          outdated info flagged by the community on products, comments and shops.
        </p>
      </div>
      <FeedbackConsole />
    </div>
  );
}
