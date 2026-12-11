# Storage standby problems

| | |
|---|---|
| **What changes** | The Storage screen shows each failing standby connection with its cause and its fix. |
| **Who notices** | The admin on the Storage screen. |
| **Files** | 1 new · 5 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** The sidebar says "Storage 4/5 · 1 failing". The Storage screen shows four working active stores, and the failing standby connection shows nowhere.

**Proposed.** Under its kind, the Storage screen lists every standby connection in a problem state, with the cause and the fix. The "1 other connection" text is a link to the store chooser, with a coral light when a standby connection fails.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-inventory.ts` | `EDIT` | `+12 −0` | `StorageBay` gets `standbyProblems`; `storageBays` fills it. |
| `apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-inventory.test.ts` | `EDIT` | `~+20` | Covers `standbyProblems`. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/StorageSlot.tsx` | `EDIT` | `+38 −7` | The aside becomes a link; a `StandbyProblem` row renders each problem. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/StoreChooser.tsx` | `EDIT` | `~+4 −1` | Rows sort problems first. |
| `apps/web-frontend-ui/src/shared/styles/sections/storage.css` | `EDIT` | `~+10` | Spacing of the standby problem rows. |
| `apps/server/src/rag_server/application/infrastructure/connection_testing.py` | `EDIT` | `+11 −1` | A failed test stores a check with the error text. |
| `apps/server/tests/test_infrastructure_connection_testing.py` | `NEW` | `~+40` | The stored status of a management error carries its message. |

## What the user sees

```text
BEFORE                                            AFTER
Vector store                1 other connection    Vector store          ● 1 other connection →
Holds the chunks ...                              Holds the chunks ...
[Qdrant (env)]  ✓ Working  Change                 [Qdrant (env)]  ✓ Working  Change
                                                  ⚠ Chroma local is failing: connection refused
                                                    on localhost:8010.  [Edit connection]  Show details
Sidebar: Storage 4/5 · 1 failing (no cause)       Sidebar: same, and the screen names the cause
```

## Steps

### Unit 1 — `fix(infrastructure): show failing standby connections on the storage screen`

- [ ] **1. Add standby problems to the bay.** Add `standbyProblems` to `StorageBay`, filtered with `isProblemState`.
    - *Done when* the inventory test passes for a bay with one failing and one working standby connection.
- [ ] **2. Render each standby problem.** Under the active store, render one row per problem with `StoreProblem` and the connection name.
    - *Done when* the Storage screen shows the failing Chroma connection with its summary.
- [ ] **3. Make the aside a link.** Render the "N other connections" aside as a `text` button with `ArrowRight` that opens the store chooser. Add a coral `status-light` when a standby problem exists.
    - *Done when* a click on the aside opens `/infrastructure/stores/vector_store`.
- [ ] **4. Sort the chooser problems first.** Put problem connections first in `StoreChooser`, after the active one.
    - *Done when* the failing connection is the second row in the chooser.

> [!WARNING]
> Keep the active row first in the chooser. The user reads the active store before the alternatives.

### Unit 2 — `fix(server): keep the cause of a failed storage connection test`

- [ ] **5. Store the error text.** In the `ConnectionManagementError` branch, save a `ConnectionCheck` that holds the error message.
    - *Done when* the new server test reads the message from the stored status.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-inventory.ts`

```diff
--- a/apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-inventory.ts
+++ b/apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-inventory.ts
@@ -63,20 +63,32 @@ export interface StorageBay {
 export interface StorageBay {
 	kind: InfrastructureKind;
 	active: InfrastructureConnectionView | null;
 	standby: InfrastructureConnectionView[];
+	standbyProblems: InfrastructureConnectionView[];
 }
 
 export function storageBays(
 	connections: InfrastructureConnectionView[],
 ): StorageBay[] {
 	return INFRASTRUCTURE_KINDS.map((kind) => {
 		const active = activeConnectionOf(connections, kind);
+		const standby = connectionsForKind(connections, kind).filter(
+			(connection) => connection !== active,
+		);
 		return {
 			kind,
 			active,
-			standby: connectionsForKind(connections, kind).filter(
-				(connection) => connection !== active,
-			),
+			standby,
+			standbyProblems: standby.filter((connection) =>
+				isProblemState(connection.status.state),
+			),
 		};
 	});
 }
```

### `apps/web-frontend-ui/src/features/infrastructure/ui/StorageSlot.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/infrastructure/ui/StorageSlot.tsx
+++ b/apps/web-frontend-ui/src/features/infrastructure/ui/StorageSlot.tsx
@@ -200,18 +200,30 @@ export function StorageSlot(
-	const { kind, active, standby } = bay;
+	const { kind, active, standby, standbyProblems } = bay;
 	const label = KIND_LABELS[kind];
 	const titleId = `storage-slot-${kind}`;
 	return (
 		<Section
 			icon={KIND_ICONS[kind]}
 			title={label}
 			titleId={titleId}
 			className="storage-slot"
 			aside={
 				standby.length > 0 && (
-					<span className="mc-sub">
-						{standby.length === 1
-							? "1 other connection"
-							: `${standby.length} other connections`}
-					</span>
+					<Button type="button" variant="text" onClick={() => onChoose(kind)}>
+						{standbyProblems.length > 0 && (
+							<span className="status-light" data-state="failing" aria-hidden="true" />
+						)}
+						{otherConnectionsLabel(standby.length, standbyProblems.length)}
+						<ArrowRight size={14} aria-hidden="true" />
+					</Button>
 				)
 			}
 		>
@@ -226,6 +238,14 @@ export function StorageSlot(
 					onEdit={onEdit}
 				/>
 			) : (
+			{standbyProblems.map((connection) => (
+				<StandbyProblem
+					key={connection.connection_id}
+					connection={connection}
+					onEdit={onEdit}
+					onDetails={() => onDetails(connection.connection_id)}
+				/>
+			))}
```

> [!DECISION]
> Reuse `StoreProblem` inside `StandbyProblem`. It already shows the summary, the full error on demand and the fix. A read-only connection gets "View details" with `ArrowRight`, as on the Models screen.

`otherConnectionsLabel(2, 1)` returns "2 other connections, 1 failing". Put it in `infrastructure-inventory.ts` with a test.

### `apps/server/src/rag_server/application/infrastructure/connection_testing.py`

```diff
--- a/apps/server/src/rag_server/application/infrastructure/connection_testing.py
+++ b/apps/server/src/rag_server/application/infrastructure/connection_testing.py
@@ -93,13 +93,23 @@ def run_and_store_infrastructure_connection_test(
 def run_and_store_infrastructure_connection_test(
     connection_id: str,
     *,
     connections: InfrastructureConnectionService,
     factory: InfrastructureFactory,
 ) -> None:
     try:
         run_infrastructure_connection_test(connection_id, connections=connections, factory=factory)
-    except ConnectionManagementError:
+    except ConnectionManagementError as error:
         logger.exception("infrastructure_connection_test_failed", connection_id=connection_id)
         connections.save_status(
             connection_id,
-            ConnectionStatus(state=ConnectionState.FAILING, checked_at=datetime.now(UTC)),
+            ConnectionStatus(
+                state=ConnectionState.FAILING,
+                checked_at=datetime.now(UTC),
+                checks=(
+                    ConnectionCheck(
+                        check_name=CONNECTION_CHECK_NAME,
+                        succeeded=False,
+                        error=str(error),
+                    ),
+                ),
+            ),
         )
```

> [!NOTE]
> Use the check name that `probe_infrastructure_connection` already writes. `problemOf` then reads the message the same way as for a normal failed probe.
