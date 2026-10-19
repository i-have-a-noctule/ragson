# Providers API Slice Implementation

## Overview

The new `api/providers/` vertical slice exposes the catalog, connections (CRUD, test, models), role defaults and local models. Write endpoints require the admin token.

## Files to Modify/Create

- `api/providers/__init__.py` (new): empty.
- `api/providers/router.py` (new): `router = APIRouter(prefix="/providers", tags=["providers"])`.
- `api/providers/dependencies.py` (new): `require_admin_token`, plus `get_provider_connection_service` re-wired from composition.
- `api/providers/schemas.py` (new): `ProviderCatalogResponse`, `LocalModelDownloadRequest`, `LocalModelInspectRequest`. Everything else is reused from `application/providers/schemas.py`.
- `main.py:11-21`: add `app.include_router(providers_router)`.

## Implementation Guidelines

### Admin token guard
```python
bearer_scheme = HTTPBearer(auto_error=False)


def require_admin_token(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    settings: Settings = Depends(get_settings),
) -> None:
    if settings.admin_api_token is None or not settings.admin_api_token.get_secret_value():
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "admin token not configured (set ADMIN_API_TOKEN)"
        )
    expected = settings.admin_api_token.get_secret_value().encode()
    provided = (credentials.credentials if credentials else "").encode()
    if not hmac.compare_digest(provided, expected):
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            "invalid admin token",
            headers={"WWW-Authenticate": "Bearer"},
        )
```
Attach it per route with `dependencies=[Depends(require_admin_token)]` on every POST, PUT, PATCH and DELETE.

### Endpoints

| Method & path | Auth | Body / params | Response | Errors |
|---|---|---|---|---|
| GET `/providers/types` | open | — | `ProviderCatalogResponse{types: list[ProviderTypeView], secrets_storage_available: bool, admin_token_configured: bool}` | — |
| GET `/providers/connections` | open | — | `list[ProviderConnectionView]` | — |
| GET `/providers/connections/{connection_id}` | open | — | `ProviderConnectionView` | 404 Unknown |
| POST `/providers/connections` | admin | `CreateProviderConnectionRequest` | 201 `ProviderConnectionView`; BackgroundTask runs the test | 409 SecretsUnavailable, 422 InvalidConfiguration/UnknownType |
| PATCH `/providers/connections/{connection_id}` | admin | `UpdateProviderConnectionRequest` | `ProviderConnectionView`; BackgroundTask runs the test when credentials or capabilities changed | 404, 409 ReadOnly/SecretsUnavailable, 422 |
| DELETE `/providers/connections/{connection_id}` | admin | — | 204 | 404, 409 ReadOnly |
| POST `/providers/connections/{connection_id}/test` | admin | `ConnectionTestRequest{models: dict[ProviderCapability, str] = {}}` | `ConnectionStatus` (persisted) | 404, 409 Locked |
| GET `/providers/connections/{connection_id}/models` | open | `?capability=llm&live=false` | `list[ProviderModelOption]` | 404, 409 Locked (only when live=true) |
| GET `/providers/defaults` | open | — | `RoleDefaultsView` | — |
| PUT `/providers/defaults` | admin | `UpdateRoleDefaultsRequest{defaults: dict[ProviderRole, ProviderSelection \| None]}` (a role that is present but null clears the stored default) | `RoleDefaultsView` | 422 CapabilityNotEnabled/Unknown/NotDownloaded |
| GET `/providers/local-models` | open | `?capability=` | `list[LocalModelInfo]` (registry state merged) | — |
| POST `/providers/local-models/inspect` | open (read-only HF call) | `LocalModelInspectRequest{model_id, capability}` | `LocalModelInfo` | 422 invalid id / unsupported library, 502 HF unreachable |
| POST `/providers/local-models/download` | admin | `LocalModelDownloadRequest{model_id, capability, accept_remote_code: bool = False}` | 202 `LocalModelInfo` (state=downloading) | 422 remote code not accepted / invalid id |
| DELETE `/providers/local-models?model_id=...` | admin | query `model_id` | 204 | 409 if referenced by a role default |

- The model ids contain `/`, so local-model routes take the id in the body or a query string, never in the path.
- `inspect` is a POST because it takes a body. It reads only and writes nothing, so it does not require the admin token.
- BackgroundTask test: `background_tasks.add_task(run_and_store_connection_test, service, factory, connection_id)`. The function catches every exception and stores a `FAILING` status, so it never raises into Starlette's log as an unhandled error.
- Error mapping follows the existing pattern: per-route `try/except` and then `HTTPException`. To keep routes short, put the shared mappings in `api/providers/dependencies.py::provider_errors_to_http()`, a context manager.
  ```python
  @contextmanager
  def provider_errors_to_http() -> Iterator[None]:
      try:
          yield
      except UnknownProviderConnectionError as error:
          raise HTTPException(404, str(error)) from error
      except (
          ReadOnlyConnectionError,
          ProviderSecretsUnavailableError,
          LocalModelNotDownloadedError,
      ) as error:
          raise HTTPException(409, str(error)) from error
      except (
          InvalidProviderConfigurationError,
          UnknownProviderTypeError,
          CapabilityNotEnabledError,
      ) as error:
          raise HTTPException(422, str(error)) from error
      except SecretDecryptionError as error:
          logger.error("provider_secret_decryption_failed", error=str(error))
          raise HTTPException(
              503, "stored provider secrets cannot be decrypted; check PROVIDER_SECRETS_MASTER_KEYS"
          ) from error
  ```
- Never echo request secrets in error messages. pydantic validation errors for `SecretStr` fields already mask the value, but double-check that the 422 body does not include the raw `secrets` input. If it does, add `json_schema_extra` handling, or catch `RequestValidationError` for this router and strip `input` from the errors.

## Dependencies

Modules 06 and 07, and `config.Settings.admin_api_token` (module 01).

## Integration Notes

- The frontend (module 10) consumes exactly these shapes. Mirror them in `rag-frontend/src/lib/providers/schemas.ts`.
- There is no CORS, and the frontend reaches this API only through the Astro dev proxy, which also injects the admin token.
