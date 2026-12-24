import type { Metadata } from "next";
import { AppShell } from "@/components/layout/AppShell";
import { LiveGooglePlayView } from "@/features/live/LiveGooglePlayView";

export const metadata: Metadata = {
  title: "Live Google Play · GameReview Sentiment Desk",
  description:
    "Kéo bình luận tiếng Anh trực tiếp từ Google Play theo thời gian thực và phân tích cảm xúc bằng mô hình học máy.",
};

export default function LiveGooglePlayPage() {
  return (
    <AppShell>
      <LiveGooglePlayView />
    </AppShell>
  );
}
