# Project CLAUDE.md Implementation

## Overview

Create `rag-backend/CLAUDE.md` (requested explicitly by the user) so every future session knows the structure, the family contract pattern and where each kind of code goes. Written last, from the final code, so it never describes an intermediate state.

## Files to Modify/Create

- `CLAUDE.md` (new, repository root of `rag-backend`).

## Implementation Guidelines

Write it from the **actual** tree after module 13 (run `find packages -name '*.py' -path '*rag_sdk*' | sort` and check each statement). Keep it short and imperative; tables over prose. Required sections and content:

1. **Layout** — the two workspace packages, one line each; the `rag_sdk` family list (`core, tracing, knowledge, chunks, chunking, language_models, embeddings, decisions, vector_stores, graph_stores, retrieval, reranking, strategies, evaluation, ingestion, integrations/<vendor>`); the `rag_server` layers (`main → api → composition → application → infrastructure → config`).
2. **Dependency rules** — `rag_sdk` never imports `rag_server`; SDK families never import `rag_sdk.integrations`; vendor SDK imports only inside `rag_sdk/integrations/<vendor>/`; enforced by `uv run lint-imports`.
3. **Family contract pattern** — every family = `base.py` (ABC only) + `schemas.py` + `errors.py` + one file per implementation; public operation is a `@final` method on the base taking one frozen request DTO and returning one frozen result DTO; implementations override only `_`-prefixed `@abstractmethod` hooks with `@override`; `name: ClassVar[<Family>Name]` StrEnum; keyword-only constructors; tuning in a frozen `*Config`; tracing injected via `Component(tracing=...)`. Include the 12-line `Retriever` skeleton as the canonical example.
4. **Behaviour contracts** — scores in `[0, 1]`, higher is better; rerank failures → `RerankResult.status == "fallback"`; vector/graph stores: empty reads on missing collections, vendor errors wrapped in `<Family>OperationError`; authentication errors always propagate; every model-consuming result carries `usage: ModelUsage`.
5. **Adding a new implementation** — checklist: subclass the family ABC, set `name` (add the enum member), implement hooks, declare `vendor_errors` (clients), add the extra to `packages/rag-sdk/pyproject.toml` via `uv add --package rag-sdk --optional <extra> <dep>`, wire it in the matching `rag_server` factory, add the import-linter forbidden module if it is a new vendor SDK.
6. **Where things go** — table: schema → `schemas.py`; domain error → `errors.py`; port → `base.py`; static catalog → `rag_server/infrastructure/catalogs/*_catalog.py`; runtime tracker → `rag_server/application/<domain>/registry.py`; orchestration → `rag_server/application/<domain>/service.py`; construction → `factory.py` / `composition.py`.
7. **Commands** — `uv sync`, `uv run uvicorn rag_server.main:app`, `uv run pytest`, `uv run ruff check`, `uv run pyright`, `uv run lint-imports`; dependencies only through the `uv` CLI.
8. **Data migrations** — first boot after this refactor rebuilds every vector collection without a manifest (legacy format, includes Chroma L2 collections) and migrates the six legacy connection tables into `connections` / `connection_statuses` / `connection_defaults`.
9. **Conventions pointer** — names spelled out (no `kb`, `rrf`), structured logging (`event_name`, key-values), no comments by default — reference the user's global guidelines instead of restating them.

Length target: under 200 lines.

## Dependencies

- Modules 01–14 complete.

## Integration Notes

- The plan folder `docs/plans/master-primitive-contracts-sdk-181026/` is not referenced from `CLAUDE.md` (plans are history; `CLAUDE.md` describes the present).
