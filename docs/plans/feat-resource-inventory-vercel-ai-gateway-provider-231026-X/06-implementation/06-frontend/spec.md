# Frontend Implementation

## Overview

This module makes `vercel_ai_gateway` appear in the Models screen with its brand mark and a sensible rank. Everything else (display name, credential fields, docs link, model options) already comes from the server, so no component changes.

## Files to Modify/Create

- `apps/web-frontend-ui/src/shared/api/schema.gen.ts`: regenerate it with `pnpm --filter web-frontend-ui generate:api` after module 01. The `ProviderType` union (`:2868`) gains `"vercel_ai_gateway"`. Never hand-edit.
- `apps/web-frontend-ui/public/logos/vercel.svg` (new): Vercel's official triangle mark, from Vercel's brand assets (vercel.com/geist/brands). Make it single-colour so `mono` tinting works: `fill="currentColor"`, or match how the existing mono SVGs such as `openrouter.svg` are authored.
- `apps/web-frontend-ui/src/features/providers/model/provider-logos.ts`:
  - `PROVIDER_LOGOS` (`:18`): add `vercel_ai_gateway: mono("vercel"),` after `openrouter`.
  - `MODEL_CREATOR_LOGOS` (`:44`): add entries only for gateway creator slugs that are missing and have an existing logo file (e.g. `xai: mono("xai")`, `alibaba: color("alibaba")`, `amazon: color("aws")`, `meta: color("meta")`, `mistral: color("mistral")`), checked against the current keys.
- `apps/web-frontend-ui/src/features/providers/model/provider-popularity.ts`:
  - `PROVIDER_POPULARITY` (`:4`): insert `"vercel_ai_gateway"` right after `"openrouter"`.
  - `MODEL_CREATOR_LABELS` (`:70`) and `MODEL_CREATOR_POPULARITY` (`:31`): add the missing gateway creator slugs (`xai`, `alibaba`, `meta`, `mistral`, `moonshotai`, `zai`, …) only where absent. Labels use the lab's own spelling.

## Implementation Guidelines

- This is a data-only change. It follows `project-architecture.md`: rule 7 (generated wire types), rule 14 (logos are the vendors' official SVG marks in `public/logos/`, drawn by `BrandLogo`, with a `mono` mark taking the text colour) and rule 16 (homogeneity: the same shape as the `openrouter` entries).
- `connection-form.ts` `PROVIDER_GROUPS` needs no change. The provider lands in the "Hosted" group by default, like OpenRouter.
- Existing Vitest suites `provider-popularity.test.ts` and `provider-inventory.test.ts` must keep passing. A popularity test that pins the full order may need the new entry.
- Verify in the running app (`make dev-web` with the backend on :8000 and `AI_GATEWAY_API_KEY` set):
  - Models screen → the Vercel AI Gateway connection shows the mark.
  - The LLM tab lists catalog models with prices and context.
  - The Embedding and Rerank tabs list their models.
  - "Refresh live" works with a valid key and shows the API error with an invalid one.

## Dependencies

- Module 01 (the enum, needed to regenerate the schema).
- Modules 04/05 for meaningful model lists during the manual check.

## Integration Notes

- The pre-push hook (`make check-api-contract`) fails if `schema.gen.ts` is stale or `tsc` fails. `PROVIDER_LOGOS` is an exhaustive `Record<ProviderType, …>`, so a missing entry is a type error, not a runtime one.
- `modelCreatorOf` already parses `creator/model`, so gateway ids get creator grouping, logos and labels with no new code.
