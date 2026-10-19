# Frontend Implementation

## Overview

This module replaces the placeholder Infrastructure section with a full connections UI that mirrors Providers:
- one block per kind showing the active connection;
- a connections list with test, edit and delete;
- an add/edit drawer;
- a confirmation dialog for switching the database (with optional copy).

It also drives the strategy checkboxes from backend availability and updates the health text. All paths are relative to `rag-frontend/`. All UI copy is in English.

## Files to Modify/Create

- `src/lib/infrastructure/schemas.ts` (new): the wire contract. Start it with the header comment `// Wire contract of rag-backend infrastructure (application/infrastructure/schemas.py): keep in sync.`
- `src/lib/infrastructure/catalog.ts` (new): pure helpers such as `typesForKind(catalog, kind)`, `connectionsForKind(connections, kind)` and `isActive(defaults, connection)`.
- `src/lib/api.ts`
  - Add `getInfrastructureCatalog`, `listInfrastructureConnections`, `createInfrastructureConnection`, `updateInfrastructureConnection`, `deleteInfrastructureConnection`, `testInfrastructureConnection`, `getInfrastructureDefaults`, `updateInfrastructureDefaults` and `getDatabaseCopyStatus`.
  - Update the `getHealth` guard.
- `src/lib/schemas.ts`
  - `HealthStatus` becomes `{ status; vector_store: boolean; database: boolean; graph_store: boolean | null }`.
  - `StrategyParameterCatalog` adds `available: boolean; unavailable_reason: string | null`.
- `src/hooks/useInfrastructure.ts` (new): `useInfrastructure(): { state: InfrastructureState; refresh: () => Promise<void> }`.
- `src/hooks/useBackendConnection.ts`: new health text.
- `src/components/infrastructure/InfrastructureSection.tsx`: replace the placeholder. It now takes `{ infrastructure: ReturnType<typeof useInfrastructure> }`.
- `src/components/infrastructure/InfrastructureKindBlock.tsx` (new): one block per kind.
- `src/components/infrastructure/InfrastructureConnectionCard.tsx` (new)
- `src/components/infrastructure/InfrastructureConnectionForm.tsx` (new): the drawer.
- `src/components/infrastructure/DatabaseSwitchDialog.tsx` (new)
- `src/components/App.tsx`: `const infrastructure = useInfrastructure();`, pass it into the section, and fill `sidebarGroups.infrastructure` with a `<SideNote title="Infrastructure">`.
- `src/components/experiment/ExperimentSettings.tsx`: `ArchitectureField` disables unavailable strategies.
- `src/components/shell/CommandPalette.tsx`: disables unavailable strategy toggles.
- `src/lib/run/requests.ts`: drops unavailable strategies from the batch `strategies` array.

## Implementation Guidelines

### Types (`src/lib/infrastructure/schemas.ts`, orientative)

```ts
export type InfrastructureKind = 'vector_store' | 'database' | 'graph_store';
export type InfrastructureType =
	| 'chroma' | 'qdrant' | 'pgvector' | 'weaviate' | 'pinecone'
	| 'sqlite' | 'postgres' | 'mongodb' | 'neo4j';
export type InfrastructureDefaultSource = 'user' | 'environment' | 'fallback' | 'none';

export interface InfrastructureTypeView {
	infrastructure_type: InfrastructureType;
	kind: InfrastructureKind;
	display_name: string;
	credential_fields: CredentialFieldView[]; // import from '@/lib/providers/schemas'
	environment_variables: string[];
	documentation_url: string;
	user_creatable: boolean;
}
export interface InfrastructureConnectionStatus {
	state: ConnectionState; // reuse from providers schemas
	checked_at: string | null;
	latency_ms: number | null;
	error: string | null;
}
export interface InfrastructureConnectionView { /* mirror 03-design.md field list */ }
export interface InfrastructureDefaultsView {
	active: Record<InfrastructureKind, string | null>;
	sources: Record<InfrastructureKind, InfrastructureDefaultSource>;
}
export interface InfrastructureChange {
	defaults: InfrastructureDefaultsView;
	vector_store_reindex_started: boolean;
	database_copy_started: boolean;
}
export interface DatabaseCopyStatus { /* mirror 03-design.md */ }

export const INFRASTRUCTURE_KINDS: InfrastructureKind[] = ['vector_store', 'database', 'graph_store'];
export const KIND_LABELS: Record<InfrastructureKind, string> = {
	vector_store: 'Vector store',
	database: 'App database',
	graph_store: 'Graph store',
};
export const DEFAULT_SOURCE_LABELS: Record<InfrastructureDefaultSource, string> = {
	user: 'set here', environment: 'from environment', fallback: 'default', none: 'not configured',
};
```

### API client (`src/lib/api.ts`)

Follow the existing provider functions:
- use `request<T>`, `jsonBody` and `encodeURIComponent`;
- a `infrastructureConnectionPath(id)` helper builds `/infrastructure/connections/${encodeURIComponent(id)}`.

`updateInfrastructureDefaults(active, copyDatabaseData = false)` sends `PUT { active, copy_database_data }`.

`getHealth` guard:

```ts
const isHealth =
	typeof payload.vector_store === 'boolean' &&
	typeof payload.database === 'boolean' &&
	(typeof payload.graph_store === 'boolean' || payload.graph_store === null);
```

### Hook (`useInfrastructure`)

Copy the shape of `useProviders`:
- `InfrastructureState = { status: 'loading' } | { status: 'ready'; catalog; connections; defaults; databaseCopy } | { status: 'failed'; message }`.
- `refresh` loads catalog, connections, defaults and database copy with `Promise.all`.
- Re-poll every 2 seconds while any connection is `unverified` and was updated in the last 30 seconds, **or** while `databaseCopy?.state === 'running'`.

### Section layout

```
Infrastructure                                              (h1.display)
Where knowledge bases, run history and the concept graph live.  (p.subhead)
[banner: secrets storage unavailable]  [read-only Alert if !admin_token_configured]

┌ Vector store ─────────────────────────── [Add connection] ┐   InfrastructureKindBlock × 3
│ Active: Qdrant (env) · from environment   [status pill]   │
│ ▸ select another: <select> [Make active]                  │   on change: confirm "Knowledge bases will be
│                                                            │   re-ingested in the new store." then PUT
└────────────────────────────────────────────────────────────┘
┌ App database ─────────────────────────── [Add connection] ┐   on change: open DatabaseSwitchDialog
│ Active: SQLite (default) · default                         │   (checkbox "Copy run history and datasets
│ Copy: running · 120 runs, 1 dataset                        │    from the current database")
└────────────────────────────────────────────────────────────┘
┌ Graph store ──────────────────────────── [Add connection] ┐
│ Not configured. Knowledge graph strategy and agentic link │
│ following are disabled until a Neo4j connection is added. │
└────────────────────────────────────────────────────────────┘

Connections                                                  (h2.panel-title)
[InfrastructureConnectionCard …]  grouped by kind, active one tagged "active"
```

- **Kind blocks** reuse the providers CSS classes: `section.block`, `block-head`, `panel-title`, `select-input`, `btn btn-link`, `index-chip`.
  - "Make active" calls `updateInfrastructureDefaults({ [kind]: connectionId })` and then `refresh()`.
  - "Use environment default" sends `null`.
  - When `vector_store_reindex_started` comes back, show a hint: "Re-ingesting knowledge bases in the background. Check Chunking for progress."
- **Card**: copy the `ConnectionCard` structure:
  - `article.parameter-card.connection-card`, a source tag, `<StatusBadge state=…>` (import from `@/components/providers/StatusBadge`), "checked {date}";
  - `p.hint` with the type and `<code>id</code>`, a `dl.kv` of settings and secret hints;
  - latency or `.row-error` from `status`;
  - toolbar buttons Test, Edit and Delete. Edit and Delete appear only when `editable`, and Delete is disabled with the title "Activate another connection first" when the connection is `active`.
  - Read-only cards end with the env-variable note, as providers do.
- **Form**: copy `ConnectionForm`:
  - Radix Dialog drawer, `FormBody` keyed by connection id, a type `<select>` (create only) filtered to `user_creatable` types, `optgroup`s per kind, a docs link, a Name field (max 80);
  - one `CredentialInput` per `credential_fields`. Extract `CredentialInput` from `ConnectionForm.tsx` into `src/components/providers/CredentialInput.tsx` so both forms import it; it is the only refactor of the provider UI;
  - no capabilities fieldset;
  - an optional `initialKind` prop pre-filters the type select when opened from a kind block.
- **DatabaseSwitchDialog**:
  - a Radix Dialog with the source and target names and the checkbox "Copy run history and datasets from {current}" (unchecked by default);
  - the text: "Without copying, the new database starts empty. Evaluation datasets are re-imported from files either way.";
  - buttons Cancel / Switch database;
  - errors are shown inline with `<Alert>`.
- Errors everywhere follow the existing pattern: local `useState<string | null>` rendered as `<Alert>`, `messageOf(error, fallback)`, and `window.confirm` for deletes.
- Follow `DESIGN.md`: pills, flat surfaces, weight 350, no new colors.

### Strategy availability

- `useParameterCatalog` already fetches `/rag/strategies/parameters`. Derive `unavailable: Map<StrategyName, string>` from `available === false` and pass it down from `App.tsx`.
- `ArchitectureField`: `CheckRow disabled={unavailable.has(id)} tooltip={unavailable.get(id) ?? strategy.description}`.
  - "Select all" skips unavailable strategies.
  - An effect removes unavailable ids from `selectedStrategies` when the catalog changes.
- `CommandPalette`: mark unavailable strategy items as `disabled`.
- `requests.ts`: filter with `!unavailable.has(id)` as a final guard.
- The `knowledge_graph` entry in `src/lib/strategies.ts` stays. Its description can stay as is.

### Health text (`useBackendConnection`)

Build the list of unreachable stores from `vector_store === false` (Vector store), `database === false` (App database) and `graph_store === false` (Graph store), e.g. "Vector store and Graph store unreachable". A `graph_store` of `null` is not an outage and is never listed. Don't name the backend products, because they are now configurable.

## Dependencies

- Backend modules 05 and 07 (wire contract).
- Existing `src/components/providers/StatusBadge.tsx`, `src/components/shared/Alert.tsx`, `CredentialFieldView` and `ConnectionState` from `src/lib/providers/schemas.ts`.

## Integration Notes

- Every request goes through `/api` (Astro proxy). Writes need `RAG_ADMIN_API_TOKEN`; the read-only reason string is reused from providers (`READ_ONLY_REASON`).
- Snake_case wire fields are kept as-is in the TS interfaces, matching the existing convention.
