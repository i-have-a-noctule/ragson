# Implementation Tasks

## Task Breakdown

### [Fusion weights](04-implementation/01-fusion-weights/spec.md)
- [x] 1. Add the weights to `FusionRequest`
- [x] 2. Weight the reciprocal rank fusion
- [x] 3. Weight the relative score fusion
- [x] **Commit.** `feat(fusion): weight each ranked list in rank fusion` ← after steps 1-3

### [Hybrid retrieval](04-implementation/02-hybrid-retrieval/spec.md)
- [x] 4. Add the weights to `HybridRetrievalConfig`
- [x] 5. Pass the weights from `HybridRetriever` to the fusion
- [x] 6. Record the weights in the trace
- [x] **Commit.** `feat(retrieval): pass retriever weights to hybrid fusion` ← after steps 4-6

### [Strategy parameters](04-implementation/03-strategy-parameters/spec.md)
- [x] 7. Add the two weight parameters
- [x] 8. Stage the weights under a hybrid fusion stage
- [x] 9. Pass the weights from the server builder
- [x] **Commit.** `feat(strategies): expose semantic and lexical fusion weights` ← after steps 7-9

### [Web frontend](04-implementation/04-web-frontend/spec.md)
- [x] 10. Regenerate the wire types
- [x] 11. Check the sliders on both screens
- [x] **Commit.** `chore(web): regenerate api types for fusion weights` ← after steps 10-11

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Task Order

```text
01 fusion ──▶ 02 hybrid retrieval ──▶ 03 strategy parameters ──▶ 04 web frontend
```
