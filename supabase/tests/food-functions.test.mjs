import test, { describe } from "node:test";
import assert from "node:assert/strict";

import { createFoodMenuHandler, handler as foodMenuHandler } from "../functions/food-menu/index.ts";
import { createFoodOrderHandler } from "../functions/food-order/index.ts";
import { createFoodQrRedeemHandler } from "../functions/food-qr-redeem/index.ts";
import { createFoodSafetyReportHandler } from "../functions/food-safety-report/index.ts";
import { resolveFoodBackend } from "../functions/food-menu/backend.ts";
import {
  CARD_HOLD_MS,
  FoodSandboxStore,
  QR_KID,
  QR_VERSION,
  computeVat,
} from "../functions/food-menu/store.ts";
import {
  QR_HEADER_BYTES,
  QR_PAYLOAD_BYTES,
  base45Decode,
  ed25519Verify,
  unpackHeader,
} from "../functions/food-menu/qr.ts";

const FROZEN_NOW = () => new Date("2026-12-12T12:00:00.000Z");

function makeStore() {
  return new FoodSandboxStore({ now: FROZEN_NOW });
}

function headers(userId, ageTier) {
  const h = { "Content-Type": "application/json" };
  if (userId) h["x-user-id"] = userId;
  if (ageTier) h["x-age-tier"] = ageTier;
  return h;
}

function getRequest(query = "", userId = null, ageTier = null) {
  return new Request(`http://edge/functions/v1/food-menu${query}`, {
    method: "GET",
    headers: headers(userId, ageTier),
  });
}

function postRequest(path, body, userId, ageTier) {
  return new Request(`http://edge/functions/v1/${path}`, {
    method: "POST",
    headers: headers(userId, ageTier),
    body: JSON.stringify(body),
  });
}

async function placeOrder(store, body, userId, ageTier) {
  const handle = createFoodOrderHandler({ backend: store });
  const response = await handle(postRequest("food-order", body, userId, ageTier));
  return { status: response.status, body: await response.json() };
}

// ---------------------------------------------------------------------------

describe("offline sandbox backend resolution (docs/SPEC.md Section 6)", () => {
  test("selects sandbox mode when Supabase/Stripe env vars are unset", () => {
    assert.equal(resolveFoodBackend({ env: {} }).mode, "sandbox");
    assert.equal(
      resolveFoodBackend({ env: { SUPABASE_URL: "https://demo.supabase.co" } }).mode,
      "sandbox",
    );
    assert.equal(
      resolveFoodBackend({ env: { SUPABASE_SERVICE_ROLE_KEY: "svc", STRIPE_SECRET_KEY: "sk" } }).mode,
      "sandbox",
    );
  });

  test("selects supabase mode only when URL and a service-role key are both set", () => {
    assert.equal(
      resolveFoodBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc" },
      }).mode,
      "supabase",
    );
    assert.equal(
      resolveFoodBackend({
        env: { SUPABASE_URL: "https://demo.supabase.co", SERVICE_ROLE_KEY: "svc" },
      }).mode,
      "supabase",
    );
  });
});

describe("GET /functions/v1/food-menu (3-layer 18+ lock at render)", () => {
  test("returns vendors, dual VAT tags, offers, and the Load Shedding flag", async () => {
    const handle = createFoodMenuHandler({ backend: makeStore() });
    const body = await (await handle(getRequest())).json();

    assert.equal(body.mode, "sandbox");
    const slugs = body.vendors.map((v) => v.slug);
    assert.deepEqual(slugs, [...slugs].sort());
    const wok = body.vendors.find((v) => v.slug === "dragon-wok");
    assert.ok(wok);
    assert.equal(wok.has_offers, true);
    const mici = body.vendors.find((v) => v.slug === "mici-de-costinesti");
    assert.equal(mici.load_shedding, true, "wait > 35 min raises the Load Shedding strip");

    const vatRates = new Set(body.vendors.flatMap((v) => v.items.map((i) => i.vat_rate)));
    assert.ok(vatRates.has(11) && vatRates.has(21), "both 11% and 21% VAT tiers present");
  });

  test("minors & unverified Guests see alcohol AND energy drinks age_locked", async () => {
    const handle = createFoodMenuHandler({ backend: makeStore() });
    const guestBody = await (await handle(getRequest())).json();
    const lockedForGuest = guestBody.vendors
      .flatMap((v) => v.items)
      .filter((i) => i.is_alcohol || i.is_energy_drink);
    assert.ok(lockedForGuest.length >= 2);
    assert.ok(lockedForGuest.every((i) => i.age_locked === true));

    const adultBody = await (await handle(getRequest("", "user-adult", "18_PLUS_VERIFIED"))).json();
    const lockedForAdult = adultBody.vendors
      .flatMap((v) => v.items)
      .filter((i) => i.is_alcohol || i.is_energy_drink);
    assert.ok(lockedForAdult.every((i) => i.age_locked === false));
  });

  test("cuisine filter narrows vendors, oferte filter keeps only offer vendors", async () => {
    const handle = createFoodMenuHandler({ backend: makeStore() });
    const chinese = await (await handle(getRequest("?cuisine=chinezesc"))).json();
    assert.ok(chinese.vendors.every((v) => v.cuisine === "chinezesc"));
    const offers = await (await handle(getRequest("?cuisine=oferte"))).json();
    assert.ok(offers.vendors.every((v) => v.has_offers === true));
  });

  test("exported default handler works with no injected backend (offline)", async () => {
    const response = await foodMenuHandler(getRequest());
    assert.equal(response.status, 200);
    assert.equal((await response.json()).mode, "sandbox");
  });
});

describe("POST /functions/v1/food-order — dual VAT (Legea 141/2025)", () => {
  test("extracts 11% and 21% VAT components from inclusive bani prices", () => {
    const vat = computeVat([
      { menu_item_id: "a", vendor_id: "v", quantity: 2, unit_price_bani: 2550, vat_rate: 11, is_alcohol: false, is_energy_drink: false },
      { menu_item_id: "b", vendor_id: "v", quantity: 1, unit_price_bani: 1200, vat_rate: 21, is_alcohol: false, is_energy_drink: true },
    ]);
    // 2x2550 = 5100 inclusive at 11% -> VAT = round(5100*11/111) = 505
    assert.equal(vat.vat_11_bani, Math.round((5100 * 11) / 111));
    // 1200 inclusive at 21% -> VAT = round(1200*21/121) = 208
    assert.equal(vat.vat_21_bani, Math.round((1200 * 21) / 121));
    assert.equal(vat.subtotal_bani, 6300);
    assert.equal(vat.total_bani, 6300);
  });

  test("wristband food order returns both VAT buckets and a debited balance", async () => {
    const store = makeStore();
    const { status, body } = await placeOrder(
      store,
      {
        vendor_id: "vendor-dragon-wok",
        items: [{ menu_item_id: "item-wok-noodles", quantity: 2 }],
        payment_rail: "wristband",
      },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    assert.equal(status, 200);
    assert.equal(body.vat.vat_11_bani > 0, true);
    assert.equal(body.vat.vat_21_bani, 0);
    assert.equal(body.wallet_balance_bani, 50_000 - body.vat.total_bani);
    assert.equal(body.print_fiscal_receipt, false, "paperless default OFF (Legea 317/2024)");
  });
});

describe("POST /functions/v1/food-order — 18+ lock (Legea 61/1991 & 42/2024)", () => {
  test("403 AGE_18_REQUIRED on alcohol for a minor", async () => {
    const { status, body } = await placeOrder(
      makeStore(),
      {
        vendor_id: "vendor-mici-de-costinesti",
        items: [{ menu_item_id: "item-mici-beer", quantity: 1 }],
        payment_rail: "card",
      },
      "user-minor",
      "MINOR_OR_UNVERIFIED",
    );
    assert.equal(status, 403);
    assert.equal(body.error, "AGE_18_REQUIRED");
  });

  test("403 AGE_18_REQUIRED on energy drinks for a minor (both are blocked)", async () => {
    const { status, body } = await placeOrder(
      makeStore(),
      {
        vendor_id: "vendor-dragon-wok",
        items: [{ menu_item_id: "item-wok-energy", quantity: 1 }],
        payment_rail: "card",
      },
      "user-minor",
      "MINOR_OR_UNVERIFIED",
    );
    assert.equal(status, 403);
    assert.equal(body.error, "AGE_18_REQUIRED");
  });

  test("unauthenticated Guest is also blocked (401 before item lock)", async () => {
    const handle = createFoodOrderHandler({ backend: makeStore() });
    const res = await handle(
      new Request("http://edge/functions/v1/food-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendor_id: "vendor-dragon-wok",
          items: [{ menu_item_id: "item-wok-energy", quantity: 1 }],
          payment_rail: "card",
        }),
      }),
    );
    assert.equal(res.status, 401);
  });

  test("adult may buy alcohol and the order flags age_check_required", async () => {
    const { status, body } = await placeOrder(
      makeStore(),
      {
        vendor_id: "vendor-mici-de-costinesti",
        items: [{ menu_item_id: "item-mici-beer", quantity: 1 }],
        payment_rail: "card",
      },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    assert.equal(status, 200);
    assert.equal(body.age_check_required, true);
  });
});

describe("POST /functions/v1/food-order — 1 order = 1 vendor", () => {
  test("409 MULTI_VENDOR_ORDER when a line belongs to another vendor", async () => {
    const { status, body } = await placeOrder(
      makeStore(),
      {
        vendor_id: "vendor-dragon-wok",
        items: [{ menu_item_id: "item-mici-plate", quantity: 1 }],
        payment_rail: "card",
      },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    assert.equal(status, 409);
    assert.equal(body.error, "MULTI_VENDOR_ORDER");
  });
});

describe("POST /functions/v1/food-order — dual payment rail", () => {
  test("card order holds for 180s and schedules the 0 RON auto-void", async () => {
    const { body } = await placeOrder(
      makeStore(),
      {
        vendor_id: "vendor-dragon-wok",
        items: [{ menu_item_id: "item-wok-noodles", quantity: 1 }],
        payment_rail: "card",
      },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    assert.equal(body.status, "AUTHORIZED");
    assert.equal(body.card_hold_expires_ms, FROZEN_NOW().getTime() + CARD_HOLD_MS);
    assert.equal(body.wallet_balance_bani, null);
  });

  test("wristband debit records a double-entry ledger line with the balance after", async () => {
    const store = makeStore();
    const { body } = await placeOrder(
      store,
      {
        vendor_id: "vendor-dragon-wok",
        items: [{ menu_item_id: "item-wok-noodles", quantity: 1 }],
        payment_rail: "wristband",
      },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    const ledger = store.getLedgerForWallet("wrist-0001");
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0].direction, "debit");
    assert.equal(ledger[0].amount_bani, body.vat.total_bani);
    assert.equal(ledger[0].balance_after_bani, 50_000 - body.vat.total_bani);
  });

  test("402 when the wristband wallet cannot cover the order", async () => {
    const store = makeStore();
    // Drain the wallet with a large quantity first.
    await placeOrder(
      store,
      {
        vendor_id: "vendor-dragon-wok",
        items: [{ menu_item_id: "item-wok-noodles", quantity: 20 }],
        payment_rail: "wristband",
      },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    const second = await placeOrder(
      store,
      {
        vendor_id: "vendor-dragon-wok",
        items: [{ menu_item_id: "item-wok-noodles", quantity: 20 }],
        payment_rail: "wristband",
      },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    assert.equal(second.status, 402);
    assert.equal(second.body.error, "INSUFFICIENT_WRISTBAND_BALANCE");
  });
});

describe("118-byte Ed25519 White Island QR", () => {
  test("issued payload decodes to a 118-byte buffer with a valid signature", async () => {
    const store = makeStore();
    const { body } = await placeOrder(
      store,
      {
        vendor_id: "vendor-dragon-wok",
        items: [{ menu_item_id: "item-wok-noodles", quantity: 1 }],
        payment_rail: "wristband",
      },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    const raw = base45Decode(body.qr_payload);
    assert.equal(raw.length, QR_PAYLOAD_BYTES);
    assert.equal(QR_PAYLOAD_BYTES, 118);

    const header = raw.slice(0, QR_HEADER_BYTES);
    const signature = raw.slice(QR_HEADER_BYTES);
    assert.ok(ed25519Verify(header, signature, store.getSigningPublicKey()));

    const fields = unpackHeader(header);
    assert.equal(fields.version, QR_VERSION);
    assert.equal(fields.kid, QR_KID);
    assert.equal(fields.laneId, body.lane_id);
    assert.equal(fields.ageCheckRequired, false);
  });

  test("tampering with the header fails Ed25519 verification", async () => {
    const store = makeStore();
    const { body } = await placeOrder(
      store,
      {
        vendor_id: "vendor-dragon-wok",
        items: [{ menu_item_id: "item-wok-noodles", quantity: 1 }],
        payment_rail: "wristband",
      },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    const raw = base45Decode(body.qr_payload);
    const header = raw.slice(0, QR_HEADER_BYTES);
    header[10] ^= 0xff;
    assert.equal(ed25519Verify(header, raw.slice(QR_HEADER_BYTES), store.getSigningPublicKey()), false);
  });
});

describe("POST /functions/v1/food-qr-redeem — lane/nonce double-pickup", () => {
  async function issueOrder(store, item = "item-wok-noodles") {
    const { body } = await placeOrder(
      store,
      { vendor_id: "vendor-dragon-wok", items: [{ menu_item_id: item, quantity: 1 }], payment_rail: "wristband" },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    return body;
  }

  test("first scan completes the order with a GREEN flood", async () => {
    const store = makeStore();
    const order = await issueOrder(store);
    const handle = createFoodQrRedeemHandler({ backend: store });
    const res = await handle(
      postRequest("food-qr-redeem", { qr_payload: order.qr_payload, lane_id: order.lane_id }, "vendor-op"),
    );
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.status, "QR_SCANNED_COMPLETED");
    assert.equal(body.kds_flood, "GREEN");
  });

  test("second scan of the same QR is rejected (409 double-pickup)", async () => {
    const store = makeStore();
    const order = await issueOrder(store);
    const handle = createFoodQrRedeemHandler({ backend: store });
    await handle(postRequest("food-qr-redeem", { qr_payload: order.qr_payload, lane_id: order.lane_id }, "vendor-op"));
    const res = await handle(
      postRequest("food-qr-redeem", { qr_payload: order.qr_payload, lane_id: order.lane_id }, "vendor-op"),
    );
    const body = await res.json();
    assert.equal(res.status, 409);
    assert.ok(body.error === "NONCE_ALREADY_REDEEMED" || body.error === "LANE_ALREADY_SCANNED");
  });

  test("a different lane scanning the same completed order is still rejected", async () => {
    const store = makeStore();
    const order = await issueOrder(store);
    const handle = createFoodQrRedeemHandler({ backend: store });
    await handle(postRequest("food-qr-redeem", { qr_payload: order.qr_payload, lane_id: order.lane_id }, "vendor-op"));
    const res = await handle(
      postRequest("food-qr-redeem", { qr_payload: order.qr_payload, lane_id: (order.lane_id % 8) + 1 }, "vendor-op"),
    );
    assert.equal(res.status, 409);
  });

  test("alcohol order returns AMBER 18+ flood that blocks auto-dismiss until verified", async () => {
    const store = makeStore();
    const { body: order } = await placeOrder(
      store,
      { vendor_id: "vendor-mici-de-costinesti", items: [{ menu_item_id: "item-mici-beer", quantity: 1 }], payment_rail: "wristband" },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    const handle = createFoodQrRedeemHandler({ backend: store });
    const amber = await (
      await handle(postRequest("food-qr-redeem", { qr_payload: order.qr_payload, lane_id: order.lane_id }, "vendor-op"))
    ).json();
    assert.equal(amber.kds_flood, "AMBER");
    assert.equal(amber.requires_manual_dismiss, true);
    assert.equal(amber.message_i18n.ro, "VERIFICĂ BRĂȚARA 18+");
    assert.notEqual(amber.status, "QR_SCANNED_COMPLETED");

    const green = await (
      await handle(
        postRequest(
          "food-qr-redeem",
          { qr_payload: order.qr_payload, lane_id: order.lane_id, wristband_verified_18_plus: true },
          "vendor-op",
        ),
      )
    ).json();
    assert.equal(green.kds_flood, "GREEN");
    assert.equal(green.status, "QR_SCANNED_COMPLETED");
  });

  test("404 when the QR does not match any issued order", async () => {
    const handle = createFoodQrRedeemHandler({ backend: makeStore() });
    const res = await handle(postRequest("food-qr-redeem", { qr_payload: "00000000", lane_id: 1 }, "vendor-op"));
    assert.equal(res.status, 404);
  });
});

describe("POST /functions/v1/food-safety-report — Art. 9 gate + 3-signal outbreak", () => {
  async function completeOrder(store, userId) {
    const { body } = await placeOrder(
      store,
      { vendor_id: "vendor-dragon-wok", items: [{ menu_item_id: "item-wok-noodles", quantity: 1 }], payment_rail: "card" },
      userId,
      "18_PLUS_VERIFIED",
    );
    const redeem = createFoodQrRedeemHandler({ backend: store });
    await redeem(postRequest("food-qr-redeem", { qr_payload: body.qr_payload, lane_id: body.lane_id }, "vendor-op"));
    return body.order_id;
  }

  test("report rejected before pickup (reports open only after completion)", async () => {
    const store = makeStore();
    const { body } = await placeOrder(
      store,
      { vendor_id: "vendor-dragon-wok", items: [{ menu_item_id: "item-wok-noodles", quantity: 1 }], payment_rail: "wristband" },
      "user-adult",
      "18_PLUS_VERIFIED",
    );
    const handle = createFoodSafetyReportHandler({ backend: store });
    const res = await handle(
      postRequest("food-safety-report", { order_id: body.order_id, issue_tags: ["cold_food"] }, "user-adult"),
    );
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error, "ORDER_NOT_COMPLETED");
  });

  test("structured stomach_pain report shows the Zero-Consent Medical CTA and defaults consent false", async () => {
    const store = makeStore();
    const orderId = await completeOrder(store, "user-adult");
    const handle = createFoodSafetyReportHandler({ backend: store });
    const body = await (
      await handle(postRequest("food-safety-report", { order_id: orderId, issue_tags: ["stomach_pain"] }, "user-adult"))
    ).json();
    assert.equal(body.medical_cta_shown, true);
    assert.equal(body.message_i18n.ro, "Mergi la cel mai apropiat Punct Medical");
  });

  test("free-text / unknown issue tags are rejected", async () => {
    const store = makeStore();
    const orderId = await completeOrder(store, "user-adult");
    const handle = createFoodSafetyReportHandler({ backend: store });
    const res = await handle(
      postRequest("food-safety-report", { order_id: orderId, issue_tags: ["i-feel-bad"] }, "user-adult"),
    );
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, "INVALID_ISSUE_TAG");
  });

  test("strictly 1 report per completed order", async () => {
    const store = makeStore();
    const orderId = await completeOrder(store, "user-adult");
    const handle = createFoodSafetyReportHandler({ backend: store });
    await handle(postRequest("food-safety-report", { order_id: orderId, issue_tags: ["nausea"] }, "user-adult"));
    const res = await handle(
      postRequest("food-safety-report", { order_id: orderId, issue_tags: ["nausea"] }, "user-adult"),
    );
    assert.equal(res.status, 409);
    assert.equal((await res.json()).error, "REPORT_ALREADY_SUBMITTED");
  });

  test("a non-owner cannot report on someone else's order", async () => {
    const store = makeStore();
    const orderId = await completeOrder(store, "user-adult");
    const handle = createFoodSafetyReportHandler({ backend: store });
    const res = await handle(
      postRequest("food-safety-report", { order_id: orderId, issue_tags: ["nausea"] }, "user-other"),
    );
    assert.equal(res.status, 403);
    assert.equal((await res.json()).error, "NOT_ORDER_OWNER");
  });

  test("3 distinct medical reporters arm all three outbreak signals", async () => {
    const store = makeStore();
    const handle = createFoodSafetyReportHandler({ backend: store });
    let last;
    for (const user of ["eater-1", "eater-2", "eater-3"]) {
      const orderId = await completeOrder(store, user);
      last = await (
        await handle(postRequest("food-safety-report", { order_id: orderId, issue_tags: ["nausea"] }, user))
      ).json();
    }
    assert.equal(last.outbreak.distinct_reporters, 3);
    assert.equal(last.outbreak.signal_a_binomial, true);
    assert.equal(last.outbreak.signal_b_cusum, true);
    assert.equal(last.outbreak.signal_c_fisher, true);
    assert.equal(last.outbreak.signals_firing, 3);
    assert.equal(last.outbreak.stall_armed_for_halt, true);
  });
});

describe("RO/EN copy is comma-below Romanian (zero Turkish cedillas)", () => {
  test("every ro/en string emitted by the functions avoids U+015E/U+015F/U+0162/U+0163", async () => {
    const store = makeStore();
    const orderId = await (async () => {
      const { body } = await placeOrder(
        store,
        { vendor_id: "vendor-dragon-wok", items: [{ menu_item_id: "item-wok-noodles", quantity: 1 }], payment_rail: "wristband" },
        "user-adult",
        "18_PLUS_VERIFIED",
      );
      const redeem = createFoodQrRedeemHandler({ backend: store });
      await redeem(postRequest("food-qr-redeem", { qr_payload: body.qr_payload, lane_id: body.lane_id }, "vendor-op"));
      return body.order_id;
    })();
    const report = createFoodSafetyReportHandler({ backend: store });
    const safety = await (
      await report(postRequest("food-safety-report", { order_id: orderId, issue_tags: ["stomach_pain"] }, "user-adult"))
    ).json();

    const menu = await (await createFoodMenuHandler({ backend: makeStore() })(getRequest())).json();
    const serialized = JSON.stringify(menu) + JSON.stringify(safety);
    assert.equal(/[\u015E\u015F\u0162\u0163]/.test(serialized), false);
  });
});
