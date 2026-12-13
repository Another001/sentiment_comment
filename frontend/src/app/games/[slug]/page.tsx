import { AppShell } from "@/components/layout/AppShell";
import { GameDetailView } from "@/features/games/GameDetailView";

export default async function GameDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <AppShell>
      <GameDetailView slug={slug} />
    </AppShell>
  );
}
