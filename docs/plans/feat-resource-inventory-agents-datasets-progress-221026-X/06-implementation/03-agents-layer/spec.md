# Agents Layer Implementation

## Overview

Create `rag_server/agents/` as a server layer below `application`, with fixed conventions for every agent. Add the shared settings.

## Files to Modify/Create

- `apps/server/src/rag_server/agents/__init__.py` (new, empty).
- `.importlinter` `server-layers` contract: the layer list becomes `rag_server.main`, `rag_server.api`, `rag_server.composition`, `rag_server.application`, `rag_server.agents`, `rag_server.infrastructure`, `rag_server.config`.
- `apps/server/src/rag_server/config.py`: new fields
  - `agent_request_limit: int = Field(default=40, ge=1, le=500)`: `UsageLimits(request_limit=...)` per agent run.
  - `agent_output_retries: int = Field(default=2, ge=0, le=5)`.
  - `dataset_generation_max_cases: int = Field(default=60, ge=5, le=200)`.
  - `dataset_generation_batch_size: int = Field(default=5, ge=1, le=10)`: cases per writer call.
  - `dataset_generation_top_up_rounds: int = Field(default=2, ge=0, le=5)`.
  - `dataset_generation_concept_characters: int = Field(default=2500, ge=200)`: body truncation for tools and seeds.
  - `dataset_upload_max_bytes: int = Field(default=5_000_000, ge=1)`.
- `AGENTS.md`:
  - add "Agents" to the `rag_server` layers line;
  - add a new `## Agents` section (text below);
  - add one bullet under the "Family contract pattern" rules for the progress-listener exception.

## Implementation Guidelines

AGENTS.md `## Agents` section (content to add):

- Agents live in `rag_server/agents/<agent_name>/`, one folder per agent. Layer order: `application → agents → infrastructure`. Agents never import `application`, `api` or `composition`.
- Anatomy:
  - `schemas.py`: frozen output and input models.
  - `prompts.py`: `rag_sdk.prompts.base.Prompt` subclasses, one per `PromptName`.
  - `agents.py`: functions that build a fresh `pydantic_ai.Agent` per run.
  - `tools.py`: the deps dataclass + `@agent.tool` functions, which read only deps.
  - One entry module (`pipeline.py` or `planner.py`) that application calls.
  - Pure helpers next to them, each with a test.
- Models: an agent's model is always `LanguageModelAgentModel(language_model=..., prompt_name=...)` from `rag_sdk.integrations.pydantic_ai`, wrapping a `LanguageModel` that application resolved via `ProviderSelectionResolver` + `ProviderFactory`. Never construct `pydantic_ai` providers or read credentials.
- Every run passes `usage_limits=UsageLimits(request_limit=settings.agent_request_limit)` and `output_retries=settings.agent_output_retries`. Results report usage from `adapter.usage` (SDK `ModelUsage`).
- Models whose catalog entry says `supports_function_calling: false` are refused before the run.
- Progress-listener exception (family contract): `BundleComposer.compose` and `IngestionPipeline.ingest` take a keyword-only `progress: ProgressListener`, because a callback isn't request data.

Agent-builder shape (orientative, used by modules 04 and 05):

```python
def folder_plan_agent(model: LanguageModelAgentModel, *, output_retries: int) -> Agent[None, FolderPlanOutput]:
    return Agent(model, output_type=FolderPlanOutput, output_retries=output_retries, name="authoring.folder_plan")
```

## Dependencies

- Module 02 (adapter).
- `uv run lint-imports` must pass.

## Integration Notes

Module 04 (`bundle_authoring`) and module 05 (`dataset_generation`) follow this anatomy. `application/knowledge_base_drafts/factory.py` and `application/dataset_generation/service.py` are the only callers.
