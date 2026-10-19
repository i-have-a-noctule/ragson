# Infrastructure Layer: Configurable Vector, App and Graph Databases

> "Nothing says 'enterprise-ready' like letting the user pick five vector databases, three SQL dialects and a graph store from a dropdown, then wondering why their history vanished when they clicked 'Mongo'."
> - El Barto

## Overview

**Request**: Handle the infrastructure layer the same way the model layer is handled, configurable through ENV or the app UI. Support the most popular vector (RAG) databases, let the app's own records (execution history, datasets, …) live in SQLite (default), PostgreSQL or MongoDB, and only activate graph search when a Neo4j database is configured via UI or ENV.

**Created**: 2026-10-17

## What

A new **infrastructure connections** layer that mirrors the provider layer:

- **Three kinds**, each with exactly one active connection:
  - **Vector store**: Chroma (default), Qdrant, pgvector, Weaviate, Pinecone.
  - **App database**: SQLite (default), PostgreSQL, MongoDB. It holds execution history and evaluation datasets.
  - **Graph store**: Neo4j. It is optional; with no Neo4j configured, graph features are disabled.
- **Three connection sources**, as in the provider layer:
  - `builtin:` connections come from today's defaults.
  - `env:` connections are discovered from env vars and are read-only.
  - `usr_` connections are created in the UI. Their secrets are encrypted with the existing Fernet keys.
- **Hot swap**: changing the active connection in the UI applies without a restart.
  - Switching the vector store re-ingests the knowledge bases in the background.
  - Switching the app database starts fresh, unless the user asks to copy history and datasets over.
- **Graph-aware strategies**:
  - `knowledge_graph` is shown as disabled, with a reason, when no graph is configured.
  - `agentic` drops its `follow_links` tool.
  - Ingestion, bootstrap and `/health` work without Neo4j.
- **The Infrastructure UI section**, currently an empty placeholder, becomes the place to manage all of this.

## Why

- Today all three stores are hardcoded singletons in `composition.py`: Chroma, Neo4j with default credentials, and raw-`sqlite3` history.
  - Using another store means editing code.
  - Neo4j is a hard dependency: if it is down, ingestion returns 500s, and a rebuild can delete the vector collection.
- Model providers are already pluggable through ENV and UI. The infrastructure is the last part of the stack that is not.

## Impact

- **Backend, new packages**:
  - `domain/infrastructure/`
  - `application/infrastructure/`
  - `infrastructure/connections/`
  - `infrastructure/database/`
  - four new vector adapters in `infrastructure/stores/`
  - `api/infrastructure/`
- **Backend, modified**:
  - `composition.py`: store getters become resolved and revision-keyed.
  - `config.py`: Neo4j defaults removed; per-kind connection ids added.
  - strategies, ingestion, bootstrap, health and the evaluations router.
- **Removed**:
  - `infrastructure/history/sqlite_store.py` and `schema.sql`, replaced by SQLAlchemy Core.
  - the `rag-data` compose service.
- **Frontend**:
  - a new Infrastructure section, with a hook, API client and schemas.
  - strategy checkboxes driven by backend availability.
  - updated health text.
- **New dependencies**: sqlalchemy, psycopg, pymongo, qdrant-client, pgvector, weaviate-client, pinecone.

## Flow

```
                 ┌──────────────── control plane (always local SQLite: data/providers.sqlite3) ─────────────┐
 ENV (.env) ───► │ env:<type> connections (read-only)       infrastructure_connections (usr_*, encrypted) │
 UI  (/infra) ──►│ builtin:chroma / builtin:sqlite          infrastructure_kind_defaults (active per kind)│
                 └──────────────────────────────┬─────────────────────────────────────────────────────────┘
                                                │ InfrastructureResolver.resolve(kind) → InfrastructureKey(id, revision)
                                                ▼
                                   InfrastructureFactory (cache by key, evict on change)
                     ┌──────────────────────────┼───────────────────────────┐
                     ▼                          ▼                           ▼
               VectorStore                 AppDatabase                 GraphStore | None
   chroma│qdrant│pgvector│weaviate│pinecone  sqlite│postgres│mongodb        neo4j │ (disabled)
                     │                          │                           │
        retrievers / ingestion          history + datasets       knowledge_graph strategy,
        (re-ingest on switch)           (optional copy on switch) agentic follow_links
```
