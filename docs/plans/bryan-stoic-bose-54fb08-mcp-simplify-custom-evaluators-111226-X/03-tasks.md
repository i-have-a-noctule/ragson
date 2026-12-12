# Implementation Tasks

## Task Breakdown

### [SDK: custom evaluators](04-implementation/01-sdk-custom-evaluators/spec.md)
- [x] Add the custom metric key
- [x] Add the custom fields of an evaluation
- [x] Add the category to the case
- [x] Add the evaluator DTOs
- [x] Count custom scores in scorecards
- [x] **Commit.** `feat(evaluation): add custom evaluator contracts and metric keys` ← after steps 1-5
- [x] Add the placeholder module
- [x] Add the base component
- [x] Add the decision implementation
- [x] Add the error
- [x] **Commit.** `feat(evaluation): score answers with a decision custom evaluator` ← after steps 6-9
- [x] Add the built-in evaluators
- [x] Add the sample answers
- [x] **Commit.** `feat(evaluation): ship built-in evaluators and sample answers` ← after steps 10-11

### [Server: evaluator library](04-implementation/02-server-evaluator-library/spec.md)
- [x] Add the table
- [x] Add the record and the error
- [x] Add the store
- [x] **Commit.** `feat(evaluators): store saved evaluators` ← after steps 1-3
- [x] Add the application schemas and errors
- [x] Add the service
- [x] Add the router
- [x] **Commit.** `feat(evaluators): add the evaluator library api` ← after steps 4-6
- [x] Add the trial service
- [x] Add the route
- [x] Regenerate the wire types
- [x] **Commit.** `feat(evaluators): try an evaluator on samples or a real answer` ← after steps 7-9

### [Server: evaluators in experiments](04-implementation/03-server-experiment-evaluators/spec.md)
- [x] Keep the category on the case
- [x] Extend the schemas
- [x] Add the custom scoring
- [x] Build the custom evaluator
- [x] Plan the evaluators
- [x] Score each answer
- [x] Regenerate the wire types
- [x] **Commit.** `feat(experiments): run custom evaluators in experiments` ← after steps 1-7
- [x] Accept a new set
- [x] Replace the stored copies only on success
- [x] Regenerate the wire types
- [x] **Commit.** `feat(experiments): pick evaluators on rescore` ← after steps 8-10

### [Web: the Evaluators tab and screens](04-implementation/04-web-evaluators/spec.md)
- [x] Create the feature folder
- [x] Add the form model
- [x] Add the placeholder and trial models
- [x] **Commit.** `feat(evaluators): add the evaluators feature api and model` ← after steps 1-3
- [x] Add the Prompts tabs
- [x] Add the Evaluators table
- [x] Add the detail and form screens
- [x] **Commit.** `feat(prompts): add the evaluators tab and screens` ← after steps 4-6
- [x] Add the trial region
- [x] Add the answer picker
- [x] **Commit.** `feat(evaluators): try an evaluator before save` ← after steps 7-8

### [Web: evaluators in experiments](04-implementation/05-web-experiment-evaluators/spec.md)
- [x] Count the scoring calls
- [x] Add the checklist
- [x] Add the field and the request
- [x] **Commit.** `feat(experiments): pick evaluators in a new experiment` ← after steps 1-3
- [x] Add the custom metric model
- [x] Show the Scoreboard group
- [x] Explain a custom metric
- [x] Show the scores per answer
- [x] Add the metrics to Categories and Setup
- [x] **Commit.** `feat(experiments): show custom evaluator scores` ← after steps 4-8
- [x] Add the Re-score drawer
- [x] Send the body
- [x] **Commit.** `feat(experiments): pick evaluators on rescore` ← after steps 9-10

### [MCP: tool consolidation](04-implementation/06-mcp-tool-consolidation/spec.md)
- [x] Merge the status reads
- [x] Merge the catalog
- [x] Merge the knowledge base reads
- [x] Merge the testset and experiment reads
- [x] Add `get_job`
- [x] **Commit.** `refactor(mcp): merge the read tools` ← after steps 1-5
- [x] Merge the uploads
- [x] Merge the testset writes
- [x] Merge the experiment writes
- [x] Add `delete`
- [x] Drop the remaining edits
- [x] **Commit.** `refactor(mcp): merge the write tools and add one delete tool` ← after steps 6-10
- [x] Delete the admin tools
- [x] Point the hints to the console
- [x] **Commit.** `refactor(mcp): remove provider and store administration` ← after steps 11-12

### [MCP: tasks and skills](04-implementation/07-mcp-tasks-and-skills/spec.md)
- [x] Add the tasks extra
- [x] Register the extension
- [x] Add the wait helper
- [x] Mark the long tools
- [x] **Commit.** `feat(mcp): run long jobs as mcp tasks` ← after steps 1-4
- [x] Write the four skills
- [x] Serve the skills
- [x] Remove the prompt and the resource
- [x] **Commit.** `feat(mcp): expose the main workflows as skills` ← after steps 5-7
- [x] Read the client info per request
- [x] **Commit.** `fix(mcp): record clients on revision 2026-07-28` ← after step 8

### [MCP: custom evaluator tools](04-implementation/08-mcp-evaluator-tools/spec.md)
- [x] Add the catalog section
- [x] Add `save_evaluator`
- [x] Delete evaluators
- [x] Use evaluators in experiments
- [x] Name evaluators in the skill
- [x] **Commit.** `feat(mcp): manage and use custom evaluators` ← after steps 1-5

### [Web and site: new MCP tool names](04-implementation/09-mcp-references/spec.md)
- [x] Rename the example tools
- [x] Name the skills
- [x] Rename the site demo
- [x] **Commit.** `chore(mcp): name the new tools in the console and the site` ← after steps 1-3

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Task Order

The two issues are independent until module 08. Run the evaluator track and the MCP track in parallel, then join them.

```mermaid
flowchart LR
  M1[01 SDK evaluators] --> M2[02 Evaluator library]
  M2 --> M3[03 Experiments run evaluators]
  M2 --> M4[04 Web Evaluators tab]
  M3 --> M5[05 Web experiments]
  M4 --> M5
  M6[06 MCP consolidation] --> M7[07 MCP tasks and skills]
  M7 --> M9[09 Tool names in web and site]
  M3 --> M8[08 MCP evaluator tools]
  M7 --> M8
  M5 --> G[Quality gate]
  M8 --> G
  M9 --> G
```
