# Implementation Tasks

## Task Breakdown

### [Startup logo](04-implementation/01-startup-logo/spec.md)
- [x] Draw the art
- [x] Add the banner module of the server
- [x] Print the banner in `lifespan`
- [x] **Commit.** `feat(server): print the ragson logo at startup` ← after steps 1-3
- [x] Add the banner module of the agent
- [x] Print the banner in `main()`
- [x] **Commit.** `feat(agent-interface): print the ragson logo when the mcp server starts` ← after steps 4-5
- [x] Print the logo from the Makefile
- [x] Turn off the process banners in dev
- [x] **Commit.** `build(make): print the logo once in make dev and make up` ← after steps 6-7

### [Onboarding](04-implementation/02-onboarding/spec.md)
- [x] Write the step model
- [x] Write the hook
- [x] **Commit.** `feat(web): compute the onboarding steps from live data` ← after steps 1-2
- [x] Add the hide flag
- [x] Draw the block
- [x] Mount it in the rail
- [x] Update the architecture document
- [x] **Commit.** `feat(web): show the get started block in the sidebar` ← after steps 3-6

### [Temperature](04-implementation/03-temperature/spec.md)
- [x] Add the request fields
- [x] Pass it through the prompt
- [x] Send it to LiteLLM
- [x] Forward the agent setting
- [x] Trace it
- [x] **Commit.** `feat(sdk): carry a temperature on completion and rerank requests` ← after steps 1-5
- [x] Declare the parameters
- [x] Place them in stages
- [x] Use them in each step
- [x] **Commit.** `feat(sdk): add temperature parameters to the strategies` ← after steps 6-8
- [x] Save the defaults
- [x] Report them in the catalog
- [x] Fill unset values at submit
- [x] Detect refusing models
- [x] Record what each step used
- [x] Regenerate the wire types
- [x] **Commit.** `feat(server): save default temperatures and apply them to contenders` ← after steps 9-14
- [x] Add the Models section
- [x] Place the enrichment temperature
- [x] Show the truth in Setup
- [x] **Commit.** `feat(web): edit default temperatures and show them per contender` ← after steps 15-17

### [GLM pricing (CER-108)](04-implementation/04-glm-pricing/spec.md)
- [x] Add the type
- [x] Show it in the console
- [x] **Commit.** `feat(providers): add z.ai as a provider type` ← after steps 1-2
- [x] Add the field kind
- [x] Parse and validate the prices
- [x] Keep the prices out of LiteLLM
- [x] Compute the cost
- [x] Show the prices in the model list
- [x] Edit the prices in the form
- [x] **Commit.** `feat(providers): price compatible models from the connection (CER-108)` ← after steps 3-8

### [Cold start (CER-109)](04-implementation/05-cold-start/spec.md)
- [x] Write the warm-up
- [x] Start it in `lifespan`
- [x] **Commit.** `perf(server): import the heavy model libraries at boot (CER-109)` ← after steps 1-2
- [x] Gather the readiness checks
- [x] **Commit.** `perf(server): check the indexes of an experiment in parallel (CER-109)` ← after step 3

### [Markdown answers (CER-107)](04-implementation/06-markdown-answers/spec.md)
- [x] Add the libraries
- [x] Add the shared component
- [x] Style the prose
- [x] Rewrite citations as links
- [x] Render answers through it
- [x] **Commit.** `feat(web): render ai answers as markdown (CER-107)` ← after steps 1-5
- [x] Passages
- [x] Test set cases
- [x] Test set plan
- [x] Knowledge base files
- [x] Update the architecture document
- [x] **Commit.** `feat(web): render passages, cases, files and plans as markdown (CER-107)` ← after steps 6-10

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently-applied change:
  - [x] **Bug sweep** — launch a subagent to search the modified code for possible bugs, issues, and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish** — launch a subagent that improves code quality by invoking the `codebase-change` skill and applying the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. Resolve any real issues the bug sweep surfaced.
- [x] **Commit the gate's changes.** `fix: {subject}` for bug fixes, `refactor: {subject}` for polish.

## Task Order

```mermaid
flowchart LR
  L[01 Startup logo]
  O[02 Onboarding]
  T[03 Temperature] --> G[04 GLM pricing]
  C[05 Cold start]
  M[06 Markdown]
  L & O & G & C & M --> Q[Quality gate]
```

Modules 1, 2, 5 and 6 are independent. Module 4 follows module 3, because both change the `LiteLLMLanguageModel` constructor and regenerate `schema.gen.ts`.
