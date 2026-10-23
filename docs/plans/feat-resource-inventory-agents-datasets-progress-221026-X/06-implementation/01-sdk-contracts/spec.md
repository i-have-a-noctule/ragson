# SDK Contracts Implementation

## Overview

Add the four SDK contract changes the rest of the plan depends on: `tool_choice`, progress listeners, progress reporting in composers and ingestion, and the `ConceptPlanner` port behind `AgenticComposer`.

## Files to Modify/Create

- `packages/rag-sdk/src/rag_sdk/language_models/schemas.py`: add `ToolChoice = Literal["auto", "required", "none"]` and `CompletionRequest.tool_choice: ToolChoice | None = None`.
- `packages/rag-sdk/src/rag_sdk/integrations/litellm/language_model.py` (`_complete`, ~line 110): when `request.tools` is set and `request.tool_choice` is not None, add `keyword_arguments["tool_choice"] = request.tool_choice`.
- `packages/rag-sdk/src/rag_sdk/language_models/base.py:21-24`: add `"tool_choice": request.tool_choice` to the generation metadata.
- `packages/rag-sdk/src/rag_sdk/core/progress.py` (new): `ProgressUpdate`, `ProgressListener`, `ignore_progress`.
- `packages/rag-sdk/src/rag_sdk/authoring/schemas.py`:
  - add the `COMPOSITION_STEP_*` constants and `ConceptPlannerName`;
  - rename `FolderPlanPromptRequest` → `FolderPlanRequest` and `ConceptPlanPromptRequest` → `ConceptCatalogueRequest`;
  - add `FolderPlan` and `ConceptCatalogue`;
  - leave `AgenticComposerConfig` unchanged.
- `packages/rag-sdk/src/rag_sdk/authoring/planning.py` (new): the `ConceptPlanner` ABC.
- `packages/rag-sdk/src/rag_sdk/authoring/base.py`: `compose(request, *, progress=ignore_progress)` and `_compose(request, progress)`.
- `packages/rag-sdk/src/rag_sdk/authoring/composers/agentic.py`:
  - the constructor takes `planner: ConceptPlanner` instead of `language_model`;
  - delete `_ask`, `_proposals`, `PARSE_ATTEMPTS`, the JSON imports and the prompt fields;
  - report progress.
- `packages/rag-sdk/src/rag_sdk/authoring/composers/hybrid_topic.py`: `_compose(request, progress)` reports `segmenting` / `clustering` / `assembling` as 1..3 of 3. `semantic_topic.py` inherits this.
- `packages/rag-sdk/src/rag_sdk/authoring/prompts.py`: delete `FolderPlanPrompt` / `ConceptPlanPrompt` (they move to the server agent). Delete the file if nothing else remains.
- `packages/rag-sdk/src/rag_sdk/authoring/errors.py`: keep `AgentPlanError` (still raised when no usable folder comes back).
- `packages/rag-sdk/src/rag_sdk/language_models/json_output.py`: keep it; other callers still use it (`llm_listwise`, `evidence_judge`, `query_expansion`).
- `packages/rag-sdk/src/rag_sdk/ingestion/schemas.py`: add `IngestionConfig.embed_batch_size: int = Field(default=256, ge=1)`.
- `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py`:
  - `ingest(request, *, progress=ignore_progress)`, passed down to `_ingest`, `_chunk_diff` and `_embed_and_upsert`;
  - add the `INGESTION_STEP_*` constants.
- `packages/rag-sdk/src/rag_sdk/testing/authoring.py`: add `FakeConceptPlanner`.
- SDK tests that build `AgenticComposer(language_model=...)`: switch to `FakeConceptPlanner`.

## Implementation Guidelines

```python
# core/progress.py (orientative)
class ProgressUpdate(FrozenModel):
    step: str
    done: int = Field(ge=0)
    total: int = Field(ge=0)

class ProgressListener(Protocol):
    def __call__(self, update: ProgressUpdate) -> None: ...

def ignore_progress(update: ProgressUpdate) -> None:
    return None
```

```python
# authoring/planning.py (mirror TopicClusterer in authoring/clustering.py)
class ConceptPlanner(Component):
    family: ClassVar[str] = "authoring"
    name: ClassVar[ConceptPlannerName]

    @final
    def plan_folders(self, request: FolderPlanRequest) -> FolderPlan:
        span = SpanRequest(name=self.span_name("plan_folders"),
                           metadata={"component": self.name, "units": len(request.units)})
        with self._tracing.span(span) as observation:
            plan = self._plan_folders(request)
            observation.update(ObservationUpdate(metadata={"folders": len(plan.folders)},
                                                 usage=observation_usage(plan.usage)))
            return plan

    @final
    def catalogue(self, request: ConceptCatalogueRequest) -> ConceptCatalogue: ...  # same shape, metadata {"units", "concepts"}

    @abstractmethod
    def _plan_folders(self, request: FolderPlanRequest) -> FolderPlan: ...
    @abstractmethod
    def _catalogue(self, request: ConceptCatalogueRequest) -> ConceptCatalogue: ...
```

`AgenticComposer` changes:

- `_plan_folders` calls `self._planner.plan_folders(FolderPlanRequest(...))`, then keeps `_unique_folders(plan.folders, max_folders)` and raises `AgentPlanError` when it's empty.
- `_plan_concepts` loops over `batched(...)` exactly as now, calling `self._planner.catalogue(ConceptCatalogueRequest(...))`. It keeps the in-batch filtering and sums `usage`.
- Progress:

```python
progress(ProgressUpdate(step=COMPOSITION_STEP_PLANNING_FOLDERS, done=0, total=1))
folders, folder_usage = self._plan_folders(...)
batches = list(batched(range(len(units)), self._config.units_per_batch))
for position, batch in enumerate(batches, start=1):
    ...
    progress(ProgressUpdate(step=COMPOSITION_STEP_CATALOGUING, done=position, total=len(batches)))
progress(ProgressUpdate(step=COMPOSITION_STEP_ASSEMBLING, done=1, total=1))
```

Ingestion:

- `_chunk_diff`: replace the list comprehension with a loop that reports `ProgressUpdate(step="chunking", done=i, total=len(bundle.concepts))` after each `chunker.chunk`.
- `_embed_and_upsert`: loop over `batched(chunks, self._config.embed_batch_size)`. For each batch:
  - embed it and check its dimensions;
  - upsert the batch's chunks and vectors;
  - accumulate usage with `ModelUsage.plus`;
  - report `ProgressUpdate(step="embedding", done=chunks_so_far, total=len(chunks))`.

  Return `EmbeddedChunks(dimensions=first_batch_dimensions, usage=summed)`. With no chunks, report `ProgressUpdate(step="embedding", done=0, total=0)` and return.
- `_sync_graph`: report `linking` 0/1 before and 1/1 after.

## Dependencies

None new. Uses `rag_sdk.core.batching.batched` and `rag_sdk.core.schemas.ModelUsage`.

## Integration Notes

- The step strings are a wire contract. The frontend mirrors them in `features/knowledge-bases/model/progress-steps.ts`.
- `FakeConceptPlanner(folders=..., concepts_by_unit=...)` returns deterministic plans and records requests. The server test `test_semantic_and_agentic_organisers_build_reviewable_drafts` uses it through a fake organiser resolver.
- Tests:
  - `tool_choice` is forwarded only with tools (litellm call kwargs captured with a fake runtime);
  - an ingestion run reports monotonic `chunking`, then `embedding` with `done == total` at the end;
  - batches of 2 with 5 chunks give 3 upserts;
  - `AgenticComposer` with `FakeConceptPlanner` yields the same bundle shape as before.
