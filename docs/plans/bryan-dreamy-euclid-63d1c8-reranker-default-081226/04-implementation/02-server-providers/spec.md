# Server providers

| | |
|---|---|
| **What changes** | The rerank role uses a local cross-encoder by default, a contender can rerank with the decision model, and the server never reranks with an LLM. |
| **Who notices** | Experiment users: cheaper Hybrid + rerank runs. Operators: a 91 MB download on the first boot. |
| **Files** | 1 new · 9 edited · 1 deleted |
| **Depends on** | [SDK reranking](../01-sdk-reranking/spec.md) |

## Today → Proposed

**Today.** The rerank role defaults to `cohere/rerank-5-fast` on the default connection, which often lacks `RERANK`. Then the server reranks with the chat LLM, and the Models screen shows "LLM reorders passages".

**Proposed.** The rerank role defaults to `cross-encoder/ms-marco-MiniLM-L-6-v2` on `builtin:local`, downloaded on boot. A contender with `reranker = "decision"` reranks with the decision role. No path reranks with an LLM.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/config.py` | `EDIT` | `+2 −2` | `rerank_connection_id` and `rerank_model` default to the local cross-encoder. |
| `apps/server/src/rag_server/application/providers/default_reranker.py` | `NEW` | `~+35` | `ensure_default_reranker_downloaded`: starts the download when the default needs it. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `+6 −2` | Call the boot download in `lifespan`. Build `reranker` from the rerank role and `decision_reranker` from the decision role. |
| `apps/server/src/rag_server/application/providers/schemas.py` | `EDIT` | `~−4` | Remove `rerank_or_llm_fallback`. |
| `apps/server/src/rag_server/application/providers/resolution.py` | `EDIT` | `~+1 −1` | Provenance reads `key.rerank`. |
| `apps/server/src/rag_server/application/providers/factory.py` | `EDIT` | `+7 −6` | `_traced_reranker` builds only rerank models. New `decision_reranker(key)`. |
| `apps/server/src/rag_server/application/providers/service.py` | `EDIT` | `~+2 −14` | Remove `_reranks_with_llm` and the rerank `fallback` default. |
| `apps/server/src/rag_server/application/strategies/schemas.py` | `EDIT` | `~+2 −1` | `StrategyComponents.reranker` becomes optional. Add `decision_reranker`. |
| `apps/server/src/rag_server/application/strategies/builders/hybrid_bm25_rerank.py` | `EDIT` | `+10 −1` | Pick the reranker by `parameters.reranker`. |
| `packages/rag-sdk/src/rag_sdk/reranking/rerankers/llm_listwise.py` | `DELETE` | `~−60` | Nothing builds it after the fallback goes. |
| `packages/rag-sdk/src/rag_sdk/reranking/prompts.py` | `EDIT` | `~−40` | Remove `LLMListwiseRerankPrompt`. Keep `passage_prompt_request` and `EvidenceJudgePrompt`. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | `~+10 −2` | Regenerated with `pnpm generate:api`. |

## Steps

### Unit 3 — `feat(providers): default the rerank role to a local cross-encoder`

- [ ] **6. Default the rerank role to the local cross-encoder.** Set `rerank_connection_id = "builtin:local"` and `rerank_model = "cross-encoder/ms-marco-MiniLM-L-6-v2"` in `Settings`.
    - *Done when* the role defaults show Rerank on `builtin:local` with MiniLM and source `environment`.
- [ ] **7. Download the default local reranker on boot.** Add `ensure_default_reranker_downloaded`. If the effective rerank default is on `builtin:local` and the model is not `READY`, start the download through `start_local_model_download`. Call it in `lifespan` without `await` on the download.
    - *Done when* a fresh `data/` folder shows the MiniLM download in the Models screen after boot, and the server answers `/health` during the download.

> [!WARNING]
> Log `default_reranker_download_failed` and continue if the download fails. A boot must not fail because the network is offline.

### Unit 4 — `refactor(reranking): replace the llm reranker with reranker and decision models`

- [ ] **8. Remove the LLM fallback of the rerank role.** Delete `rerank_or_llm_fallback`, `_reranks_with_llm` and the rerank branch of `_effective_role_defaults`. Delete the `via_fallback` branch of `_traced_reranker`. A rerank selection on a connection without `RERANK` now fails validation.
    - *Done when* a search for `rerank_or_llm_fallback` and `_reranks_with_llm` returns nothing.
- [ ] **9. Build the decision reranker as its own component.** Add `ProviderFactory.decision_reranker(key)`, which returns `DecisionReranker` on `self.decision_model(key)`. In `composition.py`, set `decision_reranker` from `providers_key.decision`. Set `reranker` from `providers_key.rerank`, or `None`.
    - *Done when* `StrategyComponents` has `reranker: Reranker | None` and `decision_reranker: Reranker`.
- [ ] **10. Choose the reranker in the Hybrid + rerank builder.** If `parameters.reranker` is `decision`, use `components.decision_reranker`. Else use `components.reranker`. If that is `None`, raise `StrategyUnavailableError` with the `RERANKER` reason.
    - *Done when* two contenders with `model` and `decision` show different reranker names in their traces.
- [ ] **11. Delete the LLM listwise reranker.** Delete `llm_listwise.py` and `LLMListwiseRerankPrompt`. Remove the import in `factory.py`. Delete its tests in `packages/rag-sdk/tests/test_rerankers.py`.
    - *Done when* a search for `LLMListwiseReranker` returns nothing and `make lint` passes.
- [ ] **12. Regenerate the API schema.** Run `pnpm generate:api`.
    - *Done when* `schema.gen.ts` has `RerankerKind` and `make check-api-contract` passes.

> [!WARNING]
> Keep the `RerankerName.LLM_LISTWISE` member and its `PromptName` member. Stored experiments validate against them.

> [!WARNING]
> Check `contenders.py` (`rerank=overrides.rerank or shared.rerank`). A contender override of the rerank role must also need the `RERANK` capability now.

> [!WARNING]
> Keep `EvidenceJudgeReranker` on `providers_key.judge_llm`. The evidence judge architecture is not part of this change.

## Changes

### `apps/server/src/rag_server/application/providers/factory.py`

```diff
--- a/apps/server/src/rag_server/application/providers/factory.py
+++ b/apps/server/src/rag_server/application/providers/factory.py
@@ -144,6 +144,7 @@ ProviderFactory._traced_reranker
     def _traced_reranker(self, key: ResolvedRoleKey) -> Reranker:
-        if key.via_fallback:
-            return LLMListwiseReranker(
-                language_model=self.language_model(key), tracing=self._tracing
-            )
         return self.build_reranker(self._current_credentials(key), key.model, tracing=self._tracing)
+
+    def decision_reranker(self, key: ResolvedRoleKey) -> Reranker:
+        return DecisionReranker(decision_model=self.decision_model(key), tracing=self._tracing)
```

### `apps/server/src/rag_server/application/strategies/builders/hybrid_bm25_rerank.py`

```diff
--- a/apps/server/src/rag_server/application/strategies/builders/hybrid_bm25_rerank.py
+++ b/apps/server/src/rag_server/application/strategies/builders/hybrid_bm25_rerank.py
@@ -16,6 +16,15 @@ HybridBM25RerankStrategyBuilder.build
         parameters = strategy_parameters(context.query, HybridBM25RerankParameters)
         return HybridBM25RerankRAGStrategy(
             ...
-            reranker=context.parts.components.reranker,
+            reranker=_chosen_reranker(parameters.reranker, context.parts.components),
             ...
         )
+
+def _chosen_reranker(kind: RerankerKind, components: StrategyComponents) -> Reranker:
+    1. If kind is DECISION, return components.decision_reranker.
+    2. If components.reranker is None, raise StrategyUnavailableError (RERANKER reason).
+    3. Return components.reranker.
```

### `apps/server/src/rag_server/application/providers/default_reranker.py` (new)

```python
def ensure_default_reranker_downloaded(
    *, provider_service: ProviderService, manager: LocalModelManager, registry: LocalModelDownloadRegistry
) -> None:
    # 1. Read the effective rerank default.
    # 2. Return if its connection is not builtin:local, or the model is READY or downloading.
    # 3. start_local_model_download(model, ProviderCapability.RERANK, accept_remote_code=False, ...)
    # 4. logger.info("default_reranker_download_started", model_id=model)
```

> [!DECISION]
> The download runs in the existing download registry. The Models screen already shows its progress, so no new UI is necessary.

> [!DECISION]
> `RERANKER` stays in `REQUIREMENTS_GUARANTEED_BY_PROVIDERS`. The decision role always resolves, so the architecture is always buildable. Only `reranker = "model"` without a rerank model fails, in the builder.

## Contracts

```python
@dataclass(frozen=True)
class StrategyComponents:
    ...
    reranker: Reranker | None        # the rerank role; None when no rerank model resolves
    decision_reranker: Reranker      # DecisionReranker on the shared decision role
    evidence_judge_reranker: Reranker
```
