import { invokeRecutVibe } from "../../../../src/lib/studioApi.ts";
import { resolveCampaignIdForTiers } from "../../../../src/lib/swipeEngine.ts";
import { ENABLED_TIERS } from "../../../../src/lib/types.ts";

interface RecutBody {
  readonly raw_storage_path?: string;
  readonly target_trend_id?: string;
  readonly campaign_id?: string | null;
}

export async function POST(request: Request): Promise<Response> {
  let body: RecutBody;
  try {
    body = (await request.json()) as RecutBody;
  } catch {
    return Response.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const rawPath = typeof body.raw_storage_path === "string" ? body.raw_storage_path.trim() : "";
  const targetTrendId =
    typeof body.target_trend_id === "string" ? body.target_trend_id.trim() : "";

  if (!rawPath || !targetTrendId) {
    return Response.json(
      {
        error: "INVALID_RECUT_REQUEST",
        message: "raw_storage_path and target_trend_id are required.",
      },
      { status: 400 },
    );
  }

  const { result } = await invokeRecutVibe({
    raw_storage_path: rawPath,
    target_trend_id: targetTrendId,
    campaign_id: resolveCampaignIdForTiers(body.campaign_id, ENABLED_TIERS),
  });

  return Response.json(result, { status: 200 });
}
