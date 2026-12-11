# Stage audit capture (CER-110)

| | |
|---|---|
| **What changes** | Every run records a typed audit of its stages in `RAGResult.audit`, and the server serves the audit of one run. |
| **Who notices** | The audit screen and the MCP agent. `/rag/execute` callers get a new field. |
| **Files** | 2 new · 12 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** The trace keeps only the lists after each `top_k` cut. The selection step records counts, not passages. Nothing stores the prompt sent to the answer model.

**Proposed.** `RAGResult.audit` holds one `AuditStage` per stage: the search queries, every candidate with its rank and score, the kept and dropped passages, and the data message of the answer prompt.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/strategies/audit.py` | `NEW` | `+96` | `AuditStage`, `AuditPassage`, `AuditDrop`, `AuditPrompt`, and the builders from SDK results. |
| `packages/rag-sdk/src/rag_sdk/strategies/schemas.py` | `EDIT` | `+1` | `RAGResult.audit: tuple[AuditStage, ...] = ()`. |
| `packages/rag-sdk/src/rag_sdk/strategies/run.py` | `EDIT` | `~+40` | Each `record_*` method appends an `AuditStage` next to its trace step; `audit` property. |
| `packages/rag-sdk/src/rag_sdk/strategies/base.py` | `EDIT` | `~+2` | `execute` copies `run.audit` into the result. |
| `packages/rag-sdk/src/rag_sdk/strategies/selection_step.py` | `EDIT` | `~+12 −2` | `record_selection` names the dropped passages. |
| `packages/rag-sdk/src/rag_sdk/strategies/answering_step.py` | `EDIT` | `+9 −1` | Records the `prompt` and `answer` stages. |
| `packages/rag-sdk/src/rag_sdk/answering/schemas.py` | `EDIT` | `~+7` | `GeneratedAnswer.sent_prompt: SentPrompt \| None = None`. |
| `packages/rag-sdk/src/rag_sdk/answering/generators/single_prompt.py` | `EDIT` | `~+6 −1` | Fills `sent_prompt` from the completion request. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/agentic.py` | `EDIT` | `~+20` | Records one `tool_call` stage per tool call and the final prompt. |
| `apps/server/src/rag_server/application/jobs/audit.py` | `NEW` | `+40` | `run_audit(experiment, case_id, contender_id) -> RunAudit`. |
| `apps/server/src/rag_server/application/jobs/schemas.py` | `EDIT` | `~+12` | `RunAudit` response model. |
| `apps/server/src/rag_server/application/jobs/service.py` | `EDIT` | `~+10` | `ExperimentService.run_audit`. |
| `apps/server/src/rag_server/api/experiments/router.py` | `EDIT` | `~+14` | `GET /experiments/{id}/cases/{case_id}/runs/{contender_id}/audit`. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+80` | Regenerated. |

## Steps

### Unit 4 — `feat(strategies): record a typed stage audit in every run`

- [ ] **1. Add the audit schemas.** Write `strategies/audit.py` with the contracts below. Clip passage text to `AUDIT_TEXT_CHARACTERS = 400`.
    - *Done when* `pyright` passes in strict mode on the module.
- [ ] **2. Record retrieval, fusion, graph and rerank.** In `StrategyRun`, build the candidates from `RetrievalResult.candidates` and `RerankResult.candidates`. Mark each candidate kept or cut by `top_k`.
    - *Done when* a hybrid run audit holds a `retrieve` stage per list and one `fuse` stage with every candidate.
- [ ] **3. Record enrichment and selection.** Add one `query` stage with the original question and the search queries. Make `select_context` keep the dropped passages, and record each selector with its reason.
    - *Done when* a run with `minimum_passage_score` shows the dropped passages with the reason `below_minimum_score`.
- [ ] **4. Record the prompt and the answer.** Add `SentPrompt(name, version, data)` to `GeneratedAnswer`. `answer_with` appends a `prompt` stage and an `answer` stage.
    - *Done when* the audit of a simple run shows the "Passages:" data message.
- [ ] **5. Record the agentic loop.** Append one `tool_call` stage per tool call with the arguments and the touched passages. Append the forced answer prompt when it runs.
    - *Done when* an agentic run audit lists its tool calls in order.

> [!WARNING]
> Keep the trace step names and their `detail` keys. They are a wire contract with `stage-latency.ts`.

### Unit 5 — `feat(experiments): serve the audit of one run`

- [ ] **6. Add `RunAudit` and the service method.** Find the case and the run by id. Return the question, the expected answer, the contender name, the answer, the verdict and the stages.
    - *Done when* a missing case or contender raises the existing not-found error, mapped to 404.
- [ ] **7. Add the route and regenerate the types.** Run `pnpm generate:api`.
    - *Done when* `GET .../runs/{contender_id}/audit` returns the stages of a finished run.

> [!NOTE]
> A run saved before this change has `audit == ()`. The screen shows an empty state for it.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/strategies/answering_step.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/answering_step.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/answering_step.py
@@ -19,7 +19,15 @@ def answer_with(
     selected_chunks = tuple(chunks)
     with run.stage(ANSWER_STEP_NAME, input=query.query) as stage:
         answer = answer_generator.generate(
             AnswerRequest(question=query.query, chunks=selected_chunks)
         )
         run.add_usage(answer.usage)
         stage.detail({"passages": len(selected_chunks)})
+    if answer.sent_prompt is not None:
+        run.audit_stage(prompt_stage(answer.sent_prompt, selected_chunks))
+    run.audit_stage(answer_stage(answer.text))
     return StrategyOutcome(answer=answer.text, chunks=selected_chunks)
```

### `packages/rag-sdk/src/rag_sdk/strategies/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
@@ -826,3 +826,4 @@ class RAGResult(FrozenModel):
     providers_used: tuple[ProviderProvenance, ...] = ()
     created_at: datetime
     trace_id: str | None = None
+    audit: tuple[AuditStage, ...] = ()
```

### `packages/rag-sdk/src/rag_sdk/strategies/selection_step.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/selection_step.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/selection_step.py
@@ -26,8 +26,11 @@ def record_selection(run: StrategyRun, selection: ContextSelection) -> None:
     if not selection.results:
         return
     run.step(SELECTION_STEP_NAME, {...})
+    run.audit_stage(selection_stage(selection))
```

> [!DECISION]
> `ContextSelection` gains `cut_by_top_k: tuple[RetrievedChunk, ...]`. The audit then tells "dropped by a selector" apart from "cut by `top_k`".

## Contracts

```python
AUDIT_TEXT_CHARACTERS = 400

AuditStageKind = Literal[
    "query", "retrieve", "fuse", "graph", "rerank", "select", "tool_call", "prompt", "answer"
]
AuditDropReason = Literal["cut_by_top_k", "below_minimum_score", "judged_irrelevant", "not_in_filter"]


class AuditPassage(FrozenModel):
    chunk_id: str
    concept_path: str
    rank: int                      # 1-based rank in this stage
    previous_rank: int | None      # rank in the stage before, None when new here
    score: float | None
    kept: bool
    text: str                      # clipped to AUDIT_TEXT_CHARACTERS


class AuditDrop(FrozenModel):
    chunk_id: str
    concept_path: str
    reason: AuditDropReason
    detail: str | None = None      # the evidence judge reason, the score floor


class AuditPrompt(FrozenModel):
    prompt_name: str
    prompt_version: str
    data: str                      # the user message, not clipped


class AuditStage(FrozenModel):
    kind: AuditStageKind
    step: str                      # the trace step name, e.g. "rerank.cross_encoder"
    latency_ms: float | None = None
    search_queries: tuple[str, ...] = ()
    root_folders: tuple[str, ...] = ()
    passages: tuple[AuditPassage, ...] = ()
    dropped: tuple[AuditDrop, ...] = ()
    prompt: AuditPrompt | None = None
    tool_arguments: JsonObject | None = None
    answer: str | None = None
    note: str | None = None        # rerank fallback, route widened


class RunAudit(BaseModel):         # server, application/jobs/schemas.py
    experiment_id: str
    case_id: str
    question: str
    expected_answer: str | None
    contender_id: str
    contender_name: str
    strategy: StrategyName
    status: RunStatus
    error: str | None
    answer: str | None
    correctness: float | None
    stages: tuple[AuditStage, ...]
```
