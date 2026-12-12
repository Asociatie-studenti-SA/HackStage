# @stagebuddy/shared

Shared Tier 1 building blocks for StageBuddy, implemented against `docs/SPEC.md`.

| Module | Import | Contents |
| :--- | :--- | :--- |
| Theme | `@stagebuddy/shared/theme/tokens` | `THEMES`, `getThemeTokens(mode)`, `ThemeMode` (`light_plum` default, `night_oled`, `sunlight_hbm`). The only place raw colours may live. |
| Tier gate | `@stagebuddy/shared/tiers` | `ENABLED_TIERS = [1]`, `DOCK_DISPLAY_ORDER = [6, 4, 2, 1, 5, 3]`, `getDockTabs`, `getTabHref`, `getRouteGuardRedirect`, `filterByRequiredTier`, `getNotificationChips`, `getVisibleSettingKeys`, `resolveCampaignId`. |
| Copy | `@stagebuddy/shared/i18n` | `t(locale, key, params)`, `RO_COPY` / `EN_COPY`, `resolveI18nText`, `formatCompactCount`, `toCommaBelow`. Romanian uses comma-below Ș ș Ț ț only. |
| Contracts | `@stagebuddy/shared/contracts` | Tier 1 interfaces (rows, Edge Function and AI Worker payloads) plus matching validators with a Zod-style `parse` / `safeParse` API. |

Every tier helper takes the enabled tier list as an optional last argument, so any N = 1..6 rollout can be evaluated without changing the shipped flag:

```ts
import { getDockTabs, getRouteGuardRedirect } from "@stagebuddy/shared/tiers";

getDockTabs();             // [] -> dock hidden at Tier 1
getDockTabs([1, 2, 3]);    // Hartă, Acasă, Scenă
getRouteGuardRedirect("stagebuddy://map"); // "/"
```

Validators are dependency-free. Each schema is compile-time checked to infer exactly its interface:

```ts
import { editVideoResponseSchema } from "@stagebuddy/shared/contracts";

const result = editVideoResponseSchema.safeParse(json);
if (!result.success) console.warn(result.error.issues);
```

## Checks

Sources are TypeScript run directly by Node's built-in type stripping (Node >= 22.18), so no build step is needed.

```sh
npm install            # dev-only: typescript, @types/node
npm test               # node --test
npm run typecheck      # tsc, no emit
```

From the repo root: `npm run test:shared`.
