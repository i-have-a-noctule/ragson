# Frontend (rag-frontend) Implementation

## Overview

- Turn the placeholder Providers section into a management screen with four parts: connections list and status, create/edit/test/delete, role defaults, and local models (inspect, then confirm, then download with progress).
- Add per-role provider pickers to the Experiment settings and send `providers` with each run.
- Show provenance and cost on results.

The repo is at `/Users/bryanduarte/Documents/proyectos/personales/rag-architectures/rag-frontend`. Stack: Astro 7 + React 19 islands, Tailwind v4, shadcn/ui (new-york), plain `fetch`, no state library.

**Before any UI work, load the `frontend-design` skill and follow `DESIGN.md` (the "Phantom" style).** The repo has uncommitted WIP in `App.tsx`, `sections.ts`, `useSection.ts`, the CommandPalette, and the untracked `ProvidersSection.tsx`. Build on that WIP; do not revert it.

## Files to Modify/Create

- `src/lib/providers/schemas.ts` (new): a hand-mirrored copy of the module 08 and module 09 shapes: `ProviderCapability`, `ProviderRole`, `ProviderSelection`, `ProviderSelections`, `RoleProvenance`, `ProviderTypeView`, `CredentialFieldView`, `ProviderCatalogResponse`, `ConnectionState`, `CapabilityCheck`, `ConnectionStatus`, `ProviderConnectionView`, `CreateProviderConnectionRequest`, `UpdateProviderConnectionRequest`, `ProviderModelOption`, `RoleDefaultsView`, `LocalModelInfo`, `LocalModelState`. Add the header comment "keep in sync with rag-backend application/providers/schemas.py", matching `src/lib/schemas.ts`.
- `src/lib/schemas.ts`:
  - `BatchRequest` (207-213) gains `providers?: ProviderSelections`.
  - `IndexBuildRequest` (298-301) gains `embedding?: ProviderSelection | null`.
  - The preview request gains `embedding`.
  - `RAGResult` (47-61) gains `providers_used: RoleProvenance[]`.
  - `TokenUsage` gains `cost_usd: number | null`.
  - `BatchJobSnapshot` and `EvaluationJob` gain `providers_used`.
- `src/lib/api.ts`:
  - Add the provider functions `getProviderCatalog`, `listProviderConnections`, `createProviderConnection`, `updateProviderConnection`, `deleteProviderConnection`, `testProviderConnection`, `listConnectionModels(connectionId, capability, live)`, `getRoleDefaults`, `updateRoleDefaults`, `listLocalModels`, `inspectLocalModel`, `downloadLocalModel` and `deleteLocalModel`.
  - `request<T>()` (67-73) must support methods and JSON bodies. Extend it only if it doesn't already, and handle 204.
  - Index list, build and delete, and the preview, pass the embedding selection: as query params `embedding_connection_id` and `embedding_model` for GET/DELETE, and in the body for POST.
- `astro.config.mjs` (7-27):
  - In the `/api` proxy, add `configure: (proxy) => proxy.on('proxyReq', (proxyRequest) => { if (adminToken) proxyRequest.setHeader('Authorization', `Bearer ${adminToken}`) })`.
  - `const adminToken = process.env.RAG_ADMIN_API_TOKEN` (or `loadEnv`) is read server-side. Never expose it through `import.meta.env.PUBLIC_*`.
  - Add `RAG_ADMIN_API_TOKEN=` to `.env.example`.
- `src/hooks/useProviders.ts` (new): loads the catalog, connections and defaults in parallel and exposes `refresh()`. After create, update or test, it re-fetches connections. It polls every 2 seconds while any connection has state `unverified` and was updated less than 30 seconds ago, which picks up the result of the background test.
- `src/hooks/useLocalModels.ts` (new): lists models and polls every 1 second while any model is `downloading`, following the polling pattern in `src/hooks/useExperimentRun.ts:48-80`.
- `src/hooks/useConnectionModels.ts` (new): `(connectionId, capability, live)` returns the options. Memoize per key inside the hook instance.
- `src/components/providers/ProvidersSection.tsx`: replace the placeholder with the layout below.
- `src/components/providers/ConnectionCard.tsx` (new)
- `src/components/providers/ConnectionForm.tsx` (new): a dialog for create and edit.
- `src/components/providers/RoleDefaultsPanel.tsx` (new)
- `src/components/providers/LocalModelsPanel.tsx` (new)
- `src/components/providers/LocalModelConfirmDialog.tsx` (new)
- `src/components/providers/ModelCombobox.tsx` (new): shared with the experiment pickers.
- `src/components/providers/StatusBadge.tsx` (new)
- `src/components/experiment/ProviderRolePickers.tsx` (new): mounted inside `ExperimentSettings.tsx`.
- `src/lib/providerSelections.ts` (new): reads and writes localStorage key `rag-arena.provider-selections.v1`. Wrap every access in try/catch, following `src/lib/parameterOverrides.ts:9-36`.
- `src/lib/run/requests.ts` `readBatchRequest` (8-31): include `providers` from the picker state, and omit any role left on "Default".
- `src/components/App.tsx`: in the experiment submit flow (`submitExperiment`, around 86-103), pass the provider selections. Remove the "Nothing here yet." sidebar note for providers (181).
- `src/components/experiment/Pipelines.tsx` (around 527): next to `result.model`, render a compact "Providers" list (role, connection display name or id, model, and a "fallback" tag when `via_fallback`) and the cost (`$0.0012`, or "—" when null).
- `src/components/history/HistorySection.tsx`: show `providers_used` on job details.
- Index build UI (`src/lib/indexes/*` and the knowledge-bases section): add an embedding picker, defaulting to "Server default".

## Implementation Guidelines

### Providers section layout
```
┌ Providers ───────────────────────────────────────────────────────────┐
│ [banner if !secrets_storage_available: "UI secrets disabled — set     │
│  PROVIDER_SECRETS_MASTER_KEYS" + copyable generation command]         │
│ [banner if !admin_token_configured: "Read-only: set ADMIN_API_TOKEN   │
│  and RAG_ADMIN_API_TOKEN"]                                            │
│                                                                       │
│ Role defaults   LLM ▸ OpenRouter (env) · openai/gpt-6-luna   [edit]   │
│                 Judge ▸ uses LLM (fallback) · Embedding ▸ ...         │
│                                                                       │
│ Connections                                   [+ Add connection]      │
│ ┌ OpenRouter (env) ─ env ─ ● ok · checked 2m ago ─────────[Test]┐     │
│ │ llm · embedding · decision      api_key sk-…a1b2               │     │
│ └────────────────────────────────────────────────────────────────┘     │
│ ┌ My vLLM box ─ ui ─ ● degraded ────────────── [Test][Edit][Del]┐     │
│ │ llm ✓ · embedding ✗ "404 model not found"                      │     │
│ └────────────────────────────────────────────────────────────────┘     │
│                                                                       │
│ Local models     Embedding | Rerank        [Add Hugging Face model]   │
│ BAAI/bge-m3  1024d · 8192 tok · 2.3 GB · multilingual · MIT  ● ready  │
│ all-MiniLM-L6-v2 384d · 256 tok · 90 MB · english   [Download]        │
│ nomic-embed-text-v1.5 ⚠ remote code         ▓▓▓▓░░ 312/547 MB         │
└───────────────────────────────────────────────────────────────────────┘
```
- **ConnectionForm:** step 1 picks the provider type from the catalog, grouped as Hosted, Cloud (Azure, Bedrock, Vertex), Compatible, Local runtime (Ollama). Step 2 renders `credential_fields` dynamically:
  - `secret` fields use a password input;
  - `json_secret` fields use a textarea plus a file-drop that reads the file's text client-side;
  - `url` fields use a URL input;
  - capability checkboxes are limited to `capabilities`, and they are editable only when `user_selectable_capabilities` is set (otherwise all are checked, and the user can still uncheck).

  In edit mode, a secret input shows the masked hint as its placeholder. Leaving it empty sends nothing (keep). A "Clear" action on optional secrets sends `null`.
- **Disabled controls.** Env and builtin cards show no Edit or Delete, only a tooltip "Configured from environment variable X". When `admin_token_configured` is false, every write button is disabled with an explanation.
- **LocalModelConfirmDialog:**
  1. On open, call `inspectLocalModel` to get the live size.
  2. Show the model id (linked to `huggingface_url`), capability, dimensions, max tokens, size (live; mark it "approx." when `size_is_approximate`), languages, license and description.
  3. If `requires_remote_code`, show a red warning ("This model runs custom Python code from its repository") and a required checkbox, which sends `accept_remote_code: true`.
  4. The Confirm button calls `downloadLocalModel`.
  5. "Add Hugging Face model" opens an id + capability input, then shows the same dialog through `inspect`.
  6. Delete asks for confirmation.
- **Copy rules:** follow the frontend-design skill. No em-dashes in UI copy, real labels only, no invented numbers.

### Experiment role pickers
- Five rows: LLM, Judge LLM, Embedding, Decision, Rerank. Each row has two controls:
  - a **connection select**, filtered to connections whose `enabled_capabilities` include the role's capability (judge uses `llm`), with first option "Default (<resolved default label>)". The Rerank row also lists llm connections, labeled "(LLM listwise)";
  - a **ModelCombobox**, which loads `listConnectionModels(connectionId, capability, false)` on open. A "Refresh from provider" action reloads with `live=true`, and custom free text is accepted. For a local connection, options with `downloaded=false` are disabled with a "Download in Providers" hint.
- Decision and Rerank show an "Optional" badge.
- The embedding picker shows a warning: "Changing embedding requires an index built with this model". The existing index chips already reflect per-model availability; after the change they receive the embedding query params.
- Persist the choices with `providerSelections.ts`. If a stored connection id no longer exists, drop it silently on load.

### Types (orientative)
```ts
export type ProviderCapability = 'llm' | 'embedding' | 'decision' | 'rerank'
export type ProviderRole = 'llm' | 'judge_llm' | 'embedding' | 'decision' | 'rerank'
export interface ProviderSelection { connection_id: string; model: string }
export type ProviderSelections = Partial<Record<ProviderRole, ProviderSelection>>
export interface RoleProvenance {
  role: ProviderRole; connection_id: string; provider_type: string; model: string; via_fallback: boolean
}
```

## Dependencies

Module 08 (API shapes) and module 09 (request and result contract). shadcn primitives that are already present: dialog, select, input, checkbox, badge, tooltip, progress. Add missing ones through the shadcn CLI that `components.json` already configures, not by hand.

## Integration Notes

- Every write call depends on the dev proxy injecting the token. Without `RAG_ADMIN_API_TOKEN`, writes return 503 or 401. Surface the API `detail` message in a toast or inline error.
- The backend rejects unknown fields (`extra="forbid"`), so the request payloads must match exactly. Omit undefined roles; never send `null` for a role inside `providers`.
