import { loadStudioQueue } from "../../../../src/lib/studioApi.ts";

function resolveRequestRole(request: Request): string {
  const headerRole = request.headers.get("x-stagebuddy-role");
  if (headerRole && headerRole.trim().length > 0) {
    return headerRole.trim();
  }
  const url = new URL(request.url);
  const queryRole = url.searchParams.get("role");
  if (queryRole && queryRole.trim().length > 0) {
    return queryRole.trim();
  }
  return "attendee";
}

export async function GET(request: Request): Promise<Response> {
  const actorRole = resolveRequestRole(request);
  const result = await loadStudioQueue({ actorRole });
  if (!result.ok) {
    return Response.json(
      { error: result.errorCode, message: result.message },
      { status: result.status },
    );
  }
  return Response.json(result.data, { status: 200 });
}
