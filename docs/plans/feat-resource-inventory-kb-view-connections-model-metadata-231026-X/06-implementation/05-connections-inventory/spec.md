# Connections Inventory Implementation

## Overview

On Models (`/providers`) and Storage (`/infrastructure`), the inventory column shows **Connected** connections with clear in-use / active chips and a separate **Available to add** group listing types not yet connected. A primary "+ Add connection" sits at the **top** of the inventory. On boot the server tests environment and built-in connections in the background, so their status lights are real instead of "Not tested".

## Files to Modify/Create

Shared:
- `apps/web-frontend-ui/src/shared/ui/ResourceInventory.tsx` — add `header?: ReactNode` (rendered before the groups), `InventoryGroup.tone?: "available"` (muted group), `InventoryItem.tagTone?: "active"` (accent chip). Keep `footer`.
- `apps/web-frontend-ui/src/shared/styles/sections/inventory.css` — `.inventory-header` (sticky top, grid, 12px bottom gap); `.inventory-group[data-tone="available"] .inventory-item` muted text + `Plus` marker colour `--text-subtle`; `.index-chip[data-tone="active"]` using `--tint-brand`; give `StatusLight[data-state="locked"]` a distinct look (dashed ring) so it no longer matches `unverified`.

Providers:
- `features/providers/model/provider-inventory.ts` (+ test) — `availableProviderTypes(types: ProviderTypeView[], connections: ProviderConnectionView[]): ProviderTypeView[]`; `AVAILABLE_ITEM_PREFIX = "available:"`; `inventorySelectionOf(id): { kind: "connection" | "available" | "catalog"; id: string }`; `describeRoleCount` returns "In use · N roles" when `default_for_roles.length > 0`.
- `features/providers/ui/ProvidersPage.tsx` — groups become `[Catalog, Connected, Available to add]`; move the Add button (`:121-134`) into `header`; selecting an `available:` item opens `ConnectionForm` with that provider type preselected.
- `features/providers/ui/ConnectionForm.tsx` — new prop `initialProviderType?: ProviderType`; `ConnectionSelect` items for types that already have a connection get a muted " · connected" suffix (not disabled; a type may be added twice).

Infrastructure:
- `features/infrastructure/model/infrastructure-inventory.ts` (+ test) — `availableInfrastructureTypes(types, connections)` (only `user_creatable`, no existing connection of that type).
- `features/infrastructure/ui/InfrastructurePage.tsx` — keep the per-kind groups for connected items, tag `active` → `{ tag: "Active", tagTone: "active" }`; add an "Available to add" group whose item labels are `"{display_name} · {KIND_LABELS[kind]}"`; Add button into `header`; `SupportedVersions` stays in `footer`.
- `features/infrastructure/ui/InfrastructureConnectionForm.tsx` — new prop `initialType?: InfrastructureType` (it already has `initialKind`).

Server (boot auto-test):
- `apps/server/src/rag_server/config.py` — `test_connections_on_startup: bool = True`.
- `apps/server/src/rag_server/composition.py` — in `lifespan` (`:545`), after `_prepare_infrastructure`, when the setting is on, start `app.state.startup_connection_tests = asyncio.create_task(_test_read_only_connections(app))`; cancel it before `close_all()` on shutdown.
- `apps/server/tests/conftest.py` — harness sets `test_connections_on_startup=False` (no real probes in tests; see memory: smoke runs load the real `.env`).

## Implementation Guidelines

```python
# composition.py (orientative)
async def _test_read_only_connections(app: FastAPI) -> None:
    providers = overridden_provider(app, get_provider_connection_service)()
    provider_factory = overridden_provider(app, get_provider_factory)()
    for view in providers.list_connections():
        if view.editable or view.connection_id == LOCAL_CONNECTION_ID:
            continue  # user connections are tested on create; local has nothing to probe until a download
        await asyncio.to_thread(run_and_store_connection_test, view.connection_id,
                                connections=providers, factory=provider_factory)
    infrastructure = overridden_provider(app, get_infrastructure_connection_service)()
    infrastructure_factory = overridden_provider(app, get_infrastructure_factory)()
    for view in infrastructure.list_connections():
        if view.editable:
            continue
        await asyncio.to_thread(run_and_store_infrastructure_connection_test, view.connection_id,
                                connections=infrastructure, factory=infrastructure_factory)
```

- Both runners already swallow probe failures into a FAILING status (`application/providers/connection_testing.py:188-198`; infrastructure equivalent at `application/infrastructure/connection_testing.py:92`). Wrap the whole task body in the same `try/except Exception: logger.exception("startup_connection_tests_failed")` pattern `lifespan` uses for boot steps; never block `yield`.
- Sequential, not parallel: a handful of probes, avoids rate limits.
- Log `logger.info("startup_connection_tests_finished", tested=count)`.
- The UI already polls connection lists; no polling change needed. If the inventory is open during boot, statuses update on the next refetch.

Frontend orientative:

```ts
export function availableProviderTypes(types, connections) {
  const connectedTypes = new Set(connections.map((connection) => connection.provider_type));
  return types.filter((type) => type.provider_type !== "local" && !connectedTypes.has(type.provider_type));
}
```

- Available items use `marker: <Plus size={12} aria-hidden="true" />` and label = provider display name; clicking does **not** select an inspector; it opens the form.
- "Connected" group `emptyNote`: "No connections yet. Add one to use its models."
- Read-only mode (no admin token): Available items still render but the header button and available items are disabled with `title={READ_ONLY_REASON}` (existing pattern `ProvidersPage.tsx:29,126`). `ResourceInventory` item needs `disabled?: boolean` + `title?: string` for this.
- Sort Connected items: in-use first, then by name. Pure function in `provider-inventory.ts`, tested.

## Dependencies

No new packages. Uses `lucide-react` `Plus`.

## Integration Notes

- `GET /providers/types` already returns every type; `ProviderTypeView` has no `user_creatable`, so providers filter `local` client-side (as `connection-form.ts:44-47` already does). Infrastructure uses `InfrastructureTypeView.user_creatable`.
- `ResourceInventory` is shared by exactly these two pages; extend it, don't fork it.
