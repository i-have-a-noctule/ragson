# Implementation Tasks

## Task Breakdown

### [Tables family](04-implementation/01-tables-family/spec.md)
- [x] Add the table models
- [x] Add the identifier helpers
- [x] Add the profiler
- [x] Add the writer
- [x] Add the `TableStore` port and the SQLite store
- [x] Register the family in `.importlinter`
- [x] **Commit.** `feat(tables): add the tables family with a read-only sqlite store` ← after steps 1-6

### [Format-aware authoring](04-implementation/02-format-aware-authoring/spec.md)
- [x] Add the format families
- [x] Extract tables from a conversion
- [x] Add the table describer port and the template describer
- [x] Add `TableProfileAuthor`
- [x] Add `FormatRoutedAuthoring`
- [x] **Commit.** `feat(authoring): route tabular documents to table profiles` ← after steps 1-5
- [x] Add `LanguageModelTableDescriber` and its prompt
- [x] **Commit.** `feat(authoring): describe tables with an optional language model` ← after step 6

### [Chunk routing and breadcrumbs](04-implementation/03-chunk-routing-and-breadcrumbs/spec.md)
- [x] Add `ContentKind` and `content_kind_of`
- [x] Add `ChunkerRouter` and `build_chunker_router`
- [x] Use the router in ingestion and in the preview
- [x] **Commit.** `feat(chunking): route chunkers by content kind` ← after steps 1-3
- [x] Add the breadcrumb option and field
- [x] Build the breadcrumb in the chunker base
- [x] Store the breadcrumb (record format 3)
- [x] Bump `CHUNKING_ALGORITHM_VERSION` to 2
- [x] Add the `-breadcrumb` suffix to the index id and regenerate the API types
- [x] **Commit.** `feat(chunking): add optional chunk breadcrumbs` ← after steps 4-8

### [Source documents family](04-implementation/04-source-documents-family/spec.md)
- [x] Add the schemas, errors and port
- [x] Add `ConvertedMarkdownReader`
- [x] Register the family in `.importlinter`
- [x] **Commit.** `feat(source-documents): add the source document reader family` ← after steps 1-3

### [Pluggable agent tools](04-implementation/05-pluggable-agent-tools/spec.md)
- [x] Add the `AgentTool` base
- [x] Move `search`, `read_concept` and `follow_links` into their own files
- [x] Change the toolbox into a registry
- [x] Give the strategy a list of tools (server factory included)
- [x] Render the tool guidance in the navigation prompt
- [x] **Commit.** `refactor(strategies): move agentic tools into pluggable AgentTool classes` ← after steps 1-5
- [x] Extend `AgentToolName` and `AgenticParameters`, then regenerate the API types
- [x] Add `ReadDocumentTool`
- [x] Add `QueryTableTool`
- [x] **Commit.** `feat(strategies): add read_document and query_table agent tools` ← after steps 6-8

### [Server wiring](04-implementation/06-server-wiring/spec.md)
- [x] Add the strategy to the manifest and the draft
- [x] Add `build_table_profile_author`
- [x] Route `compose_bundle` by format and write the tables
- [x] Publish the tables file
- [x] Accept the form field and regenerate the API types
- [x] **Commit.** `feat(server): choose the tabular strategy per knowledge base and store tables` ← after steps 1-5
- [x] Add `OptionalAgentTools`
- [x] Build the tool list in the factory
- [x] Wire `OptionalAgentTools` in `composition.py`
- [x] **Commit.** `feat(server): give the agent the new tools when their conditions hold` ← after steps 6-8

### [Web UI](04-implementation/07-web-ui/spec.md)
- [x] Add the tabular strategy model
- [x] Show the "Tables" choice in the Organise step
- [x] Send the choice with the draft
- [x] **Commit.** `feat(web): choose how tables are handled in the organise step` ← after steps 1-3
- [x] Mirror the index id suffix and the description
- [x] Add the toggle to `ChunkingStrategyFields`
- [x] **Commit.** `feat(web): add the breadcrumb toggle to chunking` ← after steps 4-5
- [x] Put the new parameters in the tools stage
- [x] Name the new tools in the run viewer
- [x] **Commit.** `feat(web): show the new agent tools in architectures and runs` ← after steps 6-7

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Task Order

```mermaid
flowchart LR
  M1[01 Tables family] --> M2[02 Format-aware authoring]
  M1 --> M3[03 Chunk routing + breadcrumbs]
  M2 --> M4[04 Source documents]
  M1 --> M5[05 Agent tools]
  M4 --> M5
  M2 --> M6[06 Server wiring]
  M3 --> M6
  M5 --> M6
  M3 --> M7[07 Web UI]
  M5 --> M7
  M6 --> M7
```
