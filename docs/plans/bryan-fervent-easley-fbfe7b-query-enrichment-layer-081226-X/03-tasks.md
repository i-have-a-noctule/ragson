# Implementation Tasks

## Task Breakdown

### [SDK query enrichment family](04-implementation/01-sdk-query-enrichment-family/spec.md)
- [x] 1. Add the contracts.
- [x] 2. Add the base classes.
- [x] 3. Add the prompts.
- [x] 4. Add the four LLM enrichers.
- [x] 5. Register the family in the import contracts.
- [x] **Commit.** `feat(query-enrichment): add the enrichment contracts and the llm enrichers` ← after steps 1-5
- [x] 6. Add the router.
- [x] 7. Add the chain.
- [x] 8. Add the factory and the catalog.
- [x] **Commit.** `feat(query-enrichment): add the root folder router and the chain` ← after steps 6-8

### [Retire multi_query](04-implementation/02-retire-multi-query/spec.md)
- [x] 9. Delete the backend code.
- [x] 10. Delete the frontend code.
- [x] 11. Remove the obsolete test cases.
- [x] **Commit.** `refactor(strategies): remove the multi_query architecture` ← after steps 9-11

### [Root folder filter](04-implementation/03-root-folder-filter/spec.md)
- [x] 12. Add the filter field.
- [x] 13. Store the field.
- [x] 14. Filter in every store.
- [x] **Commit.** `feat(chunks): filter a search by root folder` ← after steps 12-14

### [Enriched retrieval](04-implementation/04-enriched-retrieval/spec.md)
- [x] 15. Add the enrichment details.
- [x] 16. Add the retriever.
- [x] 17. Record the steps.
- [x] **Commit.** `feat(retrieval): search with an enriched query plan` ← after steps 15-17
- [x] 18. Extend the strategy DTOs.
- [x] 19. Declare the supported techniques.
- [x] 20. Rewrite the agentic question.
- [x] **Commit.** `feat(strategies): carry the enrichment config and its summary` ← after steps 18-20

### [Server wiring](04-implementation/05-server-wiring/spec.md)
- [x] 21. Add the role.
- [x] 22. Resolve the role.
- [x] 23. Merge the role per contender.
- [x] **Commit.** `feat(providers): add the enrichment_llm role` ← after steps 21-23
- [x] 24. Add the components.
- [x] 25. Add the root folder reader.
- [x] 26. Build the chain in the factory.
- [x] 27. Wrap each retriever.
- [x] 28. Carry the contender field.
- [x] 29. Reject bad configurations early.
- [x] **Commit.** `feat(experiments): run contenders with query enrichment` ← after steps 24-29
- [x] 30. Add the catalog endpoint.
- [x] **Commit.** `feat(rag): list the query enrichment techniques` ← after step 30

### [Contender Query column](04-implementation/06-contender-query-column/spec.md)
- [x] 31. Regenerate the wire types.
- [x] 32. Extend the draft.
- [x] 33. Add the Query column.
- [x] 34. Send the configuration.
- [x] 35. Show the new latency group and role.
- [x] **Commit.** `feat(web): choose query enrichment per contender` ← after steps 31-35

### [Enrichment explainer drawer](04-implementation/07-enrichment-explainer-drawer/spec.md)
- [x] 36. Extract the player.
- [x] **Commit.** `refactor(web): play explainer scenes outside the architecture catalog` ← after step 36
- [x] 37. Add the sample data and the copy.
- [x] 38. Draw the five scenes.
- [x] 39. Add the drawer.
- [x] 40. Open it from the form.
- [x] 41. Update the navigation map.
- [x] **Commit.** `feat(web): explain the query enrichment techniques` ← after steps 37-41

### [Enrichment in results](04-implementation/08-enrichment-in-results/spec.md)
- [x] 42. Add the view model.
- [x] 43. Render the collapsible.
- [x] **Commit.** `feat(web): show what query enrichment did on each answer` ← after steps 42-43

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Task Order

```mermaid
flowchart LR
  M1[1 SDK family] --> M2[2 Retire multi_query]
  M1 --> M4[4 Enriched retrieval]
  M2 --> M4
  M3[3 Root folder filter] --> M4
  M4 --> M5[5 Server wiring]
  M5 --> M6[6 Query column]
  M6 --> M7[7 Explainer drawer]
  M4 --> M8[8 Results]
  M6 --> M8
```

Module 3 does not depend on modules 1 and 2. It can land first.

## Deviations from the plan

- Commits carry no co-author trailer (user preference).
- `RETIRED_STRATEGY_NAMES` drops the `multi_query` key on read. Every saved parameter set lists every strategy, so without it every old experiment would fail, not only the ones with a `multi_query` contender. `ExperimentSummary` drops it too, so the Experiments list still loads.
- Routing questions use `true`/`false` criteria keys, like the other decision questions.
- Every enrichment output is a JSON array. Expansion returns `{"query_number", "terms"}` objects, so terms never depend on the model echoing a query.
- `EnrichmentSummary` came in unit 5, because `StrategyRun.enrichment` needs it.
- `StrategyRun.measured_step` records each enrichment step with the time it really took; the search steps start after it.
- `EnrichmentDetails.base_retriever` names the search steps (`retrieve.<base>:<n>`).
- The root folder reader is the function `knowledge_base_root_folders`; the factory already knows the knowledge base directory.
- The SQLite lexical store fills the new `root_folder` column from each stored chunk when it adds it.
- A version 2 index still accepts every filter except `root_folders` (`CollectionManifest.can_filter`). A routed search on such an index widens to the whole index.
- The route stays inside the folders of the user's filter (intersection, not replacement).
- The agentic forced answer uses the rewritten question, the same one the agent worked on.
- The frontend sends only the changed enrichment settings and casts once in the mutation, the documented pattern for `parameters`, instead of every default.
- The info buttons came in unit 12 with the drawer, so no commit has a button that does nothing.
- The explainer drawer is the last child of the form (it renders in a portal), so the form is not re-indented.
- The Query enrichment latency band uses the violet tint with a violet edge, not a new hue.
- The enrichment model resets to shared when no technique that uses it is on.
- Bug-sweep finding 6 (routing availability from the experiment's own decision model) does not apply: the form sends no shared decision selection.
- No visual browser check: the form needs a signed-in session and an ingested knowledge base. Component tests cover the Query column.
