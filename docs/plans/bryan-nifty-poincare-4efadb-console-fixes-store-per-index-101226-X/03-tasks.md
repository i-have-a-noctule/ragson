# Implementation Tasks

## Task Breakdown

### [Storage standby problems](04-implementation/01-storage-standby-problems/spec.md)
- [x] Add standby problems to the bay
- [x] Render each standby problem
- [x] Make the aside a link
- [x] Sort the chooser problems first
- [x] **Commit.** `fix(infrastructure): show failing standby connections on the storage screen` ← after steps 1-4
- [x] Store the error text
- [x] **Commit.** `fix(server): keep the cause of a failed storage connection test` ← after step 5

### [Index listing of every embedding model](04-implementation/02-index-listing-every-model/spec.md)
- [x] Mark the current model on the server
- [x] Accept index references in batch delete
- [x] Regenerate the wire types
- [x] Switch every screen to the every-model list
- [x] Key, tag and guard the rows
- [x] **Commit.** `fix(indexes): list the indexes of every embedding model on every screen` ← after steps 1-5

### [Model call retries](04-implementation/03-model-call-retries/spec.md)
- [x] Add the attempts source
- [x] Use it in every retry loop
- [x] Add the rate-limit backoff
- [x] **Commit.** `feat(sdk): read model call attempts at call time and wait longer on rate limits` ← after steps 1-3
- [x] Add the app settings table and store
- [x] Add the service and the endpoints
- [x] Feed the factory and the execution tuning
- [x] **Commit.** `feat(providers): save the attempts per model call in the app database` ← after steps 4-6
- [x] Accept the override
- [x] Apply it to every call of the experiment
- [x] **Commit.** `feat(experiments): override the attempts per model call for one experiment` ← after steps 7-8
- [x] Regenerate the wire types
- [x] Add the Model calls section
- [x] Add the experiment override
- [x] **Commit.** `feat(web): edit the attempts per model call on models and new experiment` ← after steps 9-11

### [Vector store per index (server)](04-implementation/04-vector-store-per-index-server/spec.md)
- [x] Add the lexical name
- [x] Use it in ingestion and BM25
- [x] Migrate the lexical collections on boot
- [x] **Commit.** `feat(sdk): give each vector store its own lexical collection` ← after steps 1-3
- [x] Add the store to the index schemas
- [x] List every target
- [x] Build into the chosen store
- [x] Delete and promote per store
- [x] **Commit.** `feat(indexes): store each index in a chosen vector store connection` ← after steps 4-7
- [x] Add the store to contenders
- [x] Group executions by store
- [x] Check readiness per store
- [x] **Commit.** `feat(experiments): run each contender against the store of its index` ← after steps 8-10
- [x] Remove the vector store from the re-index kinds
- [x] Delete a knowledge base in every store
- [x] **Commit.** `feat(infrastructure): stop re-indexing when the default vector store changes` ← after steps 11-12
- [x] Add the store to the MCP index tools
- [x] **Commit.** `feat(mcp): build and list indexes per vector store` ← after step 13

### [Vector store per index (UI)](04-implementation/05-vector-store-per-index-ui/spec.md)
- [x] Move the copy components
- [x] **Commit.** `refactor(web): move the copy prompt button to shared ui` ← after step 1
- [x] Add the prompt text
- [x] Add the picker
- [x] Send the store
- [x] **Commit.** `feat(knowledge-bases): choose the vector store of a new index` ← after steps 2-4
- [x] Add the Vector store column
- [x] Name a skipped store
- [x] Change the switch copy
- [x] **Commit.** `feat(knowledge-bases): show the vector store of each index` ← after steps 5-7
- [x] Add the store to the index choice
- [x] Name and send
- [x] Show it in Setup
- [x] **Commit.** `feat(experiments): pick and show the vector store of a contender index` ← after steps 8-10

### [Demo knowledge base](04-implementation/06-demo-knowledge-base/spec.md)
- [x] Delete the five folders
- [x] **Commit.** `chore(data): remove the committed test knowledge bases` ← after step 1
- [x] Read the bundle title
- [x] Add the Demo tag
- [x] **Commit.** `feat(knowledge-bases): name built-in knowledge bases from their bundle title` ← after steps 2-3
- [x] Rename the folder and the testset
- [x] Categorize every case
- [x] Add about 13 cases
- [x] Check every answer
- [x] Retire the old seed
- [x] Update the tests that name the old id
- [x] **Commit.** `feat(data): ship the curated demo noctule corp testset` ← after steps 4-9

## Task Order

```mermaid
flowchart LR
  M01[01 Storage standby problems]
  M02[02 Index listing every model] --> M04[04 Store per index server] --> M05[05 Store per index UI]
  M03[03 Model call retries]
  M06[06 Demo knowledge base]
```

Modules 01, 03 and 06 are independent. Run `make check` at the end of each module.

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.
