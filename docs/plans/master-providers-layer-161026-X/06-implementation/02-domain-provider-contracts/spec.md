# Domain Provider Contracts Implementation

## Overview

Add the pure types that the request models, strategies and results need: capabilities, roles, selections and provenance. Also add the `DecisionModel` port and the cost fields on usage.

## Files to Modify/Create

- `domain/providers/__init__.py` (new): empty.
- `domain/providers/schemas.py` (new): `ProviderCapability`, `ProviderRole`, `ROLE_CAPABILITY`, `ProviderSelection`, `ProviderSelections`, `RoleProvenance`. The exact fields are in `03-design.md`.
- `domain/providers/errors.py` (new): `MissingProviderRoleError(ValueError)` with attribute `role: ProviderRole`.
- `domain/core/schemas.py`:
  - delete `EmbeddingOption` (lines 42-45);
  - add `TokenUsage.cost_usd: float | None = None`;
  - add `RAGResult.providers_used: list[RoleProvenance]`.
- `infrastructure/llm/schemas.py`: add `LLMUsage.cost_usd`, `DecisionQuestion` and `DecisionResult`.
- `infrastructure/llm/base.py`: add the `DecisionModel` Protocol.
- `infrastructure/llm/errors.py`:
  - add `RerankRequestError(RuntimeError)`, `DecisionRequestError(RuntimeError)` and `ProviderAuthenticationError(LLMRequestError)`;
  - delete `UnknownEmbeddingError` once module 09 removes the registry;
  - keep `MissingApiKeyError`, since credential building raises it.
- `domain/evaluation/correctness_judge.py` (new): `DecisionCorrectnessJudge`, which implements the `CorrectnessJudge` Protocol over a `DecisionModel`.
- `domain/evaluation/schemas.py`: delete `JevNoulAnswer` and `JevResponse` (lines 50-60).

## Implementation Guidelines

### Role → capability map
```python
ROLE_CAPABILITY: dict[ProviderRole, ProviderCapability] = {
    ProviderRole.LLM: ProviderCapability.LLM,
    ProviderRole.JUDGE_LLM: ProviderCapability.LLM,
    ProviderRole.EMBEDDING: ProviderCapability.EMBEDDING,
    ProviderRole.DECISION: ProviderCapability.DECISION,
    ProviderRole.RERANK: ProviderCapability.RERANK,
}
```

### TokenUsage cost summing
Find where `TokenUsage` is accumulated (`RunTrace.token_usage` in `domain/strategies/base.py`, through `record_usage` or similar; grep for `llm_calls +`). Add the cost under this rule:
```python
def add_cost(total: float | None, addition: float | None, *, first: bool) -> float | None:
    # start at 0.0 when first; any unknown (None) contribution makes the total unknown
```
Keep it simple: cost stays `None` as soon as any call reports `None`, so a partial cost is never shown as if it were the full cost.

### DecisionCorrectnessJudge (orientative)
Move the constants from `infrastructure/model_clients/jev_correctness_judge.py:9-20` (`CORRECTNESS_QUESTION_ID`, `CORRECTNESS_INSTRUCTIONS`, `CORRECTNESS_CRITERIA`) unchanged.
```python
class DecisionCorrectnessJudge:
    def __init__(self, decision_model: DecisionModel) -> None:
        self._decision_model = decision_model

    def probability_correct(self, question: str, expected_answer: str, answer: str) -> float:
        try:
            result = self._decision_model.decide(
                state={"question": question, "expected_answer": expected_answer, "answer": answer},
                questions={
                    CORRECTNESS_QUESTION_ID: DecisionQuestion(
                        instructions=CORRECTNESS_INSTRUCTIONS, criteria=CORRECTNESS_CRITERIA
                    )
                },
            )
        except DecisionRequestError as error:
            raise CorrectnessJudgeError(str(error)) from error
        if CORRECTNESS_QUESTION_ID not in result.probabilities:
            raise CorrectnessJudgeError("decision response missing correctness answer")
        return result.probabilities[CORRECTNESS_QUESTION_ID]
```
`domain/evaluation/service.py:141-152` already catches `CorrectnessJudgeError`. Do not change it.

## Dependencies

Module 01 (no code dependency, only ordering).

## Integration Notes

- `ProviderSelections` is embedded in `RAGQuery`, `BatchRequest` and `EvaluationRequest` (module 09). `ProviderSelection` is embedded in the ingest, index and preview requests.
- `RoleProvenance.provider_type` is a plain `str`, so the domain does not import `infrastructure.providers.catalog`.
- Deleting `EmbeddingOption` breaks these imports, which module 09 fixes:
  - `infrastructure/llm/registry.py`, deleted;
  - `api/*/dependencies.py`;
  - `domain/strategies/schemas.py`;
  - `application/jobs/schemas.py`;
  - `application/indexes/schemas.py`;
  - `application/ingestion/schemas.py`;
  - `api/knowledge_bases/schemas.py`;
  - `composition.py`;
  - `infrastructure/tracing/attributes.py`.

  Run `grep -rn EmbeddingOption --include=*.py .` to confirm the list.
