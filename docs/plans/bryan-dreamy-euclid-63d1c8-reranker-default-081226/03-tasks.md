# Implementation Tasks

## Task Breakdown

### [SDK reranking](04-implementation/01-sdk-reranking/spec.md)
- [ ] 1. Add the decision reranker
- [ ] 2. Add the `RerankerKind` enum and the `reranker` parameter
- [ ] 3. Make the Hybrid + rerank copy neutral
- [ ] **Commit.** `feat(reranking): rerank with a decision model as an alternative to a reranker model` ← after steps 1-3
- [ ] 4. Record the cost of LiteLLM rerank calls
- [ ] 5. Record the cost of Vercel AI Gateway rerank calls
- [ ] **Commit.** `fix(reranking): record the cost of hosted rerank calls` ← after steps 4-5

### [Server providers](04-implementation/02-server-providers/spec.md)
- [ ] 6. Default the rerank role to the local cross-encoder
- [ ] 7. Download the default local reranker on boot
- [ ] **Commit.** `feat(providers): default the rerank role to a local cross-encoder` ← after steps 6-7
- [ ] 8. Remove the LLM fallback of the rerank role
- [ ] 9. Build the decision reranker as its own component
- [ ] 10. Choose the reranker in the Hybrid + rerank builder
- [ ] 11. Delete the LLM listwise reranker
- [ ] 12. Regenerate the API schema
- [ ] **Commit.** `refactor(reranking): replace the llm reranker with reranker and decision models` ← after steps 8-12

### [Web providers](04-implementation/03-web-providers/spec.md)
- [ ] 13. Offer only rerank connections for the Rerank role
- [ ] 14. Show the reranker choice under the rerank stage of a contender
- [ ] **Commit.** `feat(web): show rerank models and the reranker choice` ← after steps 13-14

### Post-Implementation Quality Gate
- [ ] Run a two-subagent quality pass over the recently-applied change:
  - [ ] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [ ] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [ ] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Task Order

```mermaid
flowchart LR
  SDK1[Unit 1: decision reranker + parameter] --> SRV2[Unit 4: no LLM rerank + builder]
  SDK2[Unit 2: hosted cost]
  SRV1[Unit 3: local default + boot download] --> SRV2
  SRV2 --> WEB[Unit 5: web]
```
