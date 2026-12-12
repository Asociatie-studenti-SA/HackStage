/**
 * Public barrel exporting all 8 Supabase Tier 1 Edge Function handlers,
 * the unified HTTP router, backend adapters, and sandbox store helpers.
 */

export { resolveBackend, readEnvVar } from "./_shared/backend.ts";
export { createFunctionsRouter } from "./_shared/router.ts";
export { DEFAULT_SANDBOX_USER_ID, ORGANIZER_TENANT_ID, createSandboxSeedData } from "./_shared/sandbox-seed.ts";
export {
  createSandboxStore,
  getDefaultSandboxStore,
  resetDefaultSandboxStore,
  type SandboxStore,
  type SandboxStoreOptions,
} from "./_shared/sandbox-store.ts";
export { createSupabaseRestAdapter, type SupabaseAdapterConfig } from "./_shared/supabase-adapter.ts";
export { deriveVideoIsPublic, computeAgeYears, parseIsoCalendarDate } from "./_shared/validation.ts";
export * from "./_shared/types.ts";

export { createFeedHandler, handler as feedHandler } from "./feed/index.ts";
export { createTemplatesHandler, handler as templatesHandler } from "./templates/index.ts";
export { createEngageHandler, handler as engageHandler } from "./engage/index.ts";
export { createFollowHandler, handler as followHandler } from "./follow/index.ts";
export { createUserSettingsHandler, handler as userSettingsHandler } from "./user-settings/index.ts";
export {
  createMarkNotificationsReadHandler,
  handler as markNotificationsReadHandler,
} from "./mark-notifications-read/index.ts";
export { createDeleteAccountHandler, handler as deleteAccountHandler } from "./delete-account/index.ts";
export { createLinkTicketHandler, handler as linkTicketHandler } from "./link-ticket/index.ts";
