# Console onboarding, temperature control and four fixes

> "Six tickets, one branch. The bowler hat says it is a gentleman's release; the git log will say otherwise."
> - El Barto

## Overview

**Request**: Print the Ragson logo in ASCII at start. Add an onboarding guide to the console. Make the LLM temperature configurable, with a low default for the answer. Fix CER-108 (GLM cost is empty), CER-109 (slow experiment start) and CER-107 (raw markdown in AI answers).

**Created**: 2026-12-11

## What

| Module | Change |
|---|---|
| [Startup logo](04-implementation/01-startup-logo/spec.md) | The server, the MCP server and `make dev` / `make up` print the bowler hat and `ragson` in ASCII, once per terminal. |
| [Onboarding](04-implementation/02-onboarding/spec.md) | A "Get started" block in the sidebar lists six steps, marks each step done from live API data and links to the screen of the next step. |
| [Temperature](04-implementation/03-temperature/spec.md) | Four temperature parameters (answer, agent turn, query enrichment, evidence judge). The Models screen saves the defaults; each contender can override them. |
| [GLM pricing (CER-108)](04-implementation/04-glm-pricing/spec.md) | A native Z.ai provider type with catalog prices, and optional prices per model id on the two compatible connection types. |
| [Cold start (CER-109)](04-implementation/05-cold-start/spec.md) | The server imports the heavy model libraries at boot, and the index checks of an experiment run at the same time. |
| [Markdown answers (CER-107)](04-implementation/06-markdown-answers/spec.md) | One shared `Markdown` component (react-markdown and remark-gfm) renders answers, passages, case cells, file summaries and plan text. |

## Why

The purpose of Ragson is an easy comparison of RAG configurations.

- A new user does not know the order of the setup. The onboarding gives the order.
- The answer model uses the provider default temperature. Two runs of one contender give different answers, so a comparison mixes retrieval effects and sampling noise.
- A GLM contender has no cost. The verdict then has no cheapest contender and no cost axis.
- The first experiment after a boot waits 4 to 10 seconds for library imports.
- Answers show literal `**` and `- `, so the user cannot read them easily.

## Impact

- **Backend.** New app setting, new strategy parameters, a new field on `CompletionRequest` and `RerankRequest`, a new provider type, a new credential field kind, a warm-up thread, and a startup banner.
- **Frontend.** A new sidebar block, a new Models section, a new credential input, a new shared `Markdown` component and two new dependencies.
- **Wire.** `pnpm generate:api` runs after the backend changes of modules 3 and 4.
- **Stored data.** Experiments saved before this change keep their meaning: their temperature shows "Not recorded".

## Flow

```mermaid
flowchart LR
  subgraph Contender
    P[Strategy parameters<br/>answer_temperature ...]
  end
  M[Models screen<br/>Default temperatures] -->|fills unset values at submit| P
  P --> C{Model accepts<br/>temperature?}
  C -->|yes| R[CompletionRequest.temperature]
  C -->|no| D[omitted, Setup shows Model default]
  R --> L[litellm.completion]
```

## Watch out

> [!WARNING]
> Run `pnpm generate:api` after each backend unit that changes a wire model. The pre-push hook fails on a stale `schema.gen.ts`.

> [!WARNING]
> Keep module 3 and module 4 in this order. Both edit `LiteLLMLanguageModel`, and module 4 extends the constructor that module 3 changes.
