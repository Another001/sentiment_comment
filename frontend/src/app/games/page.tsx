import { AppShell } from "@/components/layout/AppShell";
import { GamesOverviewView } from "@/features/games/GamesOverviewView";

export default function GamesPage() {
  return (
    <AppShell>
      <GamesOverviewView />
    </AppShell>
  );
}
