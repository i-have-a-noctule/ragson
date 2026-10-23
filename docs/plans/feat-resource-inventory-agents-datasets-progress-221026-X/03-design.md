# Technical Design

## Architecture Decisions

1. **One LLM configuration.** Every model, whether used for a single call or by an agent, comes from `ProviderFactory.language_model(key)` (`apps/server/src/rag_server/application/providers/factory.py:72`) after `ProviderSelectionResolver.resolve_language_model` (`resolution.py:38`). Agents wrap that `LanguageModel` in `LanguageModelAgentModel`. Nothing in the repo constructs `pydantic_ai.providers.*`.
2. **Adapter location.** `rag_sdk/integrations/pydantic_ai/` is the only SDK place that imports `pydantic_ai`. It depends on the `language_models` family, never on `integrations/litellm`.
3. **Agents layer.** `rag_server/agents/` sits between `application` and `infrastructure`. Agents receive models, bundles and SDK objects through deps or constructor arguments. They never import `rag_server.application`, `rag_server.api` or `rag_server.composition`.
4. **Agents implement ports where a port exists.** The bundle agent implements the new SDK port `ConceptPlanner`, so `AgenticComposer` (SDK) keeps all deterministic assembly. Dataset generation has no SDK port; `application/dataset_generation/service.py` calls `rag_server.agents.dataset_generation.pipeline` directly.
5. **One Pydantic AI `Agent` per prompt.** Each agent call has a `PromptName`. The adapter instance carries the `prompt_name`, so every `LanguageModel.complete` keeps `CompletionRequest.prompt_name` (AGENTS.md contract).
6. **Structured output through tools.** Agents use Pydantic AI's default `ToolOutput`. The adapter forwards `tool_choice="required"` when `model_request_parameters.allow_text_output` is false. Models with `supports_function_calling is False` are refused up front.
7. **Usage and cost.** The adapter sums the SDK `ModelUsage` (tokens + `cost_usd`) of every call into `adapter.usage`. Agent results report that sum, not Pydantic AI's `RunUsage` (which has no SDK cost). Each run also sets `UsageLimits(request_limit=Settings.agent_request_limit)`.
8. **Sync/async.** The adapter's `async request()` runs `language_model.complete` via `asyncio.to_thread`, which copies contextvars, so OTel/Langfuse nesting survives. Dataset generation runs `await agent.run(...)` on the event loop inside the job task. The bundle planner runs inside the existing `asyncio.to_thread(compose_bundle)` worker, so it uses `agent.run_sync(...)` there.
9. **Progress.**
   - The SDK `ProgressUpdate` is the wire model too.
   - Listeners are plain callables invoked from worker threads.
   - The server applies an update by assigning a new frozen `ProgressUpdate` to one attribute (`draft.progress = update`). That follows the local-model download precedent (`application/providers/registry.py:19-32`). Never mutate lists in place from a thread.
10. **Datasets naming stays "Dataset".** Revert `sections.ts:55` "Test sets" to "Datasets".

## Patterns & Conventions

- Family contract: mirror `TopicClusterer` in `packages/rag-sdk/src/rag_sdk/authoring/clustering.py:14-60` for `ConceptPlanner` (final public methods, `_` hooks, span via `self._tracing.span`, `family = "authoring"`, `name: ClassVar[ConceptPlannerName]`).
- Port injection into a composer: mirror how `HybridTopicComposer` takes `clusterer=` (`apps/server/src/rag_server/application/knowledge_base_drafts/factory.py:17-37`).
- Prompts: subclasses of `rag_sdk.prompts.base.Prompt`, with `generate(request) -> str` and a leading "Today's date" line. Agents use `prompt.generate(...)` as `instructions` and pass the dynamic payload as the user prompt.
- Background jobs: 202 + `status_url`, copying `api/experiments/router.py:49-82` and `jobs/service.py:382-430` (`registry.track(job, coroutine)`, `_fail_if_unfinished` in `finally`).
- Error → HTTP: module tuples + `@contextmanager *_errors_to_http()` as in `api/datasets/dependencies.py:20-55`.
- Settings: flat snake_case fields with `Field` bounds in `rag_server/config.py`.
- Logging: `logger.info("dataset_generation_started", generation_id=..., knowledge_base_id=...)`.
- SQL migrations: add steps to `migrate_sql_app_database` (`infrastructure/app_database/sql/migrations.py:21-26`). Use the column-add pattern of `_add_missing_experiment_columns` (:29-37).
- Frontend: the feature anatomy in `apps/web-frontend-ui/project-architecture.md`. Polling uses `refetchInterval` + `pollUntilTerminal(status, FAST_POLL_INTERVAL_MS)` (`shared/api/polling.ts`). Wire step names are named constants, like `features/history/model/trace-steps.ts`.
- Irreversible actions use `ConfirmButton`. Styling uses role tokens. Progress fill uses `--fill-data`, never chartreuse (DESIGN.md:284).

## Dependencies

- `pydantic-ai-slim`: `uv add --package rag-sdk --optional pydantic-ai "pydantic-ai-slim==<latest 1.x at implementation>"`. Add it to the `all` extra. Also run `uv add --package rag-server "pydantic-ai-slim==<same>"`, because the server imports `pydantic_ai` directly in `rag_server/agents`. Pin exactly, as litellm is pinned (`==1.105.1`). The slim package needs no provider extras, because the adapter never uses Pydantic AI providers.
- No new frontend dependencies.
- Python stdlib `csv` for imports.

## Integration Points

| Where | Change |
|---|---|
| `packages/rag-sdk/src/rag_sdk/language_models/schemas.py:42-45` `CompletionRequest` | + `tool_choice` |
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/language_model.py:100-122` `_complete` | send `tool_choice` when set and tools exist |
| `packages/rag-sdk/src/rag_sdk/language_models/base.py:19-42` | add `tool_choice` to generation metadata |
| `packages/rag-sdk/src/rag_sdk/authoring/base.py:20-51` `BundleComposer.compose` | + `progress` kw, `_compose(request, progress)` |
| `packages/rag-sdk/src/rag_sdk/authoring/composers/{agentic,hybrid_topic}.py` | report steps; agentic takes `planner: ConceptPlanner` |
| `packages/rag-sdk/src/rag_sdk/ingestion/pipeline.py:110-195,206-287` | `ingest(request, *, progress)`; per-concept chunk progress; batched embed+upsert |
| `apps/server/src/rag_server/application/knowledge_base_drafts/{service.py:413-463,pipeline.py:103-232,factory.py:40-43,organisers.py}` | progress wiring; agentic planner wiring; tool-support availability |
| `apps/server/src/rag_server/application/indexes/{service.py:164-187,schemas.py}` + `application/knowledge_bases/service.py:101-123 run_ingestion` | progress wiring + `IndexBuild.progress`, `IndexInfo.progress` |
| `apps/server/src/rag_server/application/providers/model_listing.py:65-80` | + `tool_calling_support(...)` |
| `apps/server/src/rag_server/application/jobs/registry.py:13,50` | + `DatasetGeneration` |
| `apps/server/src/rag_server/api/datasets/router.py` | + `POST /datasets/import-file`, `POST /datasets/generations`, `GET /datasets/generations/{generation_id}` |
| `apps/server/src/rag_server/composition.py:427-448,540-551` | `app.state.dataset_generations` + getter |
| `.importlinter` | layers + `pydantic_ai` forbidden list |
| `apps/web-frontend-ui/src/features/{datasets,knowledge-bases}`, `shared/ui`, `shared/hooks`, `shared/lib`, `routes/datasets/generate.tsx`, `app/shell/sections.ts` | UI |

## Data Structures

### SDK

```python
# rag_sdk/language_models/schemas.py
ToolChoice = Literal["auto", "required", "none"]
class CompletionRequest(FrozenModel):
    messages: tuple[ChatMessage, ...]
    tools: tuple[ToolSpec, ...] = ()
    prompt_name: str | None = None
    tool_choice: ToolChoice | None = None          # new

# rag_sdk/core/progress.py  (new)
class ProgressUpdate(FrozenModel):
    step: str
    done: int = Field(ge=0)
    total: int = Field(ge=0)
class ProgressListener(Protocol):
    def __call__(self, update: ProgressUpdate) -> None: ...
def ignore_progress(update: ProgressUpdate) -> None: ...

# rag_sdk/authoring/schemas.py
class ConceptPlannerName(StrEnum):
    AGENT = "agent"
class FolderPlanRequest(FrozenModel):            # renamed from FolderPlanPromptRequest
    knowledge_base_title: str
    max_folders: int
    units: tuple[UnitForPrompt, ...]
class ConceptCatalogueRequest(FrozenModel):      # renamed from ConceptPlanPromptRequest
    folders: tuple[FolderForPrompt, ...]
    catalogue: tuple[UnitReference, ...]
    units: tuple[UnitForPrompt, ...]
    tags_per_concept: int
    related_links_per_concept: int
class FolderPlan(FrozenModel):
    folders: tuple[AgentFolderProposal, ...]
    usage: ModelUsage = ModelUsage()
class ConceptCatalogue(FrozenModel):
    concepts: tuple[AgentConceptProposal, ...]
    usage: ModelUsage = ModelUsage()

# Progress step names (wire contract, mirrored in the frontend)
COMPOSITION_STEP_SEGMENTING = "segmenting"
COMPOSITION_STEP_CLUSTERING = "clustering"
COMPOSITION_STEP_PLANNING_FOLDERS = "planning_folders"
COMPOSITION_STEP_CATALOGUING = "cataloguing"
COMPOSITION_STEP_ASSEMBLING = "assembling"
INGESTION_STEP_CHUNKING = "chunking"
INGESTION_STEP_EMBEDDING = "embedding"
INGESTION_STEP_LINKING = "linking"
# rag_sdk/ingestion/schemas.py IngestionConfig: + embed_batch_size: int = Field(default=256, ge=1)
```

### Server: progress step names owned by the server

```python
DRAFT_STEP_CONVERTING = "converting"   # done/total = documents
DRAFT_STEP_VALIDATING = "validating"   # done/total = validators
GENERATION_STEP_READING = "reading"
GENERATION_STEP_PLANNING = "planning"
GENERATION_STEP_WRITING = "writing"    # done = cases kept, total = target
GENERATION_STEP_SAVING = "saving"
```

### Server: agents/dataset_generation/schemas.py

```python
class QueryType(StrEnum):
    SINGLE_HOP_FACT = "single_hop_fact"; EXACT_TERM = "exact_term"; PARAPHRASE = "paraphrase"
    MULTI_HOP = "multi_hop"; COMPARATIVE = "comparative"; ABSTRACT = "abstract"
    TRUST_TRAP = "trust_trap"; UNANSWERABLE = "unanswerable"

class QueryTypeQuota(FrozenModel):
    query_type: QueryType
    count: int = Field(ge=0)
    rationale: str = Field(max_length=400)                 # which architectures it separates
    focus_concept_paths: tuple[str, ...] = ()

class TestPlan(FrozenModel):
    summary: str = Field(max_length=800)
    quotas: tuple[QueryTypeQuota, ...]

class EvidenceQuote(FrozenModel):
    concept_path: str
    quote: str = Field(min_length=12, max_length=400)

class GeneratedCase(FrozenModel):
    query_type: QueryType
    question: str = Field(min_length=8, max_length=500)
    expected_answer: str = Field(min_length=1, max_length=600)
    expected_source_paths: tuple[str, ...] = ()
    evidence: tuple[EvidenceQuote, ...] = ()

class KnowledgeBaseProfile(FrozenModel):
    knowledge_base_id: str
    concept_count: int
    folders: tuple[FolderProfile, ...]           # FolderProfile(path, concept_count, sample_titles)
    concept_types: dict[str, int]
    statuses: dict[str, int]
    trust_tiers: dict[str, int]
    stale_concepts: int
    link_count: int
    top_tags: tuple[str, ...]

class GenerationInput(FrozenModel):              # what application passes in
    bundle: KnowledgeBundle
    case_count: int
    random_seed: int
class GenerationOutput(FrozenModel):
    plan: TestPlan
    cases: tuple[GeneratedCase, ...]
    cases_dropped: int
    usage: ModelUsage
UNANSWERABLE_EXPECTED_ANSWER = "Not covered by the knowledge base; the answer should say so"
```

### Server: application/dataset_generation/schemas.py

```python
class DatasetGenerationRequest(FrozenModel):
    knowledge_base_id: str
    case_count: int = Field(default=30, ge=5, le=60)
    name: str | None = Field(default=None, max_length=120)
    language_model: ProviderSelection | None = None

class DatasetGeneration(BaseModel):               # mutable job, like Experiment
    generation_id: str
    knowledge_base_id: str
    case_count: int
    status: JobStatus = JobStatus.PENDING
    progress: ProgressUpdate | None = None
    language_model: ProviderSelection | None = None   # resolved
    plan: TestPlan | None = None
    cases_kept: int = 0
    cases_dropped: int = 0
    dataset_id: str | None = None
    usage: ModelUsage = ModelUsage()
    error: str | None = None
    started_at: datetime
    finished_at: datetime | None = None
```

### Persistence (infrastructure/app_database/schemas.py)

```python
DatasetSource = Literal["user", "seed", "generated"]
class DatasetGenerationSummary(FrozenModel):
    connection_id: str
    model: str
    plan: TestPlan                       # TestPlan imported from a shared schema module, see note
    cases_kept: int
    cases_dropped: int
    usage: ModelUsage
    generated_at: datetime
class Dataset(...):
    ...
    generation: DatasetGenerationSummary | None = None   # new nullable JSON column `generation`
```

Note: infrastructure must not import `rag_server.agents`. Define `QueryType`, `QueryTypeQuota` and `TestPlan` in `rag_server/infrastructure/app_database/schemas.py`. `agents/dataset_generation/schemas.py` imports and re-exports them, since agents may import infrastructure.

### API

- `POST /datasets/import-file`, multipart: `file: UploadFile`, `knowledge_base_id: str = Form()`, `name: str | None = Form(None)`. Returns `DatasetMutationOutcome` (same as `/datasets/import`). Errors: 422 `DatasetFileFormatError` (with `row`), 404 unknown KB, 413 when larger than `Settings.dataset_upload_max_bytes`.
- `POST /datasets/generations`, body `DatasetGenerationRequest`. Returns 202 `DatasetGenerationSubmission(generation_id, status, status_url)`. Errors: 404 KB, 422 `ModelCannotCallToolsError`, 503 provider unavailable.
- `GET /datasets/generations/{generation_id}`. Returns `DatasetGeneration`, or 404 once it has been evicted.
- `IndexInfo` + `progress: ProgressUpdate | None`; `KnowledgeBaseDraft` + `progress: ProgressUpdate | None`.

### CSV format (import)

- Header row is required and case-insensitive.
- `question` and `expected_answer` are required. `case_id`, `category` and `expected_source_paths` are optional.
- `expected_source_paths` is separated by `|`.
- Encoding: `utf-8-sig`, which accepts an Excel BOM.
- Delimiter: sniffed from `,` `;` `\t` with `csv.Sniffer().sniff(sample, delimiters=",;\t")`. Fallback is `,`.
- Blank rows are skipped. More than 1000 cases gives 422.
