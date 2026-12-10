# Implementation Tasks

## Task Breakdown

### [Shared explainer engine](04-implementation/01-shared-explainer-engine/spec.md)
- [x] 1. Move the engine files.
- [x] 2. Point every import at the new paths.
- [x] 3. Add the `meta` and `legend` props.
- [x] 4. Update the folder list of the architecture document.
- [x] **Commit.** `refactor(web): move the explainer engine to shared` ← after steps 1-4

### [Metric explainer content](04-implementation/02-metric-explainer-content/spec.md)
- [x] 5. Define the topic key.
- [x] 6. Write the sample.
- [x] 7. Write the copy of each metric.
- [x] 8. Read each label from the existing displays.
- [x] **Commit.** `feat(experiments): add the copy of every evaluation metric` ← after steps 5-8

### [Metric scenes](04-implementation/03-metric-scenes/spec.md)
- [x] 9. Draw the ranked list.
- [x] 10. Add one step sequence per retrieval variant.
- [x] 11. Register the scene entries.
- [x] **Commit.** `feat(experiments): animate the retrieval metrics` ← after steps 9-11
- [x] 12. Draw the judge scene.
- [x] 13. Draw the ROUGE-L scene.
- [x] 14. Draw the winner scene.
- [x] 15. Register the remaining scenes.
- [x] **Commit.** `feat(experiments): animate the judge, rouge-l and the winner pick` ← after steps 12-15

### [Metric explainer drawer](04-implementation/04-metric-explainer-drawer/spec.md)
- [x] 16. Add the `explain` search param.
- [x] 17. Build `MetricExplainer`.
- [x] 18. Build `MetricExplainerDrawer`.
- [x] 19. Add the entry points.
- [x] 20. Add the library link.
- [x] **Commit.** `feat(experiments): open the metric explainer from the result views` ← after steps 16-20

### [Metric library](04-implementation/05-metric-library/spec.md)
- [x] 21. Extend the search schema.
- [x] 22. Add the tabs to `StrategiesPage`.
- [x] 23. Build `MetricLibrary`.
- [x] 24. Pass the slot from the route.
- [x] 25. Update the current map and the architecture document.
- [x] **Commit.** `feat(strategies): add a metrics tab to the architectures screen` ← after steps 21-25

## Task Order

```mermaid
flowchart LR
  M1[01 Engine] --> M3[03 Scenes]
  M2[02 Content] --> M3
  M3 --> M4[04 Drawer]
  M4 --> M5[05 Library]
```

Modules 01 and 02 do not depend on each other.

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] Run the four UI checks of `CLAUDE.md` (earned containers, button ladder, navigation levels, predictability) and `make check`.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.
