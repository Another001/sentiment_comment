import { AppShell } from "@/components/layout/AppShell";
import { ModelComparisonView } from "@/features/models/ModelComparisonView";

export default function ModelsPage() {
  return (
    <AppShell>
      <ModelComparisonView />
    </AppShell>
  );
}
