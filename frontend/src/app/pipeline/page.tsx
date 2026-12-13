import { AppShell } from "@/components/layout/AppShell";
import { PipelineHealthView } from "@/features/pipeline/PipelineHealthView";

export default function PipelinePage() {
  return (
    <AppShell>
      <PipelineHealthView />
    </AppShell>
  );
}
