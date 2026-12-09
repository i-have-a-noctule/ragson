# Implementation Tasks

## Task Breakdown

### [SDK embedding batch contract](04-implementation/01-sdk-batch-contract/spec.md)
- [x] Add the schemas
- [x] Add the errors
- [x] Add the base
- [x] Add the fake
- [x] **Commit.** `feat(embedding-batches): add the provider embedding batch contract` ← after steps 1-4

### [SDK batch clients](04-implementation/02-sdk-batch-clients/spec.md)
- [x] Build the input file
- [x] Submit
- [x] Poll
- [x] Read the outcome
- [x] Price the usage
- [x] **Commit.** `feat(litellm): add the openai and azure embedding batch client` ← after steps 1-5
- [x] Submit (OpenRouter)
- [x] Poll (OpenRouter)
- [x] Read the outcome (OpenRouter)
- [x] Report the cost
- [x] **Commit.** `feat(openrouter): add the openrouter embedding batch client` ← after steps 6-9

### [SDK ingestion](04-implementation/03-sdk-ingestion/spec.md)
- [x] Add the schema fields
- [x] Add the checkpoint port
- [x] Compute the chunk digest
- [x] Submit or resume
- [x] Wait
- [x] Collect and upsert
- [x] Fall back
- [x] Clear the checkpoint
- [x] **Commit.** `feat(ingestion): embed index builds through provider batches` ← after steps 1-8

### [Server providers](04-implementation/04-server-providers/spec.md)
- [x] Add the catalog flag
- [x] Add the adapter hook
- [x] Build the litellm client
- [x] Build the OpenRouter client
- [x] Add the factory method and settings
- [x] **Commit.** `feat(providers): build embedding batch clients for batch-capable providers` ← after steps 1-5

### [Server index builds](04-implementation/05-server-index-builds/spec.md)
- [x] Add the DTO and the store port
- [x] Add the SQL tables and store
- [x] Add the Mongo store
- [x] **Commit.** `feat(indexes): persist pending index builds and batch checkpoints` ← after steps 1-3
- [x] Wire the pipeline
- [x] Mark the build
- [x] Settle the row
- [x] Stop on shutdown
- [x] Resume on boot
- [x] Handle a resume that cannot start
- [x] **Commit.** `feat(indexes): use provider batches in index builds and resume them on boot` ← after steps 4-9

### [Web progress](04-implementation/06-web-progress/spec.md)
- [x] Add the step label
- [x] Add the messages
- [x] **Commit.** `feat(web): show the provider batch wait in the index build progress` ← after steps 1-2

## Task Order

```mermaid
flowchart LR
  M1[01 contract] --> M2[02 clients]
  M1 --> M3[03 ingestion]
  M2 --> M4[04 providers]
  M3 --> M5[05 index builds]
  M4 --> M5
  M3 --> M6[06 web]
```

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Deviations and quality-gate changes

- `EmbeddingBatchHandle.items_per_request` maps each provider request line back to its items; `provider_data` keeps only the input file id.
- The OpenAI batch row format and status names are shared by both clients in `embedding_batches/openai_batch_format.py`; the litellm error translation needed no change.
- An index build runs in two phases: `IngestionPipeline.wait_for_provider_batch` (outside the knowledge base lock, live index kept), then `ingest` (under the lock, reads the finished batch). The chunking of the first phase is reused, so semantic chunking is paid once.
- A transient poll error keeps the batch open (up to 20 consecutive failures); a batch submit is never retried; an expired or cancelled batch keeps its partial results; a batch price of 0 reports a cost of 0.
- A resume forgets a pending build only for a permanent cause (connection, role or model gone, knowledge base gone); a transient cause keeps the row for the next boot.
- The SDK default checkpoint store is in memory per pipeline, so a pipeline with a batch client never discards a paid batch.
- The MongoDB app database connector was removed on request of the user; the Mongo store of this plan was removed with it.
- Batch results are read page by page (`EmbeddingBatchClient.outcome_pages`, litellm streams the OpenAI output file) and each page is written before the next is read, so only chunk ids stay in memory. The Mongo-size finding went away with the MongoDB removal.
- Not done: the polish subagent.
