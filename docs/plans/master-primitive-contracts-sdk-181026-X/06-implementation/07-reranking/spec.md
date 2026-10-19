# Reranking Implementation

## Overview

Turn `Reranker` into a `ModelBackedComponent` ABC whose `@final rerank(RerankRequest) -> RerankResult` owns everything the four implementations do differently today: empty-input guard, rescoring + `signals.retrieval_score`, ordering, `top_k` cut, verdict signals, score contract, and failure-as-state fallback. Implementations only score passages.

## Files to Modify/Create

- `rag_sdk/reranking/base.py` — `Reranker` ABC only; `apply_fallback_order`, `rescored_chunk`, `MAX_LLM_RELEVANCE_SCORE`, `RERANK_FALLBACK_FLAG`, `RETRIEVAL_SCORE_METADATA_KEY` and `__all__` are deleted (absorbed by the base or moved to `schemas.py`).
- `rag_sdk/reranking/schemas.py` — `RerankerName`, `RerankStatus`, `RerankRequest`, `RerankResult`, `PassageJudgment`, `PassageScoring`; existing `PassageScore`/`PassageVerdict` (LLM JSON parsing models) stay, `PassageVerdict.verdict` typed `Literal["relevant", "irrelevant"]`; constant `MAXIMUM_LLM_RELEVANCE_SCORE = 10`.
- `rag_sdk/reranking/errors.py` — per `03-design.md` § Error hierarchy.
- `rag_sdk/reranking/llm_listwise.py` (was `llm_reranker.py`) — `LLMListwiseReranker`.
- `rag_sdk/reranking/evidence_judge.py` — `EvidenceJudgeReranker`.
- `rag_sdk/reranking/passage_prompts.py` (new) — shared `passage_lines(chunks, *, max_passage_characters, include_evidence_attributes)` used by both LLM rerankers (removes the duplicated prompt builders `llm_reranker.py:26-34`, `evidence_judge.py:40-52`).
- `rag_sdk/integrations/litellm/reranker.py` — `LiteLLMReranker` hooks.
- `rag_sdk/integrations/sentence_transformers/cross_encoder_reranker.py` — `CrossEncoderReranker` (was `LocalCrossEncoderReranker`).
- Callers: `hybrid_bm25_rerank.py:27`, `strategies/evidence_judge.py:33` (rewritten in module 08), `rag_server/application/providers/connection_testing.py:59`, `application/providers/factory.py:73-82,168-173,228-235`, `composition.py:258`.
- `tests/test_rerankers.py` fakes (`DescendingScoreJudge`, `ProseJudge`, `NullScoreJudge`) — subclass `LanguageModel` (module 03 already did); assertions about fallback now read `result.status`.

## Implementation Guidelines

### Schemas

```python
class RerankerName(StrEnum):
    LLM_LISTWISE = "llm_listwise"
    EVIDENCE_JUDGE = "evidence_judge"
    PROVIDER = "provider"
    CROSS_ENCODER = "cross_encoder"


class RerankStatus(StrEnum):
    RERANKED = "reranked"
    FALLBACK = "fallback"


class RerankRequest(FrozenModel):
    query: str = Field(min_length=1)
    chunks: tuple[RetrievedChunk, ...]
    top_k: int = Field(gt=0)


class PassageJudgment(FrozenModel):
    score: Score
    verdict: EvidenceVerdict | None = None
    reason: str | None = None


class PassageScoring(FrozenModel):
    judgments: dict[str, PassageJudgment]
    usage: ModelUsage = ModelUsage()


class RerankResult(FrozenModel):
    reranker: RerankerName
    model: str
    status: RerankStatus
    chunks: tuple[RetrievedChunk, ...]
    candidates: tuple[RetrievedChunk, ...]
    error: str | None = None
    usage: ModelUsage = ModelUsage()
```

Reranker names change on the wire: `provider_rerank` → `provider`, `local_cross_encoder` → `cross_encoder` (frontend shows `reranker` in trace details only; module 14).

### `Reranker` ABC

```python
class Reranker(ModelBackedComponent):
    family: ClassVar[str] = "reranking"
    name: ClassVar[RerankerName]
    unjudged_verdict: ClassVar[EvidenceVerdict | None] = None

    @final
    def rerank(self, request: RerankRequest) -> RerankResult:
        if not request.chunks:
            return RerankResult(reranker=self.name, status=RerankStatus.RERANKED, chunks=(), candidates=())
        span = SpanRequest(name=self.span_name(self.name), input=request.query, metadata={"component": self.name, "model": self.model_name, "candidates": len(request.chunks), "top_k": request.top_k})
        with self._tracing.span(span) as observation:
            with measure_latency("reranking"):
                result = self._reranked_or_fallback(request)
            observation.update(ObservationUpdate(metadata={"status": result.status, "error": result.error, "kept": len(result.chunks)}, usage=observation_usage(result.usage)))
            return result

    @final
    def _reranked_or_fallback(self, request: RerankRequest) -> RerankResult:
        try:
            scoring = self._score(request)
        except RerankingFailedError as error:
            logger.warning("rerank_fallback_applied", reranker=self.name, chunk_count=len(request.chunks), error=str(error))
            fallback_order = tuple(chunk.model_copy(update={"signals": chunk.signals.model_copy(update={"ranking_fallback": True})}) for chunk in request.chunks)
            return RerankResult(reranker=self.name, status=RerankStatus.FALLBACK, chunks=fallback_order[: request.top_k], candidates=fallback_order, error=str(error))
        rescored = ranked_by_relevance(self._rescored(chunk, scoring.judgments.get(chunk.chunk_id)) for chunk in request.chunks)
        ensure_unit_interval_scores(rescored, component=self.name)
        return RerankResult(reranker=self.name, status=RerankStatus.RERANKED, chunks=rescored[: request.top_k], candidates=rescored, usage=scoring.usage)

    @final
    def _rescored(self, chunk: RetrievedChunk, judgment: PassageJudgment | None) -> RetrievedChunk:
        signals = chunk.signals.model_copy(
            update={
                "retrieval_score": chunk.score,
                "evidence_verdict": judgment.verdict if judgment else self.unjudged_verdict,
                "evidence_reason": judgment.reason if judgment else None,
            }
        )
        return chunk.model_copy(update={"score": judgment.score if judgment else 0.0, "signals": signals})

    @abstractmethod
    def _score(self, request: RerankRequest) -> PassageScoring: ...
```

Every `RerankResult(...)` construction in the snippet above also passes `model=self.model_name` (omitted for brevity).

Uniform rules the base now enforces (were per-implementation, exploration T2 §2):
- **Output set:** every input chunk is kept and scored; unscored chunks get `0.0` (LiteLLM previously dropped chunks the provider did not return).
- **Order:** `relevance_order` (score desc, `chunk_id` asc) for all rerankers (LiteLLM previously had no tie-break).
- **`retrieval_score`:** always the pre-rerank score, via `signals` (was a hard-coded `"retrieval_score"` string in two implementations).
- **Fallback:** only `RerankingFailedError` → `status=FALLBACK`, `signals.ranking_fallback=True`, input order, `error` populated. Authentication errors (`RerankingAuthenticationError`, `LanguageModelAuthenticationError`) propagate.
- `logger.warning` stays as an observability event, but the failure is carried in the returned state.
- `EvidenceJudgeReranker.unjudged_verdict = "unjudged"`; other rerankers `None`.
- Trailing slice `[: parameters.top_k]` after `rerank(..., top_k=len(candidates))` in strategies is replaced by passing the real `top_k` and reading `result.candidates` for "scored candidates" trace payloads.

### Implementations

LLM listwise:

```python
class LLMListwiseReranker(Reranker):
    name = RerankerName.LLM_LISTWISE

    def __init__(self, *, language_model: LanguageModel, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model

    @property
    @override
    def model_name(self) -> str:
        return self._language_model.model_name

    @override
    def _score(self, request: RerankRequest) -> PassageScoring:
        try:
            completion = self._language_model.complete(
                CompletionRequest(messages=(ChatMessage.system(RERANK_SYSTEM_PROMPT), ChatMessage.user(listwise_prompt(request))))
            )
        except LanguageModelRequestError as error:
            raise RerankingFailedError(f"listwise reranking request failed: {error}") from error
        try:
            passage_scores = passage_score_list_adapter.validate_python(parse_json_array(completion.content))
        except (JsonOutputParseError, ValidationError) as error:
            raise RerankResponseParseError(f"listwise reranking response unreadable: {error}") from error
        return PassageScoring(
            judgments={entry.id: PassageJudgment(score=unit_interval(entry.score / MAXIMUM_LLM_RELEVANCE_SCORE)) for entry in passage_scores},
            usage=completion.usage,
        )
```

Note the behaviour change: an LLM transport error (`LanguageModelRequestError`) now falls back instead of failing the whole query — it is reported in `RerankResult.status/error` and in the trace. This matches the provider rerankers' failure class after unification. Authentication errors still propagate.

`EvidenceJudgeReranker(*, judge_language_model: LanguageModel, tracing=None)`: same structure; judgments carry `verdict` and `reason` from `PassageVerdict`; prompt via `passage_lines(..., include_evidence_attributes=True)` reading `chunk.concept.trust_tier`, `chunk.concept.status`, `chunk.concept.is_stale`.

```python
# rag_sdk/reranking/passage_prompts.py
def passage_lines(chunks: Sequence[RetrievedChunk], *, max_passage_characters: int, include_evidence_attributes: bool) -> str: ...
```

Provider reranker (`rag_sdk/integrations/litellm/reranker.py`):
- `LiteLLMReranker(*, call_arguments, display_model_name, max_attempts, tracing=None)`, `name = RerankerName.PROVIDER`.
- `_score`: `litellm.rerank(..., top_n=len(request.chunks))` so every passage gets a score; `translated_litellm_errors(request_error_type=RerankingFailedError, authentication_error_type=RerankingAuthenticationError)`; judgments `{request.chunks[index].chunk_id: PassageJudgment(score=unit_interval(relevance_score))}`. `_relevance_score(rerank_result: dict[str, object])` keeps parsing the SDK dict (boundary).

Cross-encoder (`rag_sdk/integrations/sentence_transformers/cross_encoder_reranker.py`):
- `CrossEncoderReranker(*, model_name: str, tracing=None)`, `name = RerankerName.CROSS_ENCODER`, lazy model via `LazyLoadedModel`.
- Normalization: construct `CrossEncoder(model_name, local_files_only=True, activation_fn=torch.nn.Sigmoid())` so `predict` returns probabilities in `[0, 1]`. Verify the `activation_fn` constructor argument in the installed `sentence-transformers` (≥6.1) with `uv run python -c "import inspect, sentence_transformers as s; print(inspect.signature(s.CrossEncoder.__init__))"`. If the argument is named differently, use the installed name; if absent, apply the logistic function `1 / (1 + exp(-logit))` in `_score`. Wrap the result with `unit_interval` regardless.
- `(RuntimeError, ValueError)` from `predict` → `RerankingFailedError`; `OSError` on load → `ModelUnavailableError(model_name=...)` (propagates, not a fallback: a missing local model is configuration).

## Dependencies

- Modules 02, 03 (`LanguageModel`, `ChatMessage`, `CompletionRequest`, `parse_json_array`), 05 (`RetrievedChunk`, `ChunkSignals`).

## Integration Notes

- Strategies consume `RerankResult.chunks` (selected), `RerankResult.candidates` (scored pool, for trace payloads), `RerankResult.status`/`error` (trace detail `{"status": ..., "error": ...}`), and `RerankResult.usage` (added to the run's token usage — LLM reranker tokens were previously invisible in `RAGResult.token_usage`).
- `rag_server/application/providers/factory.py` builds `LLMListwiseReranker(language_model=<traced chat model>, tracing=tracing)` for the fallback role and `EvidenceJudgeReranker(judge_language_model=..., tracing=tracing)` instead of `composition.py:258` constructing it directly.
