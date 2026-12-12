import { loadDemoMirrorData } from "../../../../src/lib/studioApi.ts";

export async function GET(): Promise<Response> {
  const payload = await loadDemoMirrorData();
  return Response.json(payload, { status: 200 });
}
