# Infrastructure API Implementation

## Overview

This module adds the HTTP surface for infrastructure connections, mirroring `/providers`. It also enforces strategy availability in the existing RAG and evaluation endpoints.

## Files to Modify/Create

- `api/infrastructure/__init__.py` (new)
- `api/infrastructure/schemas.py` (new): `InfrastructureCatalogResponse(types: list[InfrastructureTypeView], secrets_storage_available: bool, admin_token_configured: bool)`.
- `api/infrastructure/dependencies.py` (new): the `infrastructure_errors_to_http()` context manager.
- `api/infrastructure/router.py` (new): `infrastructure_router`.
- `api/dependencies.py`: add the `ensure_strategies_available_or_http(strategies, resolver)` helper.
- `api/rag/router.py`
  - `GET /rag/strategies/parameters` injects `resolver: InfrastructureResolver = Depends(get_infrastructure_resolver)` and calls `describe_strategy_parameters(graph_enabled=resolver.graph_enabled())`.
  - `/rag/execute` and `/rag/batch` call `ensure_strategies_available_or_http` before work starts.
  - `/rag/execute` additionally maps `StrategyUnavailableError` to 409, as defense in depth for the race where a graph is deactivated between check and build.
- `api/evaluations/router.py`: call `ensure_strategies_available_or_http(request.strategies, resolver)` before submitting the job.
- `main.py`: `app.include_router(infrastructure_router)` after `providers_router`.

## Implementation Guidelines

### Router (orientative)

```python
infrastructure_router = APIRouter(
    prefix="/infrastructure", tags=["infrastructure"], route_class=InputRedactingRoute
)
admin_only = [Depends(require_admin_token)]  # reused from api/providers/dependencies.py


@infrastructure_router.get("/types", response_model=InfrastructureCatalogResponse)
def list_infrastructure_types(
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
    settings: Settings = Depends(get_settings),
) -> InfrastructureCatalogResponse:
    return InfrastructureCatalogResponse(
        types=infrastructure_type_views(),
        secrets_storage_available=connections.secrets_storage_available,
        admin_token_configured=is_admin_token_configured(settings),
    )


@infrastructure_router.post(
    "/connections",
    status_code=201,
    dependencies=admin_only,
    response_model=InfrastructureConnectionView,
)
def create_infrastructure_connection(
    request: CreateInfrastructureConnectionRequest,
    background_tasks: BackgroundTasks,
    connections=Depends(get_infrastructure_connection_service),
    factory=Depends(get_infrastructure_factory),
):
    with infrastructure_errors_to_http():
        connection = connections.create_connection(request)
    background_tasks.add_task(
        run_and_store_infrastructure_connection_test,
        connection.connection_id,
        connections=connections,
        factory=factory,
    )
    return connection
```

Other endpoints follow the table in `03-design.md`:

- **PATCH**: re-test in the background only if `request.changes_credentials`.
- **DELETE**: returns `Response(status_code=204)`.
- **POST /test**: runs synchronously through `run_infrastructure_connection_test` and returns the status.
- **GET /defaults**: `connections.defaults_view()`.
- **GET /database-copy**: `request.app.state.database_copy.latest()`.

### `PUT /infrastructure/defaults`

```python
@infrastructure_router.put(
    "/defaults", dependencies=admin_only, response_model=InfrastructureChange
)
def update_infrastructure_defaults(
    request: UpdateInfrastructureDefaultsRequest,
    http_request: Request,
    background_tasks: BackgroundTasks,
    connections=...,
    resolver=...,
    factory=...,
    settings=...,
):
    with infrastructure_errors_to_http():
        previous_database = factory.app_database(resolver.resolve(InfrastructureKind.DATABASE))
        previous_database_id = connections.active_connection_id(InfrastructureKind.DATABASE)
        changes = connections.update_defaults(request.active)
        ...  # per-kind side effects, exactly as described in 06-composition-and-lifecycle/spec.md
    return InfrastructureChange(
        defaults=connections.defaults_view(),
        vector_store_reindex_started=...,
        database_copy_started=...,
    )
```

Keep the handler under complexity 10 by delegating to `application/infrastructure/switching.py::plan_infrastructure_side_effects(changes) -> (reindex: bool, database_change: tuple[str, str] | None)`.

### Error mapping (`api/infrastructure/dependencies.py`)

```python
NOT_FOUND_ERRORS = (UnknownInfrastructureConnectionError,)
CONFLICT_ERRORS = (
    ReadOnlyInfrastructureConnectionError,
    ActiveInfrastructureConnectionError,
    InfrastructureConnectionLockedError,
    ProviderSecretsUnavailableError,
    DatabaseCopyInProgressError,
)
UNPROCESSABLE_ERRORS = (InvalidInfrastructureConfigurationError, UnknownInfrastructureTypeError)
UNAVAILABLE_ERRORS = (InfrastructureConnectionStoreError, InfrastructureUnavailableError)


@contextmanager
def infrastructure_errors_to_http() -> Iterator[None]:
    try:
        yield
    except NOT_FOUND_ERRORS as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    except UNPROCESSABLE_ERRORS as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except SecretDecryptionError as error:
        logger.error("infrastructure_secret_decryption_failed", error=str(error))
        raise HTTPException(status_code=503, detail=SECRET_DECRYPTION_DETAIL) from error
    except UNAVAILABLE_ERRORS as error:
        logger.error("infrastructure_store_failed", error=str(error))
        raise HTTPException(status_code=503, detail=str(error)) from error
```

Use the `status.HTTP_*` constants as `api/providers/dependencies.py` does (`HTTP_422_UNPROCESSABLE_CONTENT`).

### Strategy availability helper (`api/dependencies.py`)

```python
def ensure_strategies_available_or_http(
    strategies: Iterable[StrategyName], resolver: InfrastructureResolver
) -> None:
    try:
        ensure_strategies_available(strategies, graph_enabled=resolver.graph_enabled())
    except StrategyUnavailableError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
```

### Store unavailability in other routers

`get_vector_store` and `get_app_database` can now raise `InfrastructureUnavailableError` from inside `Depends`, for example when an active Qdrant is down. Map it to 503 in a single place:
- add a FastAPI exception handler for `InfrastructureUnavailableError` in `main.py`, returning `JSONResponse(status_code=503, content={"detail": str(error)})`.

The codebase avoids global handlers. This is the one justified exception, because dependency-construction errors are raised before any route body exists. Mention it in a one-line comment.

## Dependencies

- Modules 02, 05 and 06.
- From `api/providers/dependencies.py`: `require_admin_token`, `is_admin_token_configured`, `InputRedactingRoute`.
- From `api/dependencies.py`: `SECRET_DECRYPTION_DETAIL`.

## Integration Notes

- The frontend (module 08) relies on:
  - `GET /infrastructure/types`, `/connections` and `/defaults`, polled after writes;
  - `PUT /defaults` returning `InfrastructureChange` with `vector_store_reindex_started` / `database_copy_started`;
  - `GET /database-copy` for copy progress.
- All write routes need the admin bearer token. The Astro dev proxy injects it.
