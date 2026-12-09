# SDK reranking

| | |
|---|---|
| **What changes** | A decision model can rerank passages, Hybrid + rerank gets a `reranker` parameter, and hosted rerankers report their cost. |
| **Who notices** | Experiment users: a new setting on the contender, and a real cost for hosted rerank. |
| **Files** | 1 new · 7 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** Hybrid + rerank has no choice of reranker, and its copy says "LLM". LiteLLM and Vercel rerank calls report a cost of zero.

**Proposed.** The parameter `reranker` picks `model` or `decision`. `DecisionReranker` scores each passage with one decision call. LiteLLM and Vercel rerank calls report the cost that the provider returns.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/reranking/rerankers/decision.py` | `NEW` | `~+45` | `DecisionReranker(decision_model=)`: one `DecisionQuestion` per passage. |
| `packages/rag-sdk/src/rag_sdk/reranking/schemas.py` | `EDIT` | `+1 −0` | Add `RerankerName.DECISION`. |
| `packages/rag-sdk/src/rag_sdk/testing/reranking.py` | `EDIT` | `~+10` | Fake decision model for the reranker test, if no fake exists in `testing/decisions.py`. |
| `packages/rag-sdk/src/rag_sdk/strategies/schemas.py` | `EDIT` | `+14 −3` | Add `RerankerKind` and the `reranker` field. Make the copy neutral. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/hybrid_bm25_rerank.py` | `EDIT` | `~+3 −3` | Neutral description and stage label. |
| `packages/rag-sdk/src/rag_sdk/strategies/catalog.py` | `EDIT` | `~+1 −1` | New text for the `RERANKER` unavailable reason. |
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/reranker.py` | `EDIT` | `+6 −1` | Fill `ModelUsage.cost_usd` from the LiteLLM response. |
| `packages/rag-sdk/src/rag_sdk/integrations/vercel_ai_gateway/reranker.py` | `EDIT` | `~+5 −1` | Fill `ModelUsage.cost_usd` from the gateway response. |

## Steps

### Unit 1 — `feat(reranking): rerank with a decision model as an alternative to a reranker model`

- [ ] **1. Add the decision reranker.** Add `RerankerName.DECISION = "decision"`. Add `DecisionReranker(Reranker)` with a keyword-only `decision_model: DecisionModel`. Its `_score` sends one `DecisionRequest` and maps each probability to a `PassageJudgment`.
    - *Done when* a test with a fake decision model orders three passages by their probabilities.
- [ ] **2. Add the `RerankerKind` enum and the `reranker` parameter.** Add `RerankerKind(StrEnum)` with `MODEL = "model"` and `DECISION = "decision"`. Add `reranker: RerankerKind = RerankerKind.MODEL` to `HybridBM25RerankParameters`.
    - *Done when* `GET /rag/strategies/parameters` lists `reranker` with two choices and the default `model`.
- [ ] **3. Make the Hybrid + rerank copy neutral.** Change the strategy description, the stage label and the `rerank_candidate_count` description so that they do not say "LLM". Change the `RERANKER` reason to "no rerank model configured; choose one on Models".
    - *Done when* no Hybrid + rerank copy names an LLM.

> [!WARNING]
> Do not raise `DecisionIncompleteError` to the strategy. Translate it to `RerankingFailedError`, so the base falls back to the original order.

> [!WARNING]
> Keep the step name `rerank.llm` only if stored traces need it. Use a step name per reranker kind for new runs, for example `rerank.model` and `rerank.decision`.

### Unit 2 — `fix(reranking): record the cost of hosted rerank calls`

- [ ] **4. Record the cost of LiteLLM rerank calls.** Read the response cost from the LiteLLM rerank response. Put it in `ModelUsage(cost_usd=...)`. Keep `None` when the response has no cost.
    - *Done when* a Cohere rerank through LiteLLM shows a cost above zero in an experiment.
- [ ] **5. Record the cost of Vercel AI Gateway rerank calls.** Read the cost field of the gateway response, as `OpenRouterReranker` does. Keep `None` when the field is missing.
    - *Done when* the Vercel reranker returns a `ModelUsage` with a cost when the gateway reports one.

> [!WARNING]
> Verify the field names against the installed LiteLLM version before the edit. The response cost lives in hidden response parameters, not in the public body.

## Changes

### `packages/rag-sdk/src/rag_sdk/reranking/rerankers/decision.py` (new)

```python
class DecisionReranker(Reranker):
    name: ClassVar[RerankerName] = RerankerName.DECISION

    def __init__(self, *, decision_model: DecisionModel, tracing: Tracing) -> None: ...

    @override
    def _score(self, request: RerankRequest) -> PassageScoring:
        # 1. Build one DecisionQuestion per chunk:
        #    question_id = chunk id, instructions = "Does this passage help answer the query?",
        #    criteria = {"query": request.query, "passage": chunk text}.
        # 2. result = self._decision_model.decide(DecisionRequest(context={"query": request.query}, questions=...))
        # 3. On DecisionIncompleteError, raise RerankingFailedError.
        # 4. Return PassageScoring(judgments=[PassageJudgment(chunk id, probability)], usage=result.usage).
```

> [!DECISION]
> One request carries every passage, so a rerank of 20 candidates costs one decision call.

### `packages/rag-sdk/src/rag_sdk/strategies/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
@@ -356,10 +356,21 @@ HybridBM25RerankParameters
+class RerankerKind(StrEnum):
+    MODEL = "model"
+    DECISION = "decision"
+
+
 class HybridBM25RerankParameters(HybridRetrievalParameters):
+    reranker: RerankerKind = Field(
+        default=RerankerKind.MODEL,
+        title="Reranker",
+        description="model: the rerank model of Models. decision: the decision model scores each passage.",
+    )
     rerank_candidate_count: int = Field(
         ...
         description=(
-            "Size of the hybrid pool the LLM scores in one prompt. Listwise rerankers use a "
-            "20-passage window; a passage cut here can never be recovered by the reranker."
+            "Size of the hybrid pool the reranker scores. A passage cut here can never be "
+            "recovered by the reranker."
         ),
```

### `packages/rag-sdk/src/rag_sdk/integrations/litellm/reranker.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/integrations/litellm/reranker.py
+++ b/packages/rag-sdk/src/rag_sdk/integrations/litellm/reranker.py
@@ -1,1 +1,6 @@ LiteLLMReranker._score
-        return PassageScoring(judgments=..., usage=ModelUsage())
+        return PassageScoring(judgments=..., usage=ModelUsage(cost_usd=_response_cost(response)))
+
+def _response_cost(response) -> float | None:
+    1. Read the cost that LiteLLM attached to the rerank response.
+    2. Return it as a float, or None when it is missing.
```

## Contracts

```python
class RerankerName(StrEnum):
    LLM_LISTWISE = "llm_listwise"   # kept for stored data
    EVIDENCE_JUDGE = ...
    PROVIDER = ...
    CROSS_ENCODER = ...
    DECISION = "decision"

class RerankerKind(StrEnum):
    MODEL = "model"
    DECISION = "decision"

# HybridBM25RerankParameters.reranker: RerankerKind = RerankerKind.MODEL
# DecisionReranker(*, decision_model: DecisionModel, tracing: Tracing)
```
