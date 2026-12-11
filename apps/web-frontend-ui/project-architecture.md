# web-frontend-ui architecture

This document is the contract for every change in `apps/web-frontend-ui`. Check a change against it before you call the change done. If a change needs to break a rule, update this document in the same change and explain why.

The app uses a **screaming architecture**: the top-level folders name the RAG domains (experiments, testsets, knowledge bases), not React concepts (components, hooks, utils). The domain nouns are the same ones `rag_server` uses for its API routers, so a backend change in `rag_server/api/<domain>` maps to exactly one folder here.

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
    main.tsx                      mounts the app, imports the global stylesheet
    router.ts                     createRouter + router context; AppShell wraps the matched routes (InnerWrap)
    query-client.ts               the single QueryClient
    shell/                        AppShell, SectionRail (+ rail-state.ts), CommandPalette, WorkspaceBar, sections.ts, useConsoleSignals (+ console-signals.ts: the sidebar status lines and top bar health LEDs)
  routes/
    __root.tsx                    router context type, the session guard (beforeLoad), devtools in development
    index.tsx                     redirects to /experiments
    setup.tsx, sign-in.tsx        the gate screens, outside the console shell
    account/                      password.tsx (change password, opened from the account menu)
    strategies.tsx
    providers/                    index.tsx, roles/$role.tsx, connections/$connectionId.tsx
    infrastructure/               index.tsx, stores/$kind.tsx, connections/$connectionId.tsx
    knowledge-bases/              index.tsx, $knowledgeBaseId.tsx, new.tsx, new-index.tsx
    testsets/                     index.tsx, generate.tsx, $testsetId.tsx
    experiments/                  index.tsx, new.tsx, $experimentId.tsx
    mcp.tsx
  features/
    health/                       /health (the rail's backend status)
    auth/                         /auth/* (session, setup, sign-in, sign-out, password)
    strategies/                   /rag/strategies/parameters
    knowledge-bases/              /knowledge-bases/*
    providers/                    /providers/*
    infrastructure/               /infrastructure/*
    testsets/                     /testsets/*
    experiments/                  /experiments/*
    mcp/                          /mcp/status (the MCP server, its tools and the hosts that called it)
  shared/
    api/                          client.ts, schema.gen.ts, api-error.ts, errors.ts, polling.ts
    ui/                           shadcn primitives (button, input, textarea, label, select, popover, command, table, collapsible, slider, sidebar, sheet, tooltip, separator, skeleton) + design-system composites (StatusPill, Alert, ConfirmButton, OptionCheckbox, PlaybackLabel, Loader, ProgressBar, StepBar, BrandLogo, SettingCard, CompactSetting, PageHeader, StatTile, Panel (PanelGrid, Panel, Meter), Section, SideDrawer, EmptyState, IconButton, CopyPromptButton, DemoTag), explainer/ (ExplainerPlayer and explainer-drawing: the engine of the animated explainers), css-custom-properties.d.ts
    lib/                          format.ts, motion.ts, stored-value.ts, cn.ts, connection-status.ts, platform.ts, records.ts, number-range.ts, set-membership.ts, vector-bars.ts, progress.ts, shuffled-cycle.ts, explainer-tweens.ts, explainer-text.ts, demo-records.ts
    hooks/                        useDebouncedValue.ts, useKeyboardShortcuts.ts, useIsMobile.ts, useNow.ts, useRotatingMessage.ts, useCopyText.ts
    styles/                       index.css (entry), global.css, tokens.css, base/shell/controls/feedback/tags css, sections/*.css
```

A route file is a level 1 section screen (`index.tsx`) or a level 2 child screen of that section (`DESIGN.md` section 6, "Navigation levels"). A detail, an editor or a chooser with its own actions is a child route (`$id.tsx`, `stores/$kind.tsx`), never a drawer. `$knowledgeBaseId.tsx` is the details screen of one knowledge base: its state and totals, then three underline tabs in `?tab=` (`model/knowledge-base-detail-tabs.ts`): Files (the default: the bundle browser, which opens on the first uploaded file and counts the documents apart from the generated files, where an uploaded file shows its metadata, its parsed preview and a Download original link (`model/asset-file-view.ts`), how each kind of file was read, the last ingestion and Add documents), Indexes (the index `DataTable`, one row per index and vector store, with its Vector store column; a notice names each failing vector store, whose indexes the server does not list; and Build index) and Details (name, description, language, the fixed facts and Delete). A problem in the attention alert links to the tab that fixes it; `new.tsx` is the guided creation wizard (Source, Organise, Review bundle, Chunking, Build index). It creates a knowledge base from documents or an imported OKF bundle, or adds documents to an uploaded one (`?knowledgeBaseId=`); `?step=chunking` marks a published knowledge base whose chunking and first index are still being chosen. `new-index.tsx` is the index builder for an existing knowledge base (`?knowledgeBaseId=`): chunking strategy, parameters, the table strategy when the knowledge base holds a spreadsheet, embedding and where the index goes (the default index or a new one, and the vector store connection: the default store first, with a notice and Copy prompt to add a second store when only one works, `ui/VectorStorePicker.tsx`), then the live build status. Every "build an index" action (the Build index action on a ready row of the Knowledge bases table, the Indexes tab of the details screen) links to it, and the Indexes tab sends `from=details` so Back returns there, because a form that long does not belong in a drawer. The default index chooser drawer only picks the default index; it never links to this screen.

The Experiments section compares contenders. `experiments/index.tsx` lists the saved experiments in a `DataTable` filtered by knowledge base (`?knowledgeBase=`); the Contenders column lists each contender by name (`ExperimentSummary.contender_names`, `model/contender-summary.ts`), and the selection bar compares two experiments or deletes any (`POST /experiments/batch-delete`). `experiments/new.tsx` is a two-step form on one screen, with the step in component state; the draft is not saved, so leaving it asks first (`useBlocker`). Step 1 asks for the name, the knowledge base (each choice shows its ready indexes over every embedding model and its test sets; a knowledge base without a test set links to `/testsets/new?knowledgeBaseId=`) and the testset, with the parallel runs under an Advanced collapsible (`missingSetupReasons` in `model/run-readiness.ts` gates Continue). Step 2 opens with two contenders and shows the estimated model calls beside the run plan (`modelCallEstimate` in `model/run-plan.ts`). Each contender (`model/contender-draft.ts`) is one line with its name, which says what it changes (`contenderName`, editable), its Baseline tag and its changed count; one contender is open at a time. An open contender shows its architecture as a `Select`, its name field, then its pipeline drawn stage by stage, with every setting under the stage it tunes (`model/contender-pipeline.ts`) through `shared/ui/CompactSetting`. The pipeline opens with a Query column when the architecture supports query enrichment (`catalog.enrichment_techniques`): a switch per technique from `GET /rag/query-enrichment`, the settings of each technique that is on and the enrichment model (`model/query-enrichment-draft.ts`). The info button of a switch opens the Query enrichment drawer (`QueryEnrichmentExplainer` from `strategies`, level 3) at that technique; its `primary` footer action turns the technique on for the contender that opened it. Each contender has its own index, parameters and language model. An index is searched only with the embedding model it was built with, in the vector store that holds it, so the Index picker lists every ready index as `index · embedding model · vector store` (`GET /knowledge-bases/{id}/indexes?every_embedding_model=true`, `model/contender-index.ts`) and sets all three; an index outside the default vector store adds the store name to the contender name. The first contender is the baseline; Set as baseline moves a contender to the front (`movedToFront`). Add contender adds one more of the last architecture, and Add a sweep copies one contender once per value of one numeric setting (`readSweepValues`, `sweepContenders`). `experiments/$experimentId.tsx` is the result, and every visit opens on Overview. Its header holds the status and one line of facts, the Compare with picker (`?compare=`, which opens the two-experiment comparison) and Re-score, a `ConfirmButton` because it spends money. Failed runs are named in an alert with their contender, question and error (`model/failed-runs.ts`). The figure strip shows the best quality with its gap over the baseline, the fastest, the cheapest and the answers scored. Then seven underline tabs in `?view=` (`model/result-views.ts`); the tie-break switch sits at the right of the tab row on the views it changes (Overview, Categories). Every view names contenders by their name (`contenderNamesOf` in `model/contender-labels.ts`), never by a number. Overview opens with the verdict: who answers best and by how much over the baseline, the fastest, the cheapest and the best balance, then every contender ranked by quality (`model/verdict.ts`); it is the one ranking on the screen. Then Evidence: the price of quality plots the quality of each contender against its cost or its latency (`?axis=`, cost by default when a contender reports one), marks the frontier and prices each step up it (the report frontiers, drawn by `model/price-chart.ts`). Then Head to head: the share of cases the row wins against the column (the report rivalries, `model/win-rate-matrix.ts`); a pairing between 45% and 55% is even (`pairingResultOf`) and only a clear win is violet. Scoreboard groups every scorecard metric by what it measures (`model/scoreboard-columns.ts`). An info button on each Scoreboard header, on the Categories metric and on the Head to head heading, and the How metrics work and How we pick a winner text buttons, open the Metric explainer drawer (`?explain=`, level 3): the animated scene of the core metrics, then how it works, its formula, a worked example, Good for and Watch out for (`model/metric-explainers.ts`, with the numbers of `model/metric-explainer-sample.ts`, which mirrors the server formulas). Latency has the Latency by stage chart and the mean, p50, p90 and p99 per component (`model/stage-latency.ts`, `model/latency-statistics.ts`). Categories compares one metric (`?metric=`) and the win rate per testset category (`model/category-comparison.ts`), one table above the other. Questions is a grid of every question with the Correct score of each contender as a percentage, filtered (`?questions=`: all, contenders disagree, baseline not right, nobody right) and ordered (`?order=`: testset order or hardest first). Compare on a row opens a drawer (`?question=`) with the question, the expected answer and the answer of every contender side by side, rendered from Markdown (`model/answer-markdown.ts`), each with its judge scores, metrics, passages and stage times in a collapsible (`model/question-inspector.ts`). A duel goes to the higher judge score when the gap is `QUALITY_MARGIN` or more, else to the tie-break; a case the judge could not score is not judged and leaves the win rate. The tie-break lives in `?tie=` and the open pairing in `?duel=`; a head to head cell opens the cases of that pairing in a drawer, each case with the quality of both answers before the tie-break reason. Setup shows what each contender ran with: the settings shared by every contender (knowledge base, test set, baseline, judge, parallel runs and the run tuning), then one table with a column per contender, grouped as Architecture, Index (with its embedding model, its vector store, "Not recorded" for an experiment saved before stores per index, its chunking and its chunks as the knowledge base holds them now), Query enrichment, Parameters, Models and Prompts; a setting that differs from the baseline is violet and each contender heads its column with its changed count (`model/contender-setup.ts`). Details holds the name (Rename, `PATCH /experiments/{id}`), the judge record, the models and stores used, and Delete (`DELETE /experiments/{id}`). Back returns where the screen was opened: the test set editor (`?fromTestset=`), else the filtered list (`?knowledgeBase=`); from a comparison it returns to the experiment.

The MCP section (`mcp.tsx`, the Agents group) tells the user how to connect a coding agent to the MCP server of `apps/agent-interface`. `GET /mcp/status` reads the MCP server's `GET /status` and keeps every client it reports in the `mcp_clients` table; the server decides Active (a call in the last 15 minutes) or Seen, so the screen, the rail line and the MCP LED of the top bar agree. The screen holds the figure strip (Server, Active hosts, Known hosts, Tools) and three underline tabs in `?tab=`: Connect (the server URL, then the host list beside the steps of the selected host in `?host=`, from `model/mcp-hosts.ts`; `model/host-connection.ts` matches each raw client name to a host, and an unknown one goes to Other), What to ask (`model/example-prompts.ts`) and Tools (a `DataTable` of the live tools). A selected host that never called polls the status every 2 s until its first call. The code block with Copy (`ui/CodeSnippet.tsx`) stays in the feature until a second feature needs it.

### Domain map

| Feature | Backend router |
|---|---|
| `health` | `rag_server/api/health` |
| `auth` | `rag_server/api/auth` |
| `strategies` | `rag_server/api/rag` (strategies/parameters) |
| `knowledge-bases` | `rag_server/api/knowledge_bases` |
| `providers` | `rag_server/api/providers` |
| `infrastructure` | `rag_server/api/infrastructure` |
| `testsets` | `rag_server/api/testsets` |
| `experiments` | `rag_server/api/experiments` |
| `mcp` | `rag_server/api/mcp` |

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

- **Transport.** The browser calls `/api/...`. In development the Vite proxy forwards to `RAG_API_URL` and adds no credential. `rag_server` has no CORS middleware, so the app never calls the backend origin directly, and the session cookie stays first-party.
- **Session.** Every route except `/health` and `/auth/*` needs the `ragson_session` cookie (an HttpOnly signed JWT that `POST /auth/sign-in` and `POST /auth/setup` set) or the `ADMIN_API_TOKEN` bearer header, which is for scripts only. The root route's `beforeLoad` reads `GET /auth/session` and redirects to `/setup` or `/sign-in` (`authRedirectFor` in `features/auth`). A `401` from any query or mutation reloads the page at `/sign-in?redirect=…` through the cache handlers in `app/query-client.ts`, which also empties the query cache; a mutation that shows its own `401` (sign-in) sets `meta: OWNS_UNAUTHORIZED`.
- **Types.** `shared/api/schema.gen.ts` is generated from `create_app().openapi()` by `pnpm generate:api`. It is the only source of wire types. Never edit it by hand.
- **Client.** `shared/api/client.ts` creates the single `openapi-fetch` client. `shared/api/api-error.ts` registers a middleware that turns failed responses into `ApiError` with a readable message (backend unreachable, backend outdated, FastAPI `detail`, validation issues). The error classes (`ApiError`, `BackendUnreachableError`, `EmptyResponseError`) live in `shared/api/errors.ts`; a feature that needs its own errors declares them in `model/<feature>-errors.ts`, never next to behavior.
- **Loading.** Each query is defined once with `queryOptions()`. Route loaders start it with `void queryClient.prefetchQuery(...)`, which never throws and does not block navigation; with `defaultPreload: "intent"` it also runs when a link is hovered. Components read the same definition with `useQuery(...)` and render their own loader (`shared/ui/Loader`) and error states, so a backend outage shows the screen's alert with a retry button instead of a route error. Do not await loaders or use `ensureQueryData` for these screens: either one replaces the screen's own error state with the route error boundary. The one exception is the session guard in `routes/__root.tsx`: it awaits `queryClient.query(authQueries.session())`, because no screen may render before the session is known, and it lets the navigation continue when that check fails.
- **Request bodies with server defaults.** `openapi-typescript` marks every field that has a server default as required. Requests that send only the changed strategy parameters and query enrichment settings (`/experiments`) type the body as `StrategyParameterOverrides` and `EnrichmentDraft` in `model/` and convert them once in the mutation, with a comment. Do not generate with `--default-non-nullable false`: it makes every defaulted response field optional too.
- **Multipart uploads.** `openapi-typescript` types `UploadFile` as `string` (and `list[UploadFile]` as `string[]`). The draft upload mutation (`useStartDraft`), the OKF bundle import mutation (`useStartImport`) and the testset file import mutation (`useImportTestsetFile`) each cast their files once, with a comment. Their `bodySerializer` builds the `FormData` with `uploadFormData` from `knowledge-bases/model/upload-limits.ts`, `bundleFormData` from `knowledge-bases/model/bundle-selection.ts` (which sends each file's relative path next to it) and `testsetUploadFormData` from `testsets/model/testset-upload.ts`.
- **File routes.** Every uploaded file is kept exactly as uploaded, with a generated metadata file and a Markdown parse; which route reads each uploaded format (documents, tables, images) and which table strategies exist come from `GET /knowledge-bases/file-handling`. The table strategy belongs to an index (`ChunkingConfig.tabular_strategy`), so the Chunking step and the index builder ask it when the knowledge base holds a spreadsheet; the default is a server setting (`DEFAULT_TABULAR_STRATEGY`). `knowledge-bases/model/file-routes.ts` groups files by those routes and holds the copy of each route, and `model/tabular-strategy.ts` holds one copy entry per server strategy. The creation wizard, the "How these files are read" drawer, the Files tab and the index builder read them from there, so a new strategy needs its copy entry and no new screen. Do not route files by a hand-written extension list.
- **Background jobs.** Experiments, testset generations, index builds, connection tests, model downloads and database copies are polled with `refetchInterval: (query) => isTerminal(query.state.data?.status) ? false : INTERVAL_MS`. The `isTerminal` helper lives in `shared/api/polling.ts`. Drafts, index builds and testset generations carry a `progress: ProgressUpdate` (step, done, total) and poll at `FAST_POLL_INTERVAL_MS` while active; `shared/ui/ProgressBar` renders it under the brand loader of the job (`motion`) with a caption from `shared/lib/progress.ts` and a rotating message from `useRotatingMessage`. Every other loading state is a `shared/ui/Loader` (`DESIGN.md` section 7, "Loading"); there are no skeletons. Progress step names are wire contracts, kept as label maps in `knowledge-bases/model/progress-steps.ts` and `testsets/model/generation-steps.ts`.

## Rules

1. **Scope Rule.** Code used by one feature lives inside that feature. It moves to `shared/` on its second use by another feature, not before. Code that is shared but domain-specific (a provider picker, a scorecard table) stays in its owning feature and is exported from that feature's `index.ts`.
2. **Screaming names.** Feature folders use the backend's domain nouns, spelled out (`knowledge-bases`, never `kb`). File names state their business purpose (`experiment-status.ts`, not `utils.ts`). No `helpers/`, `common/`, `misc/` or `types/` folders.
3. **One-way dependencies.** `app → routes → features → shared`. `shared/` never imports `features/`, `routes/` or `app/`. `features/` never imports `routes/` or `app/`. A feature names a route only by its path string (`<Link to="/testsets">`, `useSearch({ from: "/playground" })`); the registered router types those strings.
4. **Public API only.** Code outside a feature imports `@/features/<name>`, never `@/features/<name>/<folder>/...`. Each feature has exactly one `index.ts`, with named exports and no `export *`. Feature-to-feature imports must not form a cycle. The current order is `strategies, health, providers, mcp → auth, infrastructure, knowledge-bases → testsets → experiments`. When a screen must show a component of a feature that already depends on it, the route passes that component in as a slot prop (`<OwnerPage slot={<DependentPanel />} />`).
5. **Thin routes.** A route file contains `validateSearch` (zod), a `loader` that prefetches with `prefetchQuery`, and the feature page component, with its params, search values and slots. No fetching, no business logic, no other markup.
6. **One network door.** Only `shared/api/client.ts` creates the client. Only `features/*/api/` calls it. Components consume query and mutation hooks, never the client.
7. **Generated wire types.** Wire types are aliases in `model/*-types.ts`, e.g. `type Experiment = components["schemas"]["Experiment"]`. Never hand-write an interface that mirrors a backend model. After a backend API change, run `pnpm generate:api` and fix the type errors it produces.
8. **Zod for input the backend does not type.** Use zod for route search params, form values, imported files (testset import) and anything read from `localStorage`. Do not wrap generated wire types in zod.
9. **State placement.** Server state lives in TanStack Query. State that should survive a reload or be shareable by link (selected experiment, baseline, active tab, filters) lives in route search params. Ephemeral UI state lives in `useState`. Do not add a global store unless one of these three cannot hold the state. Current cases that needed more:
   - Choices saved in this browser (parameter overrides, whether the section rail is expanded) use `storedValue` from `shared/lib/stored-value.ts`: localStorage, read through a zod schema, shared by every component through `useSyncExternalStore`. Models are never saved in the browser: a job that names no model uses the role default of the Models screen (`useRoleDefault` in `providers`), and an experiment contender may pick its own.
10. **Query keys.** Each feature has one key factory rooted at its name: `['experiments']`, `['experiments', 'list']`, `['experiments', 'detail', experimentId]`. Mutations invalidate their feature's root key, plus any other feature key they change.
11. **No manual polling.** No `setTimeout` or `setInterval` loops for server data. Use `refetchInterval` with a terminal-status predicate. Timers that only animate the UI (the rotating progress messages in `useRotatingMessage`) are not polling.
12. **Pure logic in `model/`, tested next to it.** `ui/` renders only. Non-trivial logic (a branch, a loop, a parser) in `model/` has a Vitest test beside it.
13. **Wire contracts are named constants.** The latency component names of `RAGResult.latency_breakdown` (`query_embedding`, `vector_search`, `answer_generation`, …) are a contract with the backend (see the root `AGENTS.md`). Keep them in one map in `features/experiments/model/stage-latency.ts`, which groups them into the stages of the Latency by stage chart, and read them only through it. Scores are in `[0, 1]`, higher is better.
14. **Design system.** Styling uses the role tokens in `shared/styles/tokens.css` and follows the root `DESIGN.md` (direction: Mission Control). Every top-level and create screen opens with `shared/ui/PageHeader` (section icon tile, title, actions), and a list screen shows its real totals in a figure strip under it (`StatTiles` holding `StatTile`s: unframed figures split by hairlines). A screen reached from a section (a create screen, an editor, a saved run) opens with `shared/ui/BackLink` ("← Section") above its `PageHeader`. Back is the quiet rung. A drawer has no Back button, because it never opens from another drawer (rule 20). Page bodies are a `PanelGrid` of `Panel`s (12 columns, the Mission Control instrument panels); a panel shows only data the API returns. **Earned containers** (`DESIGN.md` section 4): a frame (a fill with radius, a stroke, or both) is allowed only for a floating layer, a control or status signal, the current selection, or a data canvas. Sections, field groups, facts, list items, logos, explanations and empty states are never framed: they use a heading, spacing and at most one hairline. A frame never holds another frame, except a control or the current selection. A `Panel` is a data canvas, so it belongs on dashboard screens; configure screens and drawers group content with the unframed `shared/ui/Section`. The Configure screens follow this: Architectures is a list beside the selected architecture's detail (Settings and How it works underline tabs), Models is two underline tabs (Default models, Connections), and Storage is one section per kind with its active store and a link to its chooser screen. A role default, a connection and a store chooser are level 2 screens (`/providers/roles/$role`, `/providers/connections/$connectionId`, `/infrastructure/stores/$kind`, `/infrastructure/connections/$connectionId`). Adding or editing a connection is a level 2 screen too (`/providers/connections/new`, `/providers/connections/$connectionId/edit`, and the same under `/infrastructure/connections/`); the database switch confirm is the one Storage drawer. New testset is the screen `/testsets/new`. The Data screens copy Models: Knowledge bases and Testsets show state the same way: one `DataTable` with a Status column (`StatusPill`) and a status filter select in its toolbar (`?status=`), no tabs. Knowledge bases filters by status (Ready to search, In progress, Needs attention, `model/knowledge-base-stages.ts`); a row in progress or in trouble shows its progress or its problem under its name, a ready row shows its default index picker, which opens its default index chooser drawer, its Build index action opens the index builder screen, and every row opens its details screen. Testsets is also filtered by knowledge base and source (`?knowledgeBase=`, `?source=`): a testset that can not run yet is Needs attention and shows a coral `CircleAlert` after its name whose tooltip gives the reason (`testsetAttentionOf` and `testsetStatusOf` in `testsets/model/testset-readiness.ts`), and its figure strip shows the testsets, the cases, the knowledge bases covered and the testsets ready to run. The knowledge base details screen copies the testset editor: Files, Indexes and Details underline tabs, with Add documents and Build index as the `secondary` action of their tab, and Run experiment as the header's `secondary` action on a ready knowledge base. A testset's knowledge base is a fact, never a picker, because its questions are written against that knowledge base. The testset editor (`/testsets/$testsetId`) is four underline tabs in `?tab=` (Cases, How it was made for a generated testset, Experiments, Details), with Run experiment as the header's `secondary` action; the route passes the Experiments tab in as a slot (`TestsetExperiments` from `experiments`). The tab, the filters and the open drawer live in search params, and a level 2 screen keeps the tab it came from in its own search params so Back returns to it. Pickers, forms, confirms and explainers open in `shared/ui/SideDrawer` (a chunking strategy card plays its explainer from a `text` Play button); a multi-step form is a screen, never a drawer; an empty list or slot says what is missing and offers the one action that fills it through `shared/ui/EmptyState`; a connection problem shows on the row that has it, with its fix next to it. The sidebar status lines come from the sections' own list queries through `app/shell/useConsoleSignals`; never a number the API does not report. shadcn primitives live in `shared/ui` and are themed through those tokens, not restyled per feature. The section stylesheets stay global in `shared/styles` (`sections/*.css` included), because their class names are shared across features and their import order in `global.css` is the cascade order. Tailwind's preflight is left out. Biome formats them but does not lint them; the vendored shadcn primitives are not linted either. CSS custom properties in `style` props are typed by `shared/ui/css-custom-properties.d.ts`, so they need no cast. An irreversible action (delete, a store switch that re-ingests) asks for a second click through `ConfirmButton`, never `window.confirm`. Provider and store logos are the vendors' official marks, kept as SVG files in `public/logos/` and drawn with `shared/ui/BrandLogo`; a `mono` mark takes the current text color so black ink stays visible on the dark theme. The Ragson brand files (logo versions, icons, the favicon, the web manifest, the social card and the loaders) live in `public/brand/` and are referenced by path (`/brand/logo/ragson-mark.svg`); `public/brand/README.md` names each file and `DESIGN.md` section 5, "Brand", holds the rules.
15. **One import alias.** Import with `@/...`. Do not use `#/...` or relative paths that climb out of a feature (`../../`).
16. **Homogeneity.** A new feature copies an existing feature's shape. If a better pattern appears, change it in this document first and migrate every feature, rather than mixing patterns.
17. **Basic controls are shadcn primitives.** Features never render a native `<button>`, text `<input>`, `<textarea>`, `<select>`, `<datalist>`, `<table>` or `<details>` for a basic control, and never write the recipe classes (`btn*`, `text-btn`, `field-input`, `field-textarea`, `field-label`, `select-input`, `scoreboard`, `disclosure`). They use the primitive from `shared/ui`:

    | Control | Primitive | Notes |
    |---|---|---|
    | Button, or a link styled as one | `Button` (`variant` is required: `primary`, `secondary`, `quiet`, `text`, `icon`; optional `tone="danger"`) | A `Link` or dialog `Close` goes inside `<Button asChild>`. Pick the rung from the weight ladder in `DESIGN.md` section 7: `primary` once per screen, `secondary` once per region, `quiet` for Cancel/Back/Retry, `text` and `icon` on items. Never a `primary` or `secondary` button on a row, card or table row. |
    | Icon-only action | `IconButton` (`icon`, `label`) | Rung 5. The label is the tooltip and the accessible name. Never a `Button` with only an icon inside. |
    | Destructive action | `ConfirmButton` (`tone="danger"`) | On an item pass `icon={Trash2}` and `variant="text"`: it rests as an icon and opens into its confirm label. |
    | Text field | `Input` | |
    | Multi-line field | `Textarea` | |
    | Field label | `Label` (pass `icon`) | Every field label carries its 14px icon (`DESIGN.md`, "Do"). `legend.field-label` stays for fieldsets, with a `field-label-icon` before its text. |
    | Choice from a fixed list | `Select` with `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem` (`SelectGroup` and `SelectLabel` for groups) | Radix forbids `""` as an item value, so name the sentinel (`"server-default"`). |
    | Choice from a long list that also accepts free text | `Popover` + `Command` (cmdk), as in `providers/ui/ModelCombobox.tsx` | Pass `label` to `Command`: cmdk replaces the input's `id`, so `htmlFor` cannot reach it. |
    | List of records (testsets, knowledge bases, experiments, runs, connections, indexes, stores) | `DataTable` (`shared/ui/DataTable`) with `DataTableColumn`s and `DataTableRowLink` | The official table (`DESIGN.md` section 7, "Data table"). It has a toolbar, sortable headers, the selection bar, and its own loading, empty and error states. Pass `selection` only when a real bulk action exists; a bulk delete calls the record's `POST .../batch-delete` once and reports failures with `batchFailureMessage` (`shared/lib/batch-delete.ts`). Sort and selection logic lives in `shared/lib/data-table.ts`. |
    | Comparison or visualization table, editable grid | `Table` with `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell` | `variant` picks `scoreboard` (default), `funnel` or `matrix`; `containerClassName` adds `table-scroll-capped`. Scorecards, funnels, matrices, the model catalog and the case grid. |
    | Text action or link | `Button variant="text"` or a `Link` in a sentence | Always with an icon: the verb icon first, `ArrowRight` last for another screen, `ExternalLink` last for another site. |
    | Show/hide section | `Collapsible` with `CollapsibleTrigger`, `CollapsibleContent` | |
    | Number within bounds | `Slider` | Keep an `Input` beside it for exact values. |
    | Tunable setting (a bounded number or an on/off value with a default) | `NumberSetting` / `BooleanSetting` from `SettingCard` | The stepper, exact `Input`, `Slider` rail (recommended band and default tick behind it), changed tag and Restore come with it. Architecture parameters and chunking parameters use it; a new tunable value does too. |
    | Tunable setting in a dense row (a contender pipeline) | `CompactNumberSetting` / `CompactBooleanSetting` / `CompactField` from `CompactSetting` | Minus, the exact value and plus, a label with its icon, a tooltip with the default and the bounds, and a violet frame when the value differs from its default. Only where several settings share one row; a screen that tunes one item uses `SettingCard`. |

    Each primitive owns its Ragson recipe (the classes above, defined in `shared/styles`), so features pass layout classes only. The recipes live in the components layer, not in Tailwind utilities, because utilities outrank that layer and would override every section rule. For the same reason a Ragson class name that is also a Tailwind utility is excluded in `index.css` (`@source not inline("block")`). Bespoke interactive surfaces that are not basic controls (player controls, tree nodes, timeline steps, tabs, view switches, rail items, architecture cards and stage heads, palette rows, the testset case grid's editable cells) and the option cards (radio and checkbox inside `option`, `choice-option`, `check-row`) stay native semantic elements styled by their section class. A new kind of basic control gets a shadcn primitive first (`pnpm dlx shadcn@latest add <name>`, then point its imports at `@/shared/lib/cn` and swap its Tailwind classes for a Ragson recipe), never a hand-rolled one in a feature.
18. **Code over comments.** Names, constants and types carry the meaning. A comment exists only to explain a non-obvious why (a mirrored backend constant, a browser quirk). No casts and no lint suppressions outside the vendored shadcn files; the documented parameter-body cast in the experiment mutation and the multipart file casts in `useStartDraft`, `useStartImport` and `useImportTestsetFile` are the exceptions. List keys come from the data, never from an array index.

19. **Long content scrolls in place; step actions stay on screen.** A table or list whose row count comes from data (uploaded files, testset cases, models, experiments) caps its height and scrolls with a visible scrollbar: `Table` takes `containerClassName="table-scroll-capped"`, any other list adds `scroll-visible` and a max height. A wizard step or a form whose primary action would fall below the fold (knowledge base steps, Re-index, New experiment, New testset, Generate testset, Add or edit a connection) opens with `StepBar` (`shared/ui`), which pins its heading and its actions (Back, the primary action) under the workspace bar; details follow below it. In a drawer the actions go in `.drawer-actions` as the last child of a `drawer-body scroll-visible` (or of a `form.drawer-form` inside it), which pins them to the drawer's bottom edge. Every drawer is a `shared/ui/SideDrawer` (pass `description` for a subtitle); it opens with focus on the drawer, not on its close button. A preview that can grow with the data (every chunk of a knowledge base) opens in the right-side `.drawer`, never inline, and is turned off past a size the browser cannot render (`MAX_PREVIEW_DOCUMENTS`).

20. **Three navigation levels, no nested overlays.** Follow `DESIGN.md` section 6, "Navigation levels":
    - **Level 1** is the section screen that a sidebar item opens (`routes/<section>/index.tsx` or `routes/<section>.tsx`). Its tabs, filters and selected item live in its search params.
    - **Level 2** is a child route of that section (`routes/<section>/...`), so the sidebar and the breadcrumb keep the section current. It opens with `shared/ui/BackLink` above its `PageHeader`. Back goes to the screen that opened it; a link from another level 2 screen sends that origin in a search param (`role` on a Models connection, `kind` on a Storage connection, `status` on a knowledge base). A level 2 screen is never a drawer or a dialog.
    - **Level 3** is one `SideDrawer` or dialog, opened from a level 1 or level 2 screen. It never opens another drawer or dialog, and `SideDrawer` has no Back button. When a drawer needs a next step with its own overlay, move that content to a level 2 screen. A feature that opens the same drawer from several screens shares one drawer component (`DatabaseSwitchDrawer`), and each screen renders it as its own sibling.
    - **The primary action of a section screen is a link to a level 2 screen**, never a drawer or a dialog (`<Button asChild variant="primary"><Link to="/testsets/new">`). Other ways to the same task link to the same screen and prefill it through its search params (`providerType`, `kind`, `knowledgeBaseId`). Create and edit share one screen per record (`new.tsx` and `$id/edit.tsx`). The screen remembers where it was opened from in its search params (`from`, `role`, `section`, `kind`), and its Back, Cancel and Save all return there (`connection-form-return.ts` in `providers` and `infrastructure`). The primary action of a level 2 screen saves, starts or continues in place.
    - Popovers, menus, select lists and comboboxes are parts of a control, not a level. The command palette is the one overlay that may open over another.
    - **Gate screens** (`/setup`, `/sign-in`) are outside the three levels. They render without the console shell (`AppShell` returns them alone, so the shell's list queries never start before sign-in), have no `BackLink`, and follow the Bowler layout in `DESIGN.md` section 6.
    - **The account screen** (`/account/password`) is a level 2 screen outside the seven sections. The account row at the foot of the section rail (`AccountMenu`, a popover that is part of its control) opens it with `from` set to the current address; its `BackLink`, Cancel and Save return there (`safeRedirectPath` keeps `from` on this site).

## Enforcement

| Rule | Enforced by | Status |
|---|---|---|
| 3, 4, 15 | Import-boundary lint (Biome `noRestrictedImports` with per-folder overrides, or dependency-cruiser) | Not wired yet |
| 7 | Pre-push hook (`.githooks/pre-push` → `make check-api-contract`): regenerates `schema.gen.ts`, fails on `git diff`, and type-checks the frontend — only when the push touches `apps/server/src` or `packages/rag-sdk/src` | Active (local: `make install` sets `core.hooksPath`; CI regen still not wired) |
| 12 | `pnpm test` | Active |
| Formatting, recommended lint | `pnpm check` (Biome) | Active |
| 1, 2, 5, 6, 8–11, 13, 14, 16–20 | Review against this document | Manual |
| Answer prompt matches the backend | `pnpm check:prompt` (needs uv) | Active |

When a rule moves from "Not wired yet" to active, update this table.

## Change checklist

- [ ] The change lives in the feature named after the backend domain it touches.
- [ ] No import crosses a layer upward or reaches into another feature's internals.
- [ ] Route files only validate, prefetch and render.
- [ ] Network calls happen only in `features/*/api/`.
- [ ] No hand-written interface duplicates a backend model.
- [ ] Polling uses `refetchInterval`.
- [ ] New logic in `model/` has a test next to it.
- [ ] Styling uses tokens from `DESIGN.md`.
- [ ] Every frame added has one of the four roles, and no frame sits inside another frame except a control or the current selection (rule 14, earned containers).
- [ ] Basic controls use the `shared/ui` primitives (rule 17), not native elements or recipe classes.
- [ ] Every button sits on the right rung of the weight ladder: one `primary` per screen, one `secondary` per region, only `text` and `icon` on items, icon-only actions through `IconButton` (rule 17).
- [ ] Data-sized tables and lists are capped with a visible scrollbar, and step actions sit in a `StepBar` (rule 19).
- [ ] Every screen, drawer and dialog added or changed has its navigation level: a child screen is a route with a `BackLink`, and no drawer or dialog opens from another one (rule 20).

## Open decisions

- **Production proxy.** The Vite proxy only exists in `vite dev`; `vite build` outputs static files. Production needs a server in front of the bundle that forwards `/api` and adds the admin token, as the retired Astro server did.
