# Sync status in health, rail and console

| | |
|---|---|
| **What changes** | `GET /health` reports the knowledge base sync state. The section rail and `make dev` show it. |
| **Who notices** | UI users and developers who run `make dev`. |
| **Size** | 0 new · 8 edited · S |
| **Depends on** | [Background bootstrap](../04-background-bootstrap/spec.md) |

## Files

| File | Change | What happens |
|---|---|---|
| `apps/server/src/rag_server/api/schemas.py` | `EDIT` | Add `knowledge_bases: KnowledgeBaseSyncState` to `HealthStatus`. |
| `apps/server/src/rag_server/api/health.py` | `EDIT` | Read the tracker state through `get_knowledge_base_bootstrap_tracker`. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | Regenerate with `pnpm generate:api`. Do not edit by hand. |
| `apps/web-frontend-ui/src/shared/api/polling.ts` | `EDIT` | Add `"syncing"` to `ACTIVE_STATUSES`. |
| `apps/web-frontend-ui/src/features/health/model/backend-health.ts` | `EDIT` | Add the `syncing` state. `describeHealth` reads `knowledge_bases`. |
| `apps/web-frontend-ui/src/features/health/api/health-queries.ts` | `EDIT` | Poll while `knowledge_bases` is `syncing`. |
| `apps/web-frontend-ui/src/shared/styles/shell.css` | `EDIT` | Animate the rail dot for `syncing`. |
| `scripts/dev-check.sh` | `EDIT` | Print the sync state after the API answers. |

## What the user sees

```text
BEFORE                                   AFTER
┌──────────────────────────────┐         ┌──────────────────────────────┐
│ ● Backend unreachable        │         │ ◐ Syncing knowledge bases    │
│   (for about 4 minutes)      │         │   (API already answers)      │
└──────────────────────────────┘         └──────────────────────────────┘
Rail status during a start               Rail status, dot breathes

console after `make dev`:
✔ API ready
  UI        http://localhost:5174
  API docs  http://127.0.0.1:8000/docs
  Langfuse  http://localhost:3001
… Syncing knowledge bases in the background
✔ Knowledge bases synced
```

## Steps

- [ ] **1. Add `knowledge_bases` to `HealthStatus`.** Keep `status` for store reachability only.
    - *Done when* `curl /health` returns `"knowledge_bases":"syncing"` right after a start.
- [ ] **2. Regenerate the wire types.** Run `pnpm --filter web-frontend-ui generate:api`.
    - *Done when* `make check-api-contract` passes.
- [ ] **3. Describe the syncing state in the health model.** Unreachable stores take priority over the sync state.
    - *Done when* `describeHealth` returns `syncing` for `status: "ok", knowledge_bases: "syncing"`.
- [ ] **4. Poll health while the sync runs.** Use `pollUntilTerminal` (rule 11).
    - *Done when* the rail changes to "Backend connected" without a page reload.
- [ ] **5. Animate the rail dot while syncing.** Reuse the `breathe` animation of the `checking` state.
    - *Done when* the dot breathes during the sync.
- [ ] **6. Print the sync state in `dev-check.sh`.** After the ready banner, wait for the state to leave `syncing`.
    - *Done when* `make dev` prints one sync result line.

> [!WARNING]
> Update the tests that compare the full `/health` body. They are in `test_api_e2e.py` and `test_infrastructure.py`.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/api/schemas.py` and `api/health.py`

```diff
// apps/server/src/rag_server/api/schemas.py
 class HealthStatus(FrozenModel):
     status: Literal["ok", "degraded"]
     vector_store: bool
     database: bool
     graph_store: bool | None
+    knowledge_bases: KnowledgeBaseSyncState
```

```diff
// apps/server/src/rag_server/api/health.py
 def health(
     *,
     ...
+    bootstrap: KnowledgeBaseBootstrapTracker = Depends(get_knowledge_base_bootstrap_tracker),
 ) -> HealthStatus:
     ...
     return HealthStatus(
         ...,
+        knowledge_bases=bootstrap.state,
     )
```

### `apps/web-frontend-ui/src/features/health/model/backend-health.ts`

```diff
// apps/web-frontend-ui/src/features/health/model/backend-health.ts
-export type HealthState = "checking" | "ok" | "degraded" | "down";
+export type HealthState = "checking" | "syncing" | "ok" | "degraded" | "down";
 ...
 export function describeHealth(health: HealthStatus): BackendHealth {
-	if (health.status === "ok") return { state: "ok", text: "Backend connected" };
+	if (health.status === "ok") return describeKnowledgeBaseSync(health.knowledge_bases);
 	...
 }
+
+function describeKnowledgeBaseSync(sync: HealthStatus["knowledge_bases"]): BackendHealth {
+	if (sync === "syncing") return { state: "syncing", text: "Syncing knowledge bases" };
+	if (sync === "failed") return { state: "degraded", text: "Knowledge base sync failed" };
+	return { state: "ok", text: "Backend connected" };
+}
```

> [!DECISION]
> `isRagBackendHealth` does not check the new field. A backend without the field still counts as `rag_server`.

### `apps/web-frontend-ui/src/features/health/api/health-queries.ts`

```diff
// apps/web-frontend-ui/src/features/health/api/health-queries.ts
 		retry: false,
+		refetchInterval: (query) => pollUntilTerminal(query.state.data?.knowledge_bases),
```

### `apps/web-frontend-ui/src/shared/styles/shell.css`

```diff
// apps/web-frontend-ui/src/shared/styles/shell.css
-.rail-brand[data-state="checking"] .rail-health {
+.rail-brand:is([data-state="checking"], [data-state="syncing"]) .rail-health {
 	animation: breathe 1.6s ease-in-out infinite;
```

### `scripts/dev-check.sh`

```bash
wait_until_synced() {
	local health
	printf '… Syncing knowledge bases in the background\n'
	while health=$(curl -sf -m 5 "http://localhost:$WEB_PORT/api/health") \
		&& [[ $health == *'"knowledge_bases":"syncing"'* ]]; do
		sleep 5
	done
	case $health in
	*'"knowledge_bases":"ready"'*) printf '%s✔ Knowledge bases synced%s\n\n' "$GREEN$BOLD" "$RESET" ;;
	*'"knowledge_bases":"failed"'*) printf '%s⚠ Knowledge base sync failed, see the server log%s\n\n' "$YELLOW$BOLD" "$RESET" ;;
	esac
}
```

> [!DECISION]
> Call `wait_until_synced` at the end of `wait_until_ready` only when the first health body says `syncing`. The `skipped` state prints nothing.

> [!WARNING]
> Stop the loop when `curl` fails. A crashed server must not hold `dev-ready` forever.
