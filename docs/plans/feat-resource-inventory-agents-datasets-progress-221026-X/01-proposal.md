# Agents layer, agent-generated datasets, CSV import and live build progress

> "We built one robot to write the exam, another to sit it and a third to grade it. Humans now supervise a progress bar that jokes about vectors."
> - El Barto

## Overview

**Request**: Give agents a defined place in the architecture (Pydantic AI, using the user's configured LLM provider through the single existing LLM configuration). Build a dataset-generation agent that analyses a knowledge base and writes a dataset following RAG evaluation best practices. Move the bundle-authoring agent onto the same foundation. Polish the Datasets section: CSV or JSON upload, one knowledge base per dataset, tests. Fix the organiser cards in the knowledge base wizard, and add real-time progress with playful messages to bundle and index builds.

**Created**: 2026-10-22

## What

1. **Agents layer.** `rag_server/agents/` is a new server layer below `application`. Agents get their model through one adapter, `rag_sdk/integrations/pydantic_ai`, which wraps the same `LanguageModel` that `ProviderFactory` builds for single LLM calls. There is no second provider configuration.
2. **SDK contract additions.**
   - `CompletionRequest.tool_choice`.
   - A `ProgressUpdate` / `ProgressListener` pair.
   - A `ConceptPlanner` port that the agentic bundle composer now delegates to.
3. **Bundle-authoring agent.** The "Agentic" organiser keeps its name and card. Its hand-rolled JSON prompts are replaced by a Pydantic AI planner with typed outputs.
4. **Dataset-generation agent.** You pick a knowledge base, a model and a size (15/30/60). The agent:
   - profiles the knowledge base;
   - plans a mix of 8 query types;
   - writes cases with evidence quotes;
   - keeps only cases whose quotes are found in the cited concepts.

   The result is saved as a `generated` dataset with its plan.
5. **Datasets section.**
   - Upload CSV or JSON, parsed on the server.
   - One knowledge base per dataset in the UI.
   - A Generate page with live progress, and a polished list and editor.
   - "Datasets" naming everywhere: the "Test sets" rail label is reverted.
6. **Knowledge base wizard.**
   - Full-width organiser cards with no clipped text.
   - Determinate progress bars for "Build the bundle" and "Build index", with rotating playful messages.

## Why

- Agents had no home. The two LLM-driven pieces (agentic strategy, agentic composer) each hand-roll loops and JSON parsing over `LanguageModel`.
- Hand-written datasets don't scale, and they rarely cover the query types that tell RAG architectures apart: multi-hop, exact terms, trust traps, unanswerable questions.
- Bundle and index builds look frozen for minutes. The organiser cards clip their text.

## Impact

- **SDK:** two optional contract fields and one new port. `AgenticComposer` loses its JSON parsing. `IngestionPipeline` and `BundleComposer` accept a progress listener.
- **Server:**
  - A new `agents` layer with two agents.
  - A new `dataset_generation` application module and endpoints.
  - A datasets migration: `source='generated'` plus a `generation` column.
  - A multipart import endpoint.
  - Progress fields on drafts and index builds.
- **Frontend:** a datasets rework (generate route, import form, single-KB select), a shared progress bar plus rotating messages, and organiser card CSS.

## Flow

```
                 ONE LLM configuration
   connections ─▶ ProviderSelectionResolver ─▶ ProviderFactory.language_model(key)
                                                        │
                                          rag_sdk LanguageModel (litellm)
                                   ┌────────────────────┴────────────────────┐
                        single calls (strategies,                LanguageModelAgentModel
                        judges, rerankers)                   (rag_sdk.integrations.pydantic_ai)
                                                                      │
                                                     rag_server/agents/*  (Pydantic AI Agents)
                                                     ├─ bundle_authoring  → ConceptPlanner port
                                                     └─ dataset_generation → pipeline
                                                                      ▲
                                    rag_server/application/{knowledge_base_drafts, dataset_generation}
                                    (resolve model, load KB, run job, report progress)
```

```
Dataset generation job
  POST /datasets/generations ─▶ reading KB ─▶ planning (agent + tools)
        ─▶ writing cases (agent, per batch) ─▶ evidence check (code) ─▶ top-up ─▶ saving
  UI polls GET /datasets/generations/{id}: progress bar + rotating message + plan
```
