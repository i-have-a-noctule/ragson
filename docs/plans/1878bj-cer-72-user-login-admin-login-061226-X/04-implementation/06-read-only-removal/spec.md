# Remove the admin token read-only mode

| | |
|---|---|
| **What changes** | The Models and Storage screens stop showing "Read-only" when `ADMIN_API_TOKEN` is not set, because a signed-in admin can always write. |
| **Who notices** | The operator: every write control on Models and Storage works after sign-in. |
| **Files** | 0 new · 25 edited · 0 deleted |
| **Depends on** | [Web setup, sign-in and account menu](../05-web-sign-in/spec.md) |

## Today → Proposed

**Today.** `GET /providers/types` and `GET /infrastructure/types` return `admin_token_configured`. When it is `false`, the UI disables every write control and shows "Read-only. Set ADMIN_API_TOKEN…".

**Proposed.** The field is gone from `ConnectionCatalogResponse`. The UI write controls depend only on their own rules, for example a read-only `env:` connection.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/api/schemas.py` | `EDIT` | `+0 −1` | Removes `admin_token_configured` from `ConnectionCatalogResponse`. |
| `apps/server/src/rag_server/api/providers/router.py` | `EDIT` | `+0 −2` | Stops filling the field; removes the import. |
| `apps/server/src/rag_server/api/infrastructure/router.py` | `EDIT` | `+0 −2` | Stops filling the field; removes the import. |
| `apps/server/src/rag_server/api/providers/dependencies.py` | `EDIT` | `~+0 −9` | Removes `configured_admin_token` and `is_admin_token_configured`. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+0 −2` | Regenerated. |
| `apps/web-frontend-ui/src/features/providers/model/provider-inventory.ts` | `EDIT` | `~+0 −3` | Removes `READ_ONLY_REASON`. |
| `apps/web-frontend-ui/src/features/infrastructure/model/infrastructure-inventory.ts` | `EDIT` | `~+0 −3` | Removes `READ_ONLY_REASON`. |
| `apps/web-frontend-ui/src/features/providers/ui/ProvidersPage.tsx` | `EDIT` | `~+2 −14` | Removes the read-only alert and the `canWrite` gate. |
| `apps/web-frontend-ui/src/features/providers/ui/ProviderConnectionPage.tsx` | `EDIT` | `~+0 −4` | Drops the `canWrite` and `writeDisabledReason` props. |
| `apps/web-frontend-ui/src/features/providers/ui/ProviderConnectionFormPage.tsx` | `EDIT` | `~+1 −5` | Removes the read-only alert. |
| `apps/web-frontend-ui/src/features/providers/ui/ProviderRolePage.tsx` | `EDIT` | `~+0 −4` | Drops the props. |
| `apps/web-frontend-ui/src/features/providers/ui/ModelCombobox.tsx` | `EDIT` | `~+0 −2` | Drops the prop. |
| `apps/web-frontend-ui/src/features/providers/ui/ConnectionInspector.tsx` | `EDIT` | `~+0 −6` | Removes the props if the admin flag is their only source. |
| `apps/web-frontend-ui/src/features/providers/ui/ConnectionsPanel.tsx` | `EDIT` | `~+0 −6` | Same. |
| `apps/web-frontend-ui/src/features/providers/ui/DefaultModelsPanel.tsx` | `EDIT` | `~+0 −6` | Same. |
| `apps/web-frontend-ui/src/features/providers/ui/RoleDefaultsPanel.tsx` | `EDIT` | `~+0 −6` | Same. |
| `apps/web-frontend-ui/src/features/providers/ui/ModelCatalog.tsx` | `EDIT` | `~+0 −6` | Same. |
| `apps/web-frontend-ui/src/features/providers/ui/LocalModelConfirmDialog.tsx` | `EDIT` | `~+0 −6` | Same. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/InfrastructurePage.tsx` | `EDIT` | `~+2 −12` | Removes the read-only alert and the gate. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/InfrastructureConnectionPage.tsx` | `EDIT` | `~+0 −4` | Drops the props. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/InfrastructureConnectionFormPage.tsx` | `EDIT` | `~+1 −5` | Removes the read-only alert. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/StoreChooserPage.tsx` | `EDIT` | `~+0 −4` | Drops the props. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/StoreChooser.tsx` | `EDIT` | `~+0 −6` | Removes the props if the admin flag is their only source. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/StorageSlot.tsx` | `EDIT` | `~+0 −6` | Same. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/InfrastructureInspector.tsx` | `EDIT` | `~+0 −6` | Same. |
| `apps/web-frontend-ui/src/features/infrastructure/ui/ConnectionControls.tsx` | `EDIT` | `~+0 −6` | Same. |

## What the user sees

```text
BEFORE (no ADMIN_API_TOKEN)                    AFTER (signed in)
┌───────────────────────────────────────┐      ┌───────────────────────────────────────┐
│ [⏚] Models          (+ Add connection)│      │ [⏚] Models          (+ Add connection)│
│ [!] Read-only. Set ADMIN_API_TOKEN …  │      │                                       │
│ OpenRouter   env  ✓   (Test) (Edit)   │      │ OpenRouter   env  ✓   (Test) (Edit)   │
│              disabled  disabled       │      │              enabled  enabled         │
└───────────────────────────────────────┘      └───────────────────────────────────────┘
```

## Steps

### Unit 9 — `refactor(console): remove the admin token read-only mode`

- [ ] **1. Remove the server field.** Apply the diff to `api/schemas.py` and both routers. Delete `configured_admin_token` and `is_admin_token_configured`.
    - *Done when* `rg admin_token_configured apps/server` finds nothing.
- [ ] **2. Regenerate the API types.** Run `pnpm --filter web-frontend-ui generate:api`.
    - *Done when* `tsc` reports errors only at the old `admin_token_configured` reads.
- [ ] **3. Remove the UI gate.** Delete both `READ_ONLY_REASON` constants and the "Read-only" alerts. Follow each `canWrite` and `writeDisabledReason` prop to its source.
    - *Done when* `rg "READ_ONLY_REASON|admin_token_configured" apps/web-frontend-ui/src` finds nothing, and `pnpm check` passes.

> [!WARNING]
> Keep a `canWrite` prop when another rule also feeds it. An `env:` connection, a built-in store and an unavailable secrets storage stay read-only. Remove only the admin token term.

> [!WARNING]
> Change the server field, the generated types and the UI in one commit. `make check-api-contract` type-checks the frontend in the pre-push hook, so a split commit fails it.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/api/schemas.py`

```diff
--- a/apps/server/src/rag_server/api/schemas.py
+++ b/apps/server/src/rag_server/api/schemas.py
@@ -32,4 +32,3 @@ class ConnectionCatalogResponse[TypeViewT](FrozenModel):
 class ConnectionCatalogResponse[TypeViewT](FrozenModel):
     types: list[TypeViewT]
     secrets_storage_available: bool
-    admin_token_configured: bool
```

### `apps/server/src/rag_server/api/providers/router.py`

```diff
--- a/apps/server/src/rag_server/api/providers/router.py
+++ b/apps/server/src/rag_server/api/providers/router.py
@@ -6,1 +6,0 @@
-    is_admin_token_configured,
@@ -74,1 +73,0 @@
-        admin_token_configured=is_admin_token_configured(settings),
```

> [!DECISION]
> The field goes away instead of always being `true`. A flag with one value has no meaning, and the generated types then show every place to clean.
