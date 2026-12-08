# Stores used by an experiment

| | |
|---|---|
| **What changes** | Each experiment records the vector, lexical and graph stores that ran it. The detail screen shows them in a Stores used panel. |
| **Who notices** | Experiment readers, next to the Models used panel. |
| **Files** | 1 new · 7 edited · 0 deleted |
| **Depends on** | [Lexical store infrastructure kind](../03-lexical-store-kind/spec.md) |

## Today → Proposed

**Today.** An experiment records only its models. You cannot tell which store produced its BM25 scores.

**Proposed.** `Experiment.stores_used` lists one entry per active store at start. Old experiments load with an empty list and show no panel.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/infrastructure/schemas.py` | `EDIT` | `~+7` | `StoreProvenance` model. |
| `apps/server/src/rag_server/application/infrastructure/resolution.py` | `EDIT` | `~+18` | `InfrastructureResolver.stores_used(server_version_of)`. |
| `apps/server/src/rag_server/application/jobs/schemas.py` | `EDIT` | `+1` | `Experiment.stores_used: list[StoreProvenance]`. |
| `apps/server/src/rag_server/application/jobs/service.py` | `EDIT` | `+1` | `create_experiment` copies `execution.stores_used`. |
| `apps/server/src/rag_server/application/jobs/contenders.py` | `EDIT` | `~+3` | `ExperimentExecution.stores_used` is filled when the plan is made. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+10` | `get_stores_used()` reads versions through the factory clients. |
| `apps/web-frontend-ui/src/features/experiments/model/stores-used.ts` | `NEW` | `~+30` | `storesUsedRows()`: kind label, connection, type, version. |
| `apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx` | `EDIT` | `+32` | `StoresUsedTable` panel beside `ModelsUsedTable`. |

## What the user sees

```text
BEFORE                                  AFTER
┌─ Models used ────────────────┐        ┌─ Models used ──────┐ ┌─ Stores used ───────────────┐
│ Answer   gpt-...   OpenAI    │        │ Answer  gpt-...    │ │ Vector store  Chroma  1.0.x │
│ Embed    text-...  OpenAI    │        │ Embed   text-...   │ │ Lexical store FTS5   3.54.1 │
└──────────────────────────────┘        └────────────────────┘ └─────────────────────────────┘
One panel                               Two panels on one row of the PanelGrid
```

## Steps

### Unit 1 — `feat(experiments): record the stores used by an experiment`

- [x] **1. Add `StoreProvenance`.** Fields: `kind`, `connection_id`, `store_type`, `display_name`, `server_version`.
    - *Done when* `pyright` accepts the model in `infrastructure/schemas.py`.
- [x] **2. Build the list in the resolver.** Resolve each kind with an active connection. Read the type and name from the connection service.
    - *Done when* `stores_used` returns the vector and lexical entries on a fresh install.
- [x] **3. Save the list on the experiment.** Add the field with `default_factory=list`. Fill it from `ExperimentExecution`.
    - *Done when* `GET /experiments/{id}` returns `stores_used` for a new experiment and `[]` for an old one.
- [x] **4. Show the Stores used panel.** Regenerate the wire types. Add `stores-used.ts` and a `Panel` with the `Server` icon.
    - *Done when* the experiment detail shows both panels for a new experiment and only Models used for an old one.

> [!WARNING]
> Read the server version through `client.server_version()`, not `is_reachable()`. The version call returns `None` on a vendor error and never raises.

## Changes

> [!NOTE]
> Snippets are orientative. The implementer decides the final code.

### `apps/server/src/rag_server/application/infrastructure/resolution.py`

```diff
--- a/apps/server/src/rag_server/application/infrastructure/resolution.py
+++ b/apps/server/src/rag_server/application/infrastructure/resolution.py
@@ -42,0 +43,17 @@ class InfrastructureResolver:
+    def stores_used(
+        self, server_version_of: Callable[[InfrastructureKind, ConnectionKey], str | None]
+    ) -> tuple[StoreProvenance, ...]:
+        stores: list[StoreProvenance] = []
+        for kind in STORE_KINDS:
+            key = self.resolve(kind)
+            if key is None:
+                continue
+            connection = self._connections.get_connection(key.connection_id)
+            stores.append(
+                StoreProvenance(
+                    kind=kind, connection_id=key.connection_id,
+                    store_type=connection.infrastructure_type,
+                    display_name=connection.display_name,
+                    server_version=server_version_of(kind, key),
+                )
+            )
+        return tuple(stores)
```

> [!DECISION]
> `STORE_KINDS` is `(VECTOR_STORE, LEXICAL_STORE, GRAPH_STORE)`. The app database does not shape results, so it stays out.

### `apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx
+++ b/apps/web-frontend-ui/src/features/experiments/ui/ExperimentDetail.tsx
@@ -120,0 +121,32 @@
+function StoresUsedTable({ experiment }: { experiment: Experiment }) {
+	const rows = storesUsedRows(experiment.stores_used ?? []);
+	if (rows.length === 0) return null;
+	return (
+		<Panel icon={Server} title="Stores used" titleId="experiment-stores-title">
+			<Table>
+				<caption className="sr-only">Stores this experiment used</caption>
+				<TableHeader>
+					<TableRow>
+						<TableHead scope="col">Kind</TableHead>
+						<TableHead scope="col">Store</TableHead>
+						<TableHead scope="col">Version</TableHead>
+					</TableRow>
+				</TableHeader>
+				<TableBody>
+					{rows.map((row) => (
+						<TableRow key={row.connectionId}>
+							<TableHead scope="row">{row.kindLabel}</TableHead>
+							<TableCell>{row.store}</TableCell>
+							<TableCell className="muted">
+								<code>{row.version}</code>
+							</TableCell>
+						</TableRow>
+					))}
+				</TableBody>
+			</Table>
+		</Panel>
+	);
+}
```

UI checks (CLAUDE.md):
- **Earned containers**: one new `Panel`. Its role is a data canvas on the experiment dashboard, the same role as Models used.
- **Button ladder**: no new button.
- **Navigation levels**: no new screen, drawer or dialog. The panel is part of the level 2 experiment detail.

> [!WARNING]
> Import `KIND_LABELS` from `@/features/infrastructure` through its `index.ts`. The feature order (`infrastructure → … → experiments`) allows this import, and rule 4 forbids deep imports.

## Contracts

```python
class StoreProvenance(FrozenModel):
    kind: InfrastructureKind
    connection_id: str
    store_type: InfrastructureType
    display_name: str
    server_version: str | None = None

class Experiment(BaseModel):
    ...
    providers_used: list[ProviderProvenance] = Field(default_factory=list)
    stores_used: list[StoreProvenance] = Field(default_factory=list)
```
