import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { POST as postOpsApi } from "../app/api/ops/route.ts";
import { extractOpsToken, parseAppRole, resolveTrustedOpsRole } from "../src/lib/opsAuth.ts";
import { resetOpsSandboxStore } from "../src/lib/opsStore.ts";

const LIVE_ENV = {
  SUPABASE_URL: "https://demo.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-test",
  STUDIO_OPS_TOKEN: "ops-token-0123456789abcdef",
};

describe("Ops role trust (opsAuth)", () => {
  it("parses only known app roles", () => {
    assert.equal(parseAppRole(" wbt_ops "), "wbt_ops");
    assert.equal(parseAppRole("superuser"), null);
    assert.equal(parseAppRole(undefined), null);
  });

  it("honours the demo role switcher in sandbox mode", () => {
    assert.equal(
      resolveTrustedOpsRole({ requestedRole: "admin", fallbackRole: "attendee", env: {} }),
      "admin",
    );
    assert.equal(resolveTrustedOpsRole({ fallbackRole: "wbt_ops", env: {} }), "wbt_ops");
  });

  it("fails closed in live mode when the role is spoofed without a valid token", () => {
    assert.equal(
      resolveTrustedOpsRole({ requestedRole: "wbt_ops", fallbackRole: "attendee", env: LIVE_ENV }),
      "attendee",
    );
    assert.equal(
      resolveTrustedOpsRole({
        requestedRole: "wbt_ops",
        presentedToken: "wrong-token-0123456789",
        fallbackRole: "attendee",
        env: LIVE_ENV,
      }),
      "attendee",
    );
    // No STUDIO_OPS_TOKEN configured at all -> nobody is trusted.
    assert.equal(
      resolveTrustedOpsRole({
        requestedRole: "admin",
        presentedToken: "anything",
        fallbackRole: "attendee",
        env: { SUPABASE_URL: LIVE_ENV.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "k" },
      }),
      "attendee",
    );
  });

  it("grants the requested ops role in live mode only with the matching token", () => {
    assert.equal(
      resolveTrustedOpsRole({
        requestedRole: "admin",
        presentedToken: LIVE_ENV.STUDIO_OPS_TOKEN,
        fallbackRole: "attendee",
        env: LIVE_ENV,
      }),
      "admin",
    );
    assert.equal(
      resolveTrustedOpsRole({
        presentedToken: LIVE_ENV.STUDIO_OPS_TOKEN,
        fallbackRole: "attendee",
        env: LIVE_ENV,
      }),
      "wbt_ops",
    );
  });

  it("extracts the ops token from header, bearer auth, or cookie", () => {
    assert.equal(extractOpsToken(new Headers({ "x-stagebuddy-ops-token": "abc" })), "abc");
    assert.equal(extractOpsToken(new Headers({ authorization: "Bearer xyz" })), "xyz");
    assert.equal(
      extractOpsToken(new Headers({ cookie: "a=1; stagebuddy_ops_token=tok%3D1" })),
      "tok=1",
    );
    assert.equal(extractOpsToken(new Headers()), null);
  });
});

describe("POST /api/ops validation (sandbox)", () => {
  it("rejects a missing or unknown escrow decision with 400 instead of coercing it", async () => {
    resetOpsSandboxStore();
    const missing = await postOpsApi(
      new Request("http://localhost/api/ops", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-stagebuddy-role": "wbt_ops" },
        body: JSON.stringify({ action: "audit_escrow", entryId: "escrow-x" }),
      }),
    );
    assert.equal(missing.status, 400);
    assert.equal(((await missing.json()) as { error: string }).error, "INVALID_DECISION");

    const bogus = await postOpsApi(
      new Request("http://localhost/api/ops", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-stagebuddy-role": "wbt_ops" },
        body: JSON.stringify({ action: "audit_escrow", entryId: "escrow-x", decision: "PAY_ALL" }),
      }),
    );
    assert.equal(bogus.status, 400);
  });

  it("still forbids attendees from mutating the sandbox", async () => {
    resetOpsSandboxStore();
    const res = await postOpsApi(
      new Request("http://localhost/api/ops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      }),
    );
    assert.equal(res.status, 403);
  });
});
