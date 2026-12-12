import {
  resetSandboxState,
  submitSandboxRequeueRecut,
  submitSandboxUndo,
  submitStudioSwipe,
} from "../../../../src/lib/studioApi.ts";
import { SWIPE_DIRECTIONS, type SwipeDirection } from "../../../../src/lib/types.ts";

interface SwipePayload {
  readonly action?: "swipe" | "undo" | "requeue" | "reset";
  readonly clipId?: string;
  readonly direction?: string;
  readonly targetTrendId?: string;
  readonly actorRole?: string;
}

function isSwipeDirection(value: unknown): value is SwipeDirection {
  return typeof value === "string" && (SWIPE_DIRECTIONS as readonly string[]).includes(value);
}

export async function POST(request: Request): Promise<Response> {
  let body: SwipePayload;
  try {
    body = (await request.json()) as SwipePayload;
  } catch {
    return Response.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const headerRole = request.headers.get("x-stagebuddy-role");
  const actorRole = (headerRole && headerRole.trim()) || body.actorRole || "attendee";
  const action = body.action ?? "swipe";

  if (action === "undo") {
    const undo = submitSandboxUndo(actorRole);
    if (!undo.ok) {
      return Response.json({ error: undo.errorCode }, { status: undo.status });
    }
    return Response.json(undo, { status: 200 });
  }

  if (action === "reset") {
    if (
      actorRole !== "wbt_ops" &&
      actorRole !== "artist_manager" &&
      actorRole !== "admin"
    ) {
      return Response.json({ error: "FORBIDDEN_ROLE" }, { status: 403 });
    }
    return Response.json({ ok: true, snapshot: resetSandboxState() }, { status: 200 });
  }

  if (action === "requeue") {
    if (!body.clipId || typeof body.clipId !== "string") {
      return Response.json(
        { error: "INVALID_CLIP_ID", message: "clipId is required." },
        { status: 400 },
      );
    }
    const requeued = submitSandboxRequeueRecut(body.clipId, actorRole);
    if (!requeued.ok) {
      return Response.json({ error: "REQUEUE_FAILED" }, { status: requeued.status });
    }
    return Response.json(requeued, { status: 200 });
  }

  if (!body.clipId || typeof body.clipId !== "string") {
    return Response.json(
      { error: "INVALID_CLIP_ID", message: "clipId is required." },
      { status: 400 },
    );
  }

  if (!isSwipeDirection(body.direction)) {
    return Response.json(
      { error: "INVALID_DIRECTION", message: "direction must be right, up, or left." },
      { status: 400 },
    );
  }

  const result = await submitStudioSwipe({
    clipId: body.clipId,
    direction: body.direction,
    actorRole,
    targetTrendId: body.targetTrendId,
  });

  if (!result.ok) {
    return Response.json(
      {
        error: result.errorCode,
        message: result.message,
        reasons: "reasons" in result ? result.reasons : undefined,
      },
      { status: result.status },
    );
  }

  return Response.json(result, { status: 200 });
}
