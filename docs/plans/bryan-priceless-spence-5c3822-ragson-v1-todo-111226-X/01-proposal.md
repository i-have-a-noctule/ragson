# Ragson v1: the four Todo issues

> "Four tickets, one branch, zero excuses. The graph database finally lost weight, and now the prompts can be blamed by name."
> - El Barto

## Overview

**Request**: Plan all the issues in the Todo column of the Linear project Ragson v1. Pull the latest `develop` first.

**Created**: 2026-12-11

**Issues**

| Issue | Title | Modules |
|---|---|---|
| CER-118 | Default infra changes | 01, 02 |
| CER-110 | Audit the result in each stage in the pipeline | 03, 04, 05 |
| CER-92 | Different ways to give the context to the agent | 06, 07 |
| CER-91 | Show and personalize the prompts | 08, 09, 10 |

## What

- **CER-118.** Memgraph replaces Neo4j as the default graph store. Neo4j stays as an option. PostgreSQL becomes the default app database in Docker. SQLite stays the fallback without Docker.
- **CER-110.** Every run records a typed audit: the search queries, the candidates before each cut, the passages each step dropped, the prompt sent to the answer model and the answer. A level 2 screen shows the audit stage by stage. The MCP server gets a `get_run_audit` tool.
- **CER-92.** Each contender chooses how the answer model gets the context: "Inject passages" (the default, today) or "Search tool". In tool mode the answer model calls a search tool that runs the contender's own retrieval, with metadata filters from the document frontmatter.
- **CER-91.** The answer prompts are visible and configurable. Three built-in answer approaches ship: Direct, Quote first and Reason first. A new Prompts section saves custom approaches. Each contender picks one. The answer contract stays locked.

## Why

The product compares RAG configurations. Today a user can not see why a contender failed, can not change how the answer model receives context, and can not change the answer prompt. The default stack also starts a 700 MB Neo4j and keeps the app data in SQLite.

## Impact

- 10 modules, one branch, one PR.
- New wire fields: `RAGResult.audit`, `RankedRetrievalParameters.context_delivery` and `max_searches`, `ParameterSpec.shown_when`, `RAGQuery.answer_approach`, `Contender.answer_approach`.
- New server domain `prompts` with the table `saved_prompts`.
- New frontend feature `prompts`, an eighth sidebar section, and the level 2 route of a run audit.
- `docker-compose.yml` starts Memgraph and PostgreSQL. It does not start Neo4j.

## Flow

```mermaid
flowchart LR
  Q[Question] --> E[Query enrichment]
  E --> R[Retrieve candidates]
  R --> K[Rerank / select]
  K -->|Inject passages| A[Answer model]
  A -.->|Search tool: search with filters| R
  A --> ANS[Answer]
  subgraph Audit [RAGResult.audit]
    E
    R
    K
    A
  end
  P[Answer approach: built in or saved] --> A
```

## Order

```mermaid
flowchart LR
  M01[01 Memgraph] --> M02[02 Postgres]
  M03[03 Audit capture] --> M04[04 Audit screen]
  M03 --> M05[05 Audit MCP]
  M03 --> M06[06 Search tool]
  M06 --> M07[07 Search tool UI]
  M06 --> M08[08 Answer approaches]
  M08 --> M09[09 Prompt library API]
  M09 --> M10[10 Prompts section UI]
```

## Watch out

> [!WARNING]
> Remove the old data before the first boot. The user chose a fresh start: run `docker compose down -v` and delete `data/*.sqlite3`. No code copies SQLite data into PostgreSQL.

> [!WARNING]
> Regenerate the wire types after each backend unit. Run `pnpm generate:api`, because the pre-push hook fails on a stale `schema.gen.ts`.

> [!WARNING]
> Add a default to every new field of `RAGResult`, `Contender` and the parameter models. Stored payloads and the legacy reader validate against these models.
