import {
  auditEscrowEntry,
  canAccessOps,
  clearHaltedStall,
  confirmStallHalt,
  getOpsSandboxStore,
  loadOpsConsoleState,
  resetOpsSandboxStore,
  setOpsSandboxStore,
  type EscrowAuditDecision,
} from "../../../src/lib/opsStore.ts";
import { extractOpsToken, resolveTrustedOpsRole } from "../../../src/lib/opsAuth.ts";
import { resolveRuntimeEnvConfig } from "../../../src/lib/studioApi.ts";

const ESCROW_DECISIONS: readonly EscrowAuditDecision[] = [
  "APPROVE_SETTLEMENT",
  "HOLD_REVIEW",
  "BLOCK_VIOLATION",
];

interface OpsPostPayload {
  readonly action?: "confirm_halt" | "clear_stall" | "audit_escrow" | "reset";
  readonly actorRole?: string;
  readonly stallId?: string;
  readonly confirmed?: boolean;
  readonly reason?: string;
  readonly probeTempC?: number;
  readonly probePhotoRef?: string;
  readonly entryId?: string;
  readonly decision?: EscrowAuditDecision;
}

function pickRequestedRole(request: Request, bodyRole?: string): string | null {
  const headerRole = request.headers.get("x-stagebuddy-role");
  if (headerRole && headerRole.trim().length > 0) {
    return headerRole.trim();
  }
  if (typeof bodyRole === "string" && bodyRole.trim().length > 0) {
    return bodyRole.trim();
  }
  const queryRole = new URL(request.url).searchParams.get("role");
  if (queryRole && queryRole.trim().length > 0) {
    return queryRole.trim();
  }
  return null;
}

/**
 * Sandbox: honours the demo role switcher. Live: requires STUDIO_OPS_TOKEN,
 * otherwise fails closed to `attendee` (see src/lib/opsAuth.ts).
 */
function resolveRequestRole(request: Request, bodyRole?: string): string {
  return resolveTrustedOpsRole({
    requestedRole: pickRequestedRole(request, bodyRole),
    presentedToken: extractOpsToken(request.headers),
    fallbackRole: "attendee",
  });
}

export async function GET(request: Request): Promise<Response> {
  const actorRole = resolveRequestRole(request);
  if (!canAccessOps(actorRole)) {
    return Response.json(
      {
        error: "FORBIDDEN_ROLE",
        message: "Access restricted to wbt_ops or admin roles.",
      },
      { status: 403 },
    );
  }
  const state = await loadOpsConsoleState();
  return Response.json(state, { status: 200 });
}

export async function POST(request: Request): Promise<Response> {
  let body: OpsPostPayload;
  try {
    body = (await request.json()) as OpsPostPayload;
  } catch {
    return Response.json(
      { error: "INVALID_JSON", message: "Request body must be valid JSON." },
      { status: 400 },
    );
  }

  const actorRole = resolveRequestRole(request, body.actorRole);
  const action = body.action;

  if (action === "reset") {
    if (!canAccessOps(actorRole)) {
      return Response.json({ error: "FORBIDDEN_ROLE" }, { status: 403 });
    }
    return Response.json({ ok: true, state: resetOpsSandboxStore() }, { status: 200 });
  }

  if (resolveRuntimeEnvConfig().mode === "live" && action !== undefined) {
    // Live halts/clearances/settlements must go through the Supabase RPCs
    // (confirm_stall_halt, clear_stall_fridge_probe) with the operator's own JWT
    // so auth.uid() is recorded. Never mutate the in-memory sandbox in live mode.
    if (!canAccessOps(actorRole)) {
      return Response.json({ error: "FORBIDDEN_ROLE" }, { status: 403 });
    }
    return Response.json(
      {
        error: "LIVE_MUTATION_VIA_SUPABASE_RPC",
        message:
          "In live mode Ops mutations are executed through Supabase RPCs with the operator JWT, not /api/ops.",
      },
      { status: 501 },
    );
  }

  const current = getOpsSandboxStore();

  if (action === "confirm_halt") {
    const res = confirmStallHalt(current, {
      stallId: body.stallId ?? "",
      actorRole,
      confirmed: Boolean(body.confirmed),
      reason: body.reason,
    });
    if (!res.ok) {
      return Response.json(
        { error: res.errorCode, message: res.message },
        { status: res.status },
      );
    }
    setOpsSandboxStore(res.state);
    return Response.json(res, { status: 200 });
  }

  if (action === "clear_stall") {
    const res = clearHaltedStall(current, {
      stallId: body.stallId ?? "",
      actorRole,
      probeTempC: typeof body.probeTempC === "number" ? body.probeTempC : Number.NaN,
      probePhotoRef: body.probePhotoRef ?? "",
    });
    if (!res.ok) {
      return Response.json(
        { error: res.errorCode, message: res.message },
        { status: res.status },
      );
    }
    setOpsSandboxStore(res.state);
    return Response.json(res, { status: 200 });
  }

  if (action === "audit_escrow") {
    if (!body.decision || !ESCROW_DECISIONS.includes(body.decision)) {
      return Response.json(
        {
          error: "INVALID_DECISION",
          message: `decision must be one of ${ESCROW_DECISIONS.join(", ")}.`,
        },
        { status: 400 },
      );
    }
    const res = auditEscrowEntry(current, {
      entryId: body.entryId ?? "",
      actorRole,
      decision: body.decision,
    });
    if (!res.ok) {
      return Response.json(
        { error: res.errorCode, message: res.message },
        { status: res.status },
      );
    }
    setOpsSandboxStore(res.state);
    return Response.json(res, { status: 200 });
  }

  return Response.json(
    { error: "INVALID_ACTION", message: "Unsupported /api/ops action." },
    { status: 400 },
  );
}
