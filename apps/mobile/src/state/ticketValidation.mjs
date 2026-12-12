const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const SANDBOX_TICKET_REGISTRY = new Map([
  ["SB-GA-2026", { id: "tkt_sb_ga_2026", tier: "GA", status: "VALID" }],
  ["SB-PROM-2026", { id: "tkt_sb_prom_2026", tier: "PROMENADE", status: "VALID" }],
  ["SB-VIP-2026", { id: "tkt_sb_vip_2026", tier: "VIP", status: "VALID" }],
  ["SB-BACKSTAGE-2026", { id: "tkt_sb_backstage_2026", tier: "BACKSTAGE", status: "VALID" }],
  ["SB-MINOR-2026", { id: "tkt_sb_minor_2026", tier: "GA", status: "VALID" }],
  ["SB-CANCELED-2026", { id: "tkt_sb_canceled_2026", tier: "GA", status: "CANCELED" }],
  ["SB-REFUND-2026", { id: "tkt_sb_refund_2026", tier: "GA", status: "REFUND_REQUESTED" }],
  ["SB-TRANSFERRED-2026", { id: "tkt_sb_transferred_2026", tier: "GA", status: "TRANSFERRED" }],
]);

export function parseIsoDate(dobIso) {
  if (typeof dobIso !== "string") {
    return null;
  }
  const trimmed = dobIso.trim();
  const match = ISO_DATE_RE.exec(trimmed);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function computeAgeYears(dobIso, referenceDate = new Date()) {
  const parsed = parseIsoDate(dobIso);
  if (!parsed) {
    return null;
  }
  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();

  let age = refYear - parsed.year;
  if (refMonth < parsed.month || (refMonth === parsed.month && refDay < parsed.day)) {
    age -= 1;
  }
  if (age < 0 || age > 120) {
    return null;
  }
  return age;
}

export function isMinorUnder16(dobIso, referenceDate = new Date()) {
  const age = computeAgeYears(dobIso, referenceDate);
  return age !== null && age < 16;
}

function resolveSandboxTicketRecord(rawCode) {
  const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
  if (!code) {
    return null;
  }
  const exact = SANDBOX_TICKET_REGISTRY.get(code);
  if (exact) {
    return exact;
  }
  if (/^BP26-(GA|PROMENADE|VIP|BACKSTAGE)-[A-Z0-9]{4,}$/.test(code)) {
    const tier = code.split("-")[1];
    return {
      id: `tkt_${code.toLowerCase().replace(/[^a-z0-9]/g, "_")}`,
      tier,
      status: "VALID",
    };
  }
  return null;
}

export function linkTicketSandbox(request, referenceDate = new Date()) {
  const ticketCode = typeof request?.ticket_code === "string" ? request.ticket_code.trim() : "";
  const dob = typeof request?.dob === "string" ? request.dob.trim() : "";
  const consentToken =
    typeof request?.parental_consent_token === "string"
      ? request.parental_consent_token.trim()
      : "";

  const age = computeAgeYears(dob, referenceDate);
  if (!ticketCode || age === null) {
    return {
      status: 400,
      ok: false,
      error: "INVALID_INPUT",
    };
  }

  const record = resolveSandboxTicketRecord(ticketCode);
  if (!record) {
    return {
      status: 404,
      ok: false,
      error: "TICKET_NOT_FOUND",
    };
  }

  if (record.status !== "VALID") {
    return {
      status: 409,
      ok: false,
      error: "TICKET_NOT_VALID",
    };
  }

  if (age < 16 && consentToken.length < 4) {
    return {
      status: 403,
      ok: false,
      error: "PARENTAL_CONSENT_REQUIRED",
    };
  }

  const isAdult = age >= 18;
  return {
    status: 200,
    ok: true,
    linked: true,
    claims: {
      ticket_id: record.id,
      ticket_tier: record.tier,
      is_adult_18_plus: isAdult,
      age_tier: isAdult ? "18_PLUS_VERIFIED" : "MINOR_OR_UNVERIFIED",
      parental_consent_ok: age >= 16 || consentToken.length >= 4,
      app_role: "attendee",
    },
  };
}

export async function linkTicketWithTransport(request, options = {}) {
  const { endpointUrl, accessToken, fetchImpl, referenceDate } = options;

  if (typeof endpointUrl === "string" && endpointUrl.trim().length > 0 && typeof fetchImpl === "function") {
    try {
      const headers = { "Content-Type": "application/json" };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }
      const response = await fetchImpl(endpointUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          ticket_code: request.ticket_code,
          dob: request.dob,
          ...(request.parental_consent_token
            ? { parental_consent_token: request.parental_consent_token }
            : {}),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.ok && payload && payload.linked === true && payload.claims) {
        return {
          status: response.status,
          ok: true,
          linked: true,
          claims: payload.claims,
        };
      }
      return {
        status: response.status || 400,
        ok: false,
        error: typeof payload?.error === "string" ? payload.error : "NETWORK_ERROR",
      };
    } catch {
      return {
        status: 503,
        ok: false,
        error: "NETWORK_ERROR",
      };
    }
  }

  return linkTicketSandbox(request, referenceDate);
}
