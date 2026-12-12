import { DemoJudgeMirror } from "../../src/components/DemoJudgeMirror.tsx";
import { loadDemoMirrorData } from "../../src/lib/studioApi.ts";

export const dynamic = "force-dynamic";

export default async function DemoJudgeMirrorPage() {
  const initialData = await loadDemoMirrorData();
  return <DemoJudgeMirror initialData={initialData} />;
}
