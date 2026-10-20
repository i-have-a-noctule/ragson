# web-frontend-ui architecture

This document is the contract for every change in `apps/web-frontend-ui`. Check a change against it before you call the change done. If a change needs to break a rule, update this document in the same change and explain why.

The app uses a **screaming architecture**: the top-level folders name the RAG domains (experiments, datasets, knowledge bases), not React concepts (components, hooks, utils). The domain nouns are the same ones `rag_server` uses for its API routers, so a backend change in `rag_server/api/<domain>` maps to exactly one folder here.

## Stack

| Concern | Tool |
|---|---|
| Build / dev server | Vite (port 5174, proxies `/api` to `rag_server`) |
| Routing | TanStack Router, file-based (`src/routes/`) |
| Server state | TanStack Query |
| HTTP client | `openapi-fetch`, typed by `openapi-typescript` |
| Validation of non-wire input | zod |
| UI primitives | shadcn (Radix) + Tailwind, tokens from the root `DESIGN.md` |
| Lint / format | Biome |
| Tests | Vitest + Testing Library |

## Layers

Dependencies flow one way, top to bottom. A layer imports only the layers below it. This mirrors `rag_server`'s `main → api → composition → application → infrastructure → config`.

```
app/        composition root: router, query client, app shell
  ↓
routes/     thin URL adapters: params, search validation, loader prefetch
  ↓
features/   one folder per backend domain: queries, domain logic, UI
  ↓
shared/     domain-free code: HTTP client, design-system UI, formatting
```

## Folder structure

```
src/
  app/
    main.tsx                      mounts the app
    router.ts                     createRouter + router context
    query-client.ts               the single QueryClient
    shell/                        SectionRail, ContextColumn, CommandPalette, WorkspaceBar, sections.ts
  routes/
    __root.tsx
    index.tsx                     redirects to /playground
    playground.tsx
    strategies.tsx
    providers.tsx
    infrastructure.tsx
    history/                      index.tsx, $executionId.tsx
    knowledge-bases/              index.tsx, $knowledgeBaseId.tsx
    datasets/                     index.tsx, $datasetId.tsx
    experiments/                  index.tsx, $experimentId.tsx
  features/
    playground/                   /rag/execute, /rag/batch
    strategies/                   /rag/strategies/parameters
    knowledge-bases/              /knowledge-bases/*
    history/                      /history
    providers/                    /providers/*
    infrastructure/               /infrastructure/*
    datasets/                     /datasets/*
    experiments/                  /experiments/*
  shared/
    api/                          client.ts, schema.gen.ts, api-error.ts, polling.ts
    ui/                           shadcn primitives + design-system composites (StatusPill, Alert, ConfirmButton)
    lib/                          format.ts, latency.ts, cn.ts
    hooks/                        useDebouncedValue.ts, useKeyboardShortcuts.ts
    styles/                       tokens.css
```

### Domain map

| Feature | Backend router | Legacy `apps/web` section |
|---|---|---|
| `playground` | `rag_server/api/rag` (execute, batch) | Playground |
| `strategies` | `rag_server/api/rag` (strategies/parameters) | Settings |
| `knowledge-bases` | `rag_server/api/knowledge_bases` | Knowledge bases (chunking) |
| `history` | `rag_server/api/history` | History |
| `providers` | `rag_server/api/providers` | Providers |
| `infrastructure` | `rag_server/api/infrastructure` | Infrastructure |
| `datasets` | `rag_server/api/datasets` | Datasets |
| `experiments` | `rag_server/api/experiments` | Experiments |

A new backend router gets a new feature folder and, if it has a screen, a new route. Name the feature with the backend's noun, spelled out, in kebab-case.

## Feature anatomy

Every feature has the same shape, even when a folder holds a single file:

```
features/experiments/
  api/
    experiment-queries.ts         queryOptions + query key factory
    experiment-mutations.ts       mutation hooks, invalidate the feature's root key
  model/
    experiment-types.ts           aliases of generated wire types
    experiment-status.ts          pure domain logic
    experiment-status.test.ts     tests next to the logic
  ui/
    ExperimentsPage.tsx           page component rendered by the route
    ExperimentList.tsx
    ExperimentDetail.tsx
  index.ts                        the feature's public surface
```

| Folder | Holds | Never holds |
|---|---|---|
| `api/` | `queryOptions()`, key factories, mutation hooks, the only `api.GET/POST/...` calls | JSX, formatting |
| `model/` | Type aliases, pure functions, constants, wire-contract names | React, network calls |
| `ui/` | Components that render model data and call `api/` hooks | Network calls, business rules |
| `index.ts` | Named exports of what other layers may use | `export *`, internals |

## Backend connection

- **Transport.** The browser calls `/api/...`. In development the Vite proxy forwards to `RAG_API_URL` and adds `Authorization: Bearer $RAG_ADMIN_API_TOKEN` server-side, so the token never reaches the bundle. `rag_server` has no CORS middleware, so the app never calls the backend origin directly.
- **Types.** `shared/api/schema.gen.ts` is generated from `create_app().openapi()` by `pnpm generate:api`. It is the only source of wire types. Never edit it by hand.
- **Client.** `shared/api/client.ts` creates the single `openapi-fetch` client. `shared/api/api-error.ts` registers a middleware that turns failed responses into `ApiError` with a readable message (backend unreachable, backend outdated, FastAPI `detail`, validation issues).
- **Loading.** Each query is defined once with `queryOptions()`. Route loaders call `queryClient.ensureQueryData(...)`. Components read the same definition with `useSuspenseQuery(...)` or `useQuery(...)`.
- **Background jobs.** Batch runs, experiments, index builds, connection tests, model downloads and database copies are polled with `refetchInterval: (query) => isTerminal(query.state.data?.status) ? false : INTERVAL_MS`. The `isTerminal` helper lives in `shared/api/polling.ts`.

## Rules

1. **Scope Rule.** Code used by one feature lives inside that feature. It moves to `shared/` on its second use by another feature, not before. Code that is shared but domain-specific (a provider picker, a scorecard table) stays in its owning feature and is exported from that feature's `index.ts`.
2. **Screaming names.** Feature folders use the backend's domain nouns, spelled out (`knowledge-bases`, never `kb`). File names state their business purpose (`experiment-status.ts`, not `utils.ts`). No `helpers/`, `common/`, `misc/` or `types/` folders.
3. **One-way dependencies.** `app → routes → features → shared`. `shared/` never imports `features/`, `routes/` or `app/`. `features/` never imports `routes/` or `app/`.
4. **Public API only.** Code outside a feature imports `@/features/<name>`, never `@/features/<name>/<folder>/...`. Each feature has exactly one `index.ts`, with named exports and no `export *`. Feature-to-feature imports must not form a cycle.
5. **Thin routes.** A route file contains `validateSearch` (zod), a `loader` that prefetches with `ensureQueryData`, and the feature page component. No fetching, no business logic, no markup beyond rendering the page.
6. **One network door.** Only `shared/api/client.ts` creates the client. Only `features/*/api/` calls it. Components consume query and mutation hooks, never the client.
7. **Generated wire types.** Wire types are aliases in `model/*-types.ts`, e.g. `type Experiment = components["schemas"]["Experiment"]`. Never hand-write an interface that mirrors a backend model. After a backend API change, run `pnpm generate:api` and fix the type errors it produces.
8. **Zod for input the backend does not type.** Use zod for route search params, form values, imported files (dataset import) and anything read from `localStorage`. Do not wrap generated wire types in zod.
9. **State placement.** Server state lives in TanStack Query. State that should survive a reload or be shareable by link (selected experiment, baseline, active tab, filters) lives in route search params. Ephemeral UI state lives in `useState`. Do not add a global store unless one of these three cannot hold the state.
10. **Query keys.** Each feature has one key factory rooted at its name: `['experiments']`, `['experiments', 'list']`, `['experiments', 'detail', experimentId]`. Mutations invalidate their feature's root key, plus any other feature key they change.
11. **No manual polling.** No `setTimeout` or `setInterval` loops for server data. Use `refetchInterval` with a terminal-status predicate.
12. **Pure logic in `model/`, tested next to it.** `ui/` renders only. Non-trivial logic (a branch, a loop, a parser) in `model/` has a Vitest test beside it.
13. **Wire contracts are named constants.** Trace step names (`retrieve.vector`, `fuse.reciprocal_rank_fusion`, `rerank.llm`, …) are a contract with the backend (see the root `AGENTS.md`). Keep them as named constants in `features/playground/model`. Scores are in `[0, 1]`, higher is better.
14. **Design system.** Styling uses the role tokens in `shared/styles/tokens.css` and follows the root `DESIGN.md`. shadcn primitives live in `shared/ui` and are themed through those tokens, not restyled per feature.
15. **One import alias.** Import with `@/...`. Do not use `#/...` or relative paths that climb out of a feature (`../../`).
16. **Homogeneity.** A new feature copies an existing feature's shape. If a better pattern appears, change it in this document first and migrate every feature, rather than mixing patterns.

## Enforcement

| Rule | Enforced by | Status |
|---|---|---|
| 3, 4, 15 | Import-boundary lint (Biome `noRestrictedImports` with per-folder overrides, or dependency-cruiser) | Not wired yet |
| 7 | CI regenerates `schema.gen.ts` and fails on `git diff` | Not wired yet |
| 12 | `pnpm test` | Active |
| Formatting, recommended lint | `pnpm check` (Biome) | Active |
| 1, 2, 5, 6, 8–11, 13, 14, 16 | Review against this document | Manual |

When a rule moves from "Not wired yet" to active, update this table.

## Porting from `apps/web`

| Legacy location | New location |
|---|---|
| `components/<section>/*.tsx` | `features/<domain>/ui/` |
| `lib/<domain>/*.ts` | `features/<domain>/model/` |
| `hooks/use<Domain>.ts` | `features/<domain>/api/` (as `queryOptions` + mutation hooks) |
| `lib/api.ts` | Split across `features/*/api/`; error handling moves to `shared/api/api-error.ts` |
| `lib/<domain>/schemas.ts` (hand-written interfaces) | Deleted; replaced by aliases of `schema.gen.ts` |
| `components/shell/*`, `hooks/useSection.ts` | `app/shell/`; hash sections become routes |
| `components/shared/*` | `shared/ui/` if domain-free, otherwise the owning feature |
| `components/ui/*` | `shared/ui/` |

## Change checklist

- [ ] The change lives in the feature named after the backend domain it touches.
- [ ] No import crosses a layer upward or reaches into another feature's internals.
- [ ] Route files only validate, prefetch and render.
- [ ] Network calls happen only in `features/*/api/`.
- [ ] No hand-written interface duplicates a backend model.
- [ ] Polling uses `refetchInterval`.
- [ ] New logic in `model/` has a test next to it.
- [ ] Styling uses tokens from `DESIGN.md`.

## Open decisions

- **Production proxy.** The Vite proxy only exists in `vite dev`; `vite build` outputs static files. Production needs a server in front of the bundle that forwards `/api` and adds the admin token, as the Astro server did.
