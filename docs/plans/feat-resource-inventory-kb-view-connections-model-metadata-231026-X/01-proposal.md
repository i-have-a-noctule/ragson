# Knowledge Base View, Connection Inventory and Model Metadata

> "Every model is state of the art until you look at the leaderboard, the invoice and the RAM it ate."
> - El Barto

## Overview

**Request**: Remove the Datasets section from Knowledge Bases (that screen only creates and manages knowledge bases); disable wizard buttons until each step's required input is complete; add a "View" action to inspect a knowledge base; make it obvious which connections are active and where "+ Add connection" is; show each model's benchmark score (MTEB for embeddings, Artificial Analysis Intelligence Index for LLMs, the most relevant benchmark for decision models like Jev and for rerankers), its price for API models, and estimated hardware requirements for local models.

**Created**: 2026-10-23

## What

1. **Knowledge Bases screen**: drop the Datasets slot. The per-knowledge-base dataset grouping moves to the Datasets screen.
2. **View a knowledge base**: a "View" drawer per knowledge base shows its OKF file tree, the selected file's markdown and its last ingestion stats. This needs two new read endpoints.
3. **Wizard readiness**: each creation step disables its primary button until its required input is complete, and names what is missing next to the button. The same rule applies to the Re-index and Edit details forms.
4. **Connections (Models / Storage screens)**:
   - "+ Add connection" moves to the top of the inventory.
   - The inventory splits into **Connected** and **Available to add**, with clear "In use" / "Active" chips.
   - The server tests environment and built-in connections on boot, so their status lights are real.
5. **Model metadata in the selector**:
   - **Benchmark**: MTEB Retrieval for embeddings; the Artificial Analysis index for LLMs, fetched live through OpenRouter; JevBench for decision models; Ettin nDCG or Agentset ELO for rerankers.
   - **Price** for API models.
   - **Estimated memory** for local models.
   - The local download dialog shows the full benchmark and hardware facts.

## Why

- The Knowledge Bases screen mixed two jobs, and datasets already have their own screen.
- Users submit incomplete steps and only then find out what is missing.
- Once a knowledge base is published, nothing shows what is inside it. The draft preview disappears after publish.
- Connected providers and providers that could be added look the same. The Add button sits at the bottom of a growing list. Env and built-in connections say "Not tested" forever.
- Model choice is blind today: no quality signal, and prices exist on the wire but are never rendered.

## Impact

- **Frontend**: the `knowledge-bases`, `datasets`, `providers` and `infrastructure` features; `shared/ui/ResourceInventory`; `project-architecture.md` (the rule 4 slot example).
- **Backend**:
  - two KB read endpoints;
  - an OpenRouter catalog cache;
  - a bundled benchmark snapshot with a refresh script;
  - local-model hardware fields;
  - new optional fields on `ProviderModelOption` and `LocalModelInfo`;
  - background connection tests in `lifespan`.
- The wire contract changes additively. `schema.gen.ts` must be regenerated.
- No database migration.

## Flow

```
Model selector option
  ├─ embedding / rerank / decision ─► bundled snapshot (MTEB · Ettin/Agentset · JevBench)
  ├─ llm ───────────────────────────► OpenRouter /models (live, cached 24h) ─► AA index + price
  ├─ price ─────────────────────────► litellm model_cost → else OpenRouter catalog
  └─ local ─────────────────────────► catalog hardware (curated) / HF param count → estimate
```
