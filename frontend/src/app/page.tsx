import { AppShell } from "@/components/layout/AppShell";
import { InferenceWorkbench } from "@/features/inference/InferenceWorkbench";

export default function HomePage() {
  return (
    <AppShell>
      <InferenceWorkbench />
    </AppShell>
  );
}
