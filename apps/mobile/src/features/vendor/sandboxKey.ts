import { hexToBytes } from "../../../../../packages/shared/src/food/qrCodec.ts";

/**
 * Sandbox Ed25519 verification point for kid=1 (public half only).
 * Matches supabase/functions/food-menu/store.ts SANDBOX_QR_SEED; the vendor tablet
 * never holds signing material, only this 32-byte public value.
 */
export const KDS_SANDBOX_KID = 1;
export const KDS_SANDBOX_PUBKEY_HEX =
  "aa7518e1f2e3eaa581a57a6d1765590718716350a98d5fcd1e6e3d1e66630184";

export function getKdsSandboxPubkey(): Uint8Array {
  return hexToBytes(KDS_SANDBOX_PUBKEY_HEX);
}
