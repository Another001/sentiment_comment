import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import "@fontsource/inter/vietnamese-400.css";
import "@fontsource/inter/vietnamese-500.css";
import "@fontsource/inter/vietnamese-600.css";
import "@fontsource/inter/vietnamese-700.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/jetbrains-mono/vietnamese-400.css";
import "@fontsource/jetbrains-mono/vietnamese-500.css";
import "@fontsource/jetbrains-mono/vietnamese-600.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/latin-500.css";
import "@fontsource/jetbrains-mono/latin-600.css";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { QueryProvider } from "@/providers/QueryProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "GameReview Sentiment Desk — Phân tích cảm xúc review Google Play",
  description:
    "Hệ thống phân tích cảm xúc bình luận trò chơi Google Play với 6 mô hình học máy, giải thích n-gram và kiểm chứng dữ liệu 79.291 đánh giá.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="vi" data-theme="dark" suppressHydrationWarning>
      <body className="min-h-screen bg-canvas font-sans text-ink antialiased">
        <QueryProvider>
          <Suspense
            fallback={
              <div className="mx-auto max-w-[1480px] p-8">
                <LoadingSkeleton variant="page" />
              </div>
            }
          >
            {children}
          </Suspense>
        </QueryProvider>
      </body>
    </html>
  );
}
