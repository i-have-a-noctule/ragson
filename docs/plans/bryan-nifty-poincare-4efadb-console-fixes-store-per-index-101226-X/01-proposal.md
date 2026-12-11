# Console fixes, model call retries, a vector store per index, and a demo

> "Five tickets, one plan. The LED was right all along: something was failing. It simply refused to say where, like every good production system."
> - El Barto

## Overview

**Request**: Plan five changes from Linear. (1) The Storage section shows an error, but the Storage screen shows no cause. (2) New experiment counts two indexes for a knowledge base, but the knowledge base screen shows one. (3) Make the retry of model calls configurable, mainly for rate limits. (4) Let each index use its own vector store, so experiments compare the same index on different vector databases. Make this possibility obvious, with a prompt to copy for a coding agent. (5) Ship a demo knowledge base with a curated testset and a name prefix.

**Created**: 10 December 2026

## What

| # | Change | Kind |
|---|---|---|
| 1 | The Storage screen lists every failing standby connection with its cause and its fix. | Bug fix |
| 2 | Every index screen lists the indexes of every embedding model. A tag marks the current Embedding role model. | Bug fix |
| 3 | "Attempts per model call" becomes an app setting on the Models screen and a per-experiment override. A rate limit waits longer. | Feature |
| 4 | An index belongs to one vector store connection. The index builder asks for the store. Experiments compare one index on two stores. | Feature |
| 5 | `noctule_corp` becomes the built-in demo "Demo · Noctule Corp" with a curated testset of about 40 cases. Five test leftovers go. | Feature |

## Why

- **Storage.** The sidebar counts every connection, but the screen draws only the active one of each kind. A failing standby connection has no visible row. This breaks the rule "A failure says its cause in the console".
- **Indexes.** The experiment picker counts the indexes of every embedding model. The details screen counts only the indexes of the Embedding role default. An index built with an earlier default model becomes invisible.
- **Retries.** The retry loop exists, but `PROVIDER_MAX_ATTEMPTS` is env only. `ExecutionTuning.provider_max_attempts` records a value that no call reads. The backoff stops at 8 s, which is too short for a rate limit.
- **Store per index.** Today the app has one active vector store. A switch re-indexes everything. The user cannot compare the latency of Qdrant against pgvector on the same chunks.
- **Demo.** A new user has no data. The repo already holds a curated corpus, but its name says nothing and its testset has no categories.

## Impact

- `rag_sdk`: a retry policy object, a longer rate-limit backoff, a lexical collection suffix per vector store.
- `rag_server`: index identity gains `vector_store_connection_id`. Index listing reads every vector store connection. Experiments group contenders by store. A new app database table holds the model call settings.
- `apps/web-frontend-ui`: Storage screen, knowledge base screens, index builder, Models screen, New experiment, experiment Setup.
- `apps/agent-interface`: the MCP index tools accept and show the store.
- Data: one knowledge base renamed, one testset curated, five folders deleted.

## Flow

```mermaid
flowchart LR
  subgraph Today
    A1[Index builder] --> V1[(Active vector store)]
    Q1[Experiment contender] --> V1
  end
  subgraph Proposed
    A2[Index builder] -->|store picker| V2[(Qdrant)]
    A2 -->|store picker| V3[(pgvector)]
    Q2[Contender A: index @ Qdrant] --> V2
    Q3[Contender B: index @ pgvector] --> V3
    V2 -.lexical suffix q.-> L[(SQLite FTS5)]
    V3 -.lexical suffix p.-> L
  end
```

## Module order

```text
01 storage-standby-problems   (independent)
02 index-listing-every-model  ──► 04 vector-store-per-index-server ──► 05 vector-store-per-index-ui
03 model-call-retries         (independent)
06 demo-knowledge-base        (independent)
```

## Watch out

> [!WARNING]
> Expect one lexical rebuild on the first boot after module 04. Every lexical collection gets a store suffix, so the migration copies each one to its new name.

> [!WARNING]
> Expect one full embed of the demo on the first boot after module 06. The folder id changes from `noctule_corp` to `demo_noctule_corp`, so its collection names change.

> [!WARNING]
> Do not change the active vector store to move data any more. After module 04 a switch only changes the store of new indexes. The default index of each knowledge base stays where it is built.
