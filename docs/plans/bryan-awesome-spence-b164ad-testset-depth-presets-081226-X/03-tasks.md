# Implementation Tasks

## Task Breakdown

### [Server depth presets](04-implementation/01-server-depth-presets/spec.md)
- [x] 1. Add the `TestsetDepth` enum.
- [x] 2. Add the depth profiles.
- [x] 3. Filter the quotas by depth.
- [x] 4. Pass the depth to the prompts.
- [x] 5. Read the depth in the pipeline.
- [x] 6. Take the depth in the request.
- [x] 7. Raise the cap.
- [x] **Commit.** `feat(testset-generation): generate testsets by depth preset` ← after steps 1-7
- [x] 8. Store the depth on the summary.
- [x] **Commit.** `feat(testsets): record the depth of a generated testset` ← after step 8

### [Generate screen depth cards](04-implementation/02-generate-screen-depth/spec.md)
- [x] 1. Regenerate the wire types.
- [x] 2. Alias the depth type.
- [x] 3. Add the depth copy.
- [x] 4. Show the depth cards.
- [x] 5. Update the New testset hint.
- [x] **Commit.** `feat(testsets): pick a depth preset on the generate screen` ← after steps 1-5
- [x] 6. Name the depth in the block.
- [x] **Commit.** `feat(testsets): show the depth in how it was made` ← after step 6

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Task Order

```mermaid
flowchart LR
  U1[Unit 1<br/>server depth] --> U2[Unit 2<br/>summary depth]
  U1 --> U3[Unit 3<br/>depth cards]
  U2 --> U4[Unit 4<br/>how it was made]
  U3 --> U4
  U4 --> G[Quality gate]
```
