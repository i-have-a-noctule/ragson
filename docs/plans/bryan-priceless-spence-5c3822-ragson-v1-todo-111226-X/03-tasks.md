# Implementation Tasks

## Task Breakdown

### [01 Memgraph graph store (CER-118)](04-implementation/01-memgraph-graph-store/spec.md)
- [x] 1. Open the Neo4j adapter for subclasses.
- [x] 2. Add `MemgraphGraphStore`.
- [x] 3. Add the extra.
- [x] **Commit.** `feat(graph-stores): add the memgraph graph store` ← after steps 1-3
- [x] 4. Add the catalog type.
- [x] 5. Build the client.
- [x] 6. Change compose and env.
- [x] 7. Add the logo.
- [x] **Commit.** `feat(infrastructure): wire memgraph as the default graph store` ← after steps 4-7

### [02 PostgreSQL as the default app database (CER-118)](04-implementation/02-postgres-default-database/spec.md)
- [x] 1. Start `postgres-app` by default.
- [x] 2. Point the server at it.
- [x] 3. Update `.env.example`.
- [x] **Commit.** `feat(infrastructure): make postgresql the default app database` ← after steps 1-3

### [03 Stage audit capture (CER-110)](04-implementation/03-stage-audit-capture/spec.md)
- [x] 1. Add the audit schemas.
- [x] 2. Record retrieval, fusion, graph and rerank.
- [x] 3. Record enrichment and selection.
- [x] 4. Record the prompt and the answer.
- [x] 5. Record the agentic loop.
- [x] **Commit.** `feat(strategies): record a typed stage audit in every run` ← after steps 1-5
- [x] 6. Add `RunAudit` and the service method.
- [x] 7. Add the route and regenerate the types.
- [x] **Commit.** `feat(experiments): serve the audit of one run` ← after steps 6-7

### [04 Stage audit screen (CER-110)](04-implementation/04-stage-audit-screen/spec.md)
- [x] 1. Add the query and the view model.
- [x] 2. Add the route.
- [x] 3. Build the screen.
- [x] 4. Link to it.
- [x] **Commit.** `feat(experiments): add the run audit screen` ← after steps 1-4

### [05 Stage audit for the MCP agent (CER-110)](04-implementation/05-stage-audit-mcp/spec.md)
- [x] 1. Add the views.
- [x] 2. Add the client call and the tool.
- [x] 3. Return the stages from `ask_question`.
- [x] **Commit.** `feat(agent-interface): expose the run audit to agents` ← after steps 1-3

### [06 Search tool context delivery (CER-92)](04-implementation/06-search-tool-delivery/spec.md)
- [x] 1. Add `ContextDeliveryName` and the parameters.
- [x] 2. Add `shown_when`.
- [x] **Commit.** `feat(strategies): add the context delivery parameters` ← after steps 1-2
- [x] 3. Add the search filters.
- [x] 4. Split the strategy bases.
- [x] 5. Add the tool loop.
- [x] 6. Give filters to the agentic search tool.
- [x] **Commit.** `feat(strategies): answer through a filtered search tool` ← after steps 3-6
- [x] 7. Check before the run.
- [x] 8. Regenerate the types.
- [x] **Commit.** `feat(experiments): refuse tool mode for models without tool calling` ← after steps 7-8

### [07 Search tool delivery in New experiment (CER-92)](04-implementation/07-search-tool-ui/spec.md)
- [x] 1. Add `visibleParameters`.
- [x] 2. Filter the columns and the changed count.
- [x] 3. Show the tool calling problem.
- [x] **Commit.** `feat(experiments): choose the context delivery per contender` ← after steps 1-3

### [08 Answer approaches in the SDK (CER-91)](04-implementation/08-answer-approaches/spec.md)
- [x] 1. Add the approaches.
- [x] 2. Split the instructions.
- [x] 3. Pass the approach to every answer prompt.
- [x] 4. Thread it through the query.
- [x] **Commit.** `feat(answering): render answer prompts with an approach` ← after steps 1-4

### [09 Prompt library API (CER-91)](04-implementation/09-prompt-library-api/spec.md)
- [x] 1. Add the table and the store.
- [x] 2. Add the service.
- [x] 3. Add the routes.
- [x] 4. Copy saved prompts with the database.
- [x] **Commit.** `feat(prompts): store and serve answer approaches` ← after steps 1-4
- [x] 5. Accept and resolve the choice.
- [x] 6. Compare it for the baseline.
- [x] 7. Regenerate the types.
- [x] **Commit.** `feat(experiments): run each contender with its answer approach` ← after steps 5-7

### [10 Prompts section and the answer approach picker (CER-91)](04-implementation/10-prompts-section-ui/spec.md)
- [x] 1. Add the feature folder.
- [x] 2. Add the list screen.
- [x] 3. Add the detail screen.
- [x] 4. Add the form screen.
- [x] 5. Add the section.
- [x] **Commit.** `feat(web): add the prompts section` ← after steps 1-5
- [x] 6. Add the draft field.
- [x] 7. Render the picker.
- [x] 8. Show it in Setup.
- [x] **Commit.** `feat(experiments): pick an answer approach per contender` ← after steps 6-8

## Task Order

```mermaid
flowchart LR
  M01[01] --> M02[02]
  M03[03] --> M04[04]
  M03 --> M05[05]
  M03 --> M06[06]
  M06 --> M07[07]
  M06 --> M08[08]
  M08 --> M09[09]
  M09 --> M10[10]
```

Modules 01-02 do not depend on the others. Run `make check` at every commit.

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.
