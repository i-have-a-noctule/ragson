# SDK query enrichment family

| | |
|---|---|
| **What changes** | A new `rag_sdk.query_enrichment` family holds five enrichers, a chain that runs them in a fixed order, and their prompts. |
| **Who notices** | Nobody (internal). Later modules wire it in. |
| **Files** | 14 new · 3 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `rag_sdk.query_transformation` writes query variants for the `multi_query` architecture only. No component routes, rewrites, decomposes or expands a question.

**Proposed.** `QueryEnricher` turns one `QueryPlan` into a new `QueryPlan`. `QueryEnrichmentChain` runs the enabled enrichers in `ENRICHMENT_ORDER` and returns the final plan, one record per step and the summed usage.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/query_enrichment/__init__.py` | `NEW` | `~+0` | Empty package marker. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/schemas.py` | `NEW` | `~+120` | `EnrichmentTechnique`, `ENRICHMENT_ORDER`, `QueryPlan`, request, result, step and outcome DTOs, the settings models and `QueryEnrichmentConfig`. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/errors.py` | `NEW` | `~+30` | `QueryEnrichmentError`, `EnrichmentOutputError`, `EnrichmentUnavailableError`. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/base.py` | `NEW` | `+62 −0` | `QueryEnricher` (final `enrich`, hook `_enrich`) and `LanguageModelEnricher`. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/prompts.py` | `NEW` | `~+150` | Four `Prompt` subclasses: rewrite, decompose, expand terms, hypothetical answer. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/enrichers/__init__.py` | `NEW` | `~+0` | Empty package marker. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/enrichers/routing.py` | `NEW` | `+61 −0` | `RootFolderRouter`: one decision question per root folder. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/enrichers/rewriting.py` | `NEW` | `~+35` | `RewritingEnricher`: one rewritten query. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/enrichers/decomposition.py` | `NEW` | `~+40` | `DecompositionEnricher`: sub-questions replace the primary query. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/enrichers/expansion.py` | `NEW` | `~+45` | `ExpansionEnricher`: related terms join each query. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/enrichers/hypothetical_answer.py` | `NEW` | `~+40` | `HypotheticalAnswerEnricher`: a short answer replaces or joins each query. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/chain.py` | `NEW` | `+42 −0` | `QueryEnrichmentChain.run`. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/factory.py` | `NEW` | `~+55` | `build_query_enrichment(config, *, language_model, decision_model, tracing)`. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/catalog.py` | `NEW` | `~+60` | `enrichment_catalog(*, decision_model_available)` for the catalog endpoint. |
| `packages/rag-sdk/src/rag_sdk/core/schemas.py` | `EDIT` | `~+1 −0` | Add `"query_enrichment"` to `LatencyComponent`. |
| `packages/rag-sdk/src/rag_sdk/prompts/schemas.py` | `EDIT` | `~+4 −0` | Add four `PromptName` members `enrich.*`. |
| `.importlinter` | `EDIT` | `~+2 −0` | Add `rag_sdk.query_enrichment` to `ports-before-integrations` and `vendor-sdks-confined`. |

## Steps

### Unit 1 — `feat(query-enrichment): add the enrichment contracts and the llm enrichers`

- [ ] **1. Add the contracts.** Write `schemas.py` and `errors.py` as in Contracts. Add `"query_enrichment"` to `LatencyComponent`.
    - *Done when* `uv run pyright packages/rag-sdk` passes.
- [ ] **2. Add the base classes.** Write `base.py`. `enrich` opens the span `query_enrichment.<technique>` and measures `query_enrichment` latency. It rejects a result that changes `plan.question`.
    - *Done when* a subclass without `_enrich` fails to instantiate.
- [ ] **3. Add the prompts.** Write four prompts in `prompts.py` and four `PromptName` members. Each instruction says: keep the language of the question, keep codes, IDs and numbers verbatim, respond with JSON only.
    - *Done when* each prompt renders a `CompletionRequest` with its `prompt_name`.
- [ ] **4. Add the four LLM enrichers.** Write `rewriting.py`, `decomposition.py`, `expansion.py` and `hypothetical_answer.py` as in Changes.
    - *Done when* each enricher returns a plan with the original `question` and a non-empty `search_queries`.
- [ ] **5. Register the family in the import contracts.** Add `rag_sdk.query_enrichment` to both contracts in `.importlinter`.
    - *Done when* `uv run lint-imports` passes.

> [!WARNING]
> Do not import `rag_sdk.strategies` or `rag_sdk.retrieval` from this family. `strategies/schemas.py` imports `QueryEnrichmentConfig`, so an import back creates a cycle.

### Unit 2 — `feat(query-enrichment): add the root folder router and the chain`

- [ ] **6. Add the router.** Write `enrichers/routing.py` as in Changes. It uses `DecisionModel.decide` with one `DecisionQuestion` per available root folder.
    - *Done when* a router with probabilities `{policies: 0.9, sales: 0.2}` returns `root_folders == ("policies",)`.
- [ ] **7. Add the chain.** Write `chain.py`. It sorts the enrichers by `ENRICHMENT_ORDER` and records one `EnrichmentStep` per enricher.
    - *Done when* a chain built in reverse order runs routing first.
- [ ] **8. Add the factory and the catalog.** Write `factory.py` and `catalog.py` as in Contracts.
    - *Done when* `build_query_enrichment(QueryEnrichmentConfig())` returns `None`, and routing without a decision model raises `EnrichmentUnavailableError`.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/query_enrichment/base.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/query_enrichment/base.py
@@ -0,0 +1,62 @@
+from abc import abstractmethod
+from typing import ClassVar, final, override
+
+from rag_sdk.core.component import ModelBackedComponent
+from rag_sdk.core.latency import measure_latency
+from rag_sdk.language_models.base import LanguageModel
+from rag_sdk.query_enrichment.errors import EnrichmentOutputError
+from rag_sdk.query_enrichment.schemas import (
+    EnrichmentRequest,
+    EnrichmentResult,
+    EnrichmentTechnique,
+)
+from rag_sdk.tracing.base import TracingRuntime
+from rag_sdk.tracing.schemas import SpanRequest
+
+
+class QueryEnricher(ModelBackedComponent):
+    """Turns one query plan into the next: what to search, and where."""
+
+    family: ClassVar[str] = "query_enrichment"
+    name: ClassVar[EnrichmentTechnique]
+
+    @final
+    def enrich(self, request: EnrichmentRequest) -> EnrichmentResult:
+        span = SpanRequest(name=self.span_name(self.name), input=request.plan.question)
+        with self._tracing.span(span), measure_latency("query_enrichment"):
+            result = self._enrich(request)
+        if result.plan.question != request.plan.question:
+            raise EnrichmentOutputError(
+                technique=self.name, reason="an enricher never changes the original question"
+            )
+        return result
+
+    @abstractmethod
+    def _enrich(self, request: EnrichmentRequest) -> EnrichmentResult: ...
+
+
+class LanguageModelEnricher(QueryEnricher):
+    def __init__(
+        self,
+        *,
+        language_model: LanguageModel,
+        settings: ...,  # each subclass narrows this to its own settings model
+        tracing: TracingRuntime | None = None,
+    ) -> None:
+        super().__init__(tracing=tracing)
+        self._language_model = language_model
+        self._settings = settings
+
+    @property
+    @override
+    def model_name(self) -> str:
+        return self._language_model.model_name
+
+    def _json_output(self, completion_text: str) -> ...:
+        # Wrap parse_json_array / parse_json_string_array from language_models.json_output.
+        # A JsonOutputParseError or an empty value becomes EnrichmentOutputError, so the run fails.
+        ...
+
+    @abstractmethod
+    @override
+    def _enrich(self, request: EnrichmentRequest) -> EnrichmentResult: ...
```

> [!DECISION]
> Each subclass of `LanguageModelEnricher` declares its own keyword-only `settings` type. Do not use a generic base: pyright strict reads a narrowed `__init__` more clearly.

### `packages/rag-sdk/src/rag_sdk/query_enrichment/enrichers/routing.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/query_enrichment/enrichers/routing.py
@@ -0,0 +1,61 @@
+from typing import ClassVar, override
+
+from rag_sdk.decisions.base import DecisionModel
+from rag_sdk.decisions.schemas import DecisionQuestion, DecisionRequest
+from rag_sdk.query_enrichment.base import QueryEnricher
+from rag_sdk.query_enrichment.schemas import (
+    EnrichmentRequest,
+    EnrichmentResult,
+    EnrichmentTechnique,
+    RoutingSettings,
+)
+from rag_sdk.tracing.base import TracingRuntime
+
+FOLDER_QUESTION_PREFIX = "folder:"
+
+
+def folder_question(root_folder: str) -> DecisionQuestion:
+    return DecisionQuestion(
+        question_id=f"{FOLDER_QUESTION_PREFIX}{root_folder}",
+        instructions=(
+            f"Does answering the question need documents from the folder '{root_folder}'?"
+        ),
+        criteria={
+            "yes": f"The answer is likely written in documents under '{root_folder}'.",
+            "no": f"Documents under '{root_folder}' are about other topics.",
+        },
+    )
+
+
+class RootFolderRouter(QueryEnricher):
+    name: ClassVar[EnrichmentTechnique] = EnrichmentTechnique.ROUTING
+
+    def __init__(
+        self,
+        *,
+        decision_model: DecisionModel,
+        settings: RoutingSettings,
+        tracing: TracingRuntime | None = None,
+    ) -> None:
+        super().__init__(tracing=tracing)
+        self._decision_model = decision_model
+        self._settings = settings
+
+    @property
+    @override
+    def model_name(self) -> str:
+        return self._decision_model.model_name
+
+    @override
+    def _enrich(self, request: EnrichmentRequest) -> EnrichmentResult:
+        if not request.available_root_folders:
+            return EnrichmentResult(plan=request.plan)
+        decision = self._decision_model.decide(
+            DecisionRequest(
+                context={"question": request.plan.question},
+                questions=tuple(map(folder_question, request.available_root_folders)),
+            )
+        )
+        chosen = chosen_folders(decision.probabilities, self._settings)
+        routed_plan = request.plan.model_copy(update={"root_folders": chosen})
+        return EnrichmentResult(plan=routed_plan, usage=decision.usage)
```

`chosen_folders(probabilities, settings)` is a pure helper in the same file:
1. Keep the folders with a probability at or above `settings.minimum_probability`.
2. Sort them by probability, highest first, then by name.
3. Return the first `settings.maximum_folders` names as a tuple. An empty tuple means "search the whole index".

> [!WARNING]
> Keep `DecisionIncompleteError` as it is. The base `DecisionModel.decide` raises it when a folder has no probability, and the run fails, which is the chosen failure rule.

### `packages/rag-sdk/src/rag_sdk/query_enrichment/chain.py` (new)

```diff
--- /dev/null
+++ b/packages/rag-sdk/src/rag_sdk/query_enrichment/chain.py
@@ -0,0 +1,42 @@
+from collections.abc import Sequence
+from time import perf_counter
+
+from rag_sdk.core.schemas import ModelUsage
+from rag_sdk.query_enrichment.base import QueryEnricher
+from rag_sdk.query_enrichment.schemas import (
+    ENRICHMENT_ORDER,
+    EnrichmentOutcome,
+    EnrichmentRequest,
+    EnrichmentStep,
+    QueryPlan,
+)
+
+MILLISECONDS_PER_SECOND = 1000
+
+
+class QueryEnrichmentChain:
+    """Runs the enabled enrichers in ENRICHMENT_ORDER; each one reads the plan of the one before."""
+
+    def __init__(self, *, enrichers: Sequence[QueryEnricher]) -> None:
+        self._enrichers = sorted(enrichers, key=lambda enricher: ENRICHMENT_ORDER.index(enricher.name))
+
+    @property
+    def techniques(self) -> tuple[str, ...]:
+        return tuple(enricher.name.value for enricher in self._enrichers)
+
+    def run(self, *, question: str, available_root_folders: tuple[str, ...]) -> EnrichmentOutcome:
+        plan = QueryPlan(question=question, search_queries=(question,))
+        steps: list[EnrichmentStep] = []
+        usage = ModelUsage()
+        for enricher in self._enrichers:
+            started_at = perf_counter()
+            result = enricher.enrich(
+                EnrichmentRequest(plan=plan, available_root_folders=available_root_folders)
+            )
+            plan = result.plan
+            usage = usage.plus(result.usage)
+            steps.append(
+                EnrichmentStep.after(enricher.name, plan, usage=result.usage,
+                                     latency_ms=(perf_counter() - started_at) * MILLISECONDS_PER_SECOND)
+            )
+        return EnrichmentOutcome(plan=plan, steps=tuple(steps), usage=usage)
```

### LLM enrichers (new)

Each enricher renders its prompt, calls `self._language_model.complete(prompt.completion_request(...))`, parses JSON with `_json_output`, and returns `EnrichmentResult(plan=..., usage=completion.usage)`.

| Enricher | Prompt input | JSON output | New `search_queries` |
|---|---|---|---|
| `RewritingEnricher` | `search_queries[0]` | `{"query": str}` | `(rewritten,)`, plus the old primary when `keep_original_query` |
| `DecompositionEnricher` | `search_queries[0]`, `maximum_sub_questions` | `["sub", ...]`, 1 to max | `(*sub_questions, *search_queries[1:])` |
| `ExpansionEnricher` | every query, `maximum_terms` | `{"<query>": ["term", ...]}` | `f"{query} {' '.join(terms)}"` for each query |
| `HypotheticalAnswerEnricher` | every query | `["answer", ...]`, one per query | the answers, plus the old queries when `keep_original_query` |

> [!DECISION]
> Expansion and hypothetical answer send all queries in one call. A decomposed question then costs one call, not one call per sub-question.

> [!WARNING]
> Remove duplicate search queries, case-insensitive, and keep the first. A duplicate query searches twice and doubles its weight in rank fusion.

## Contracts

```python
# packages/rag-sdk/src/rag_sdk/query_enrichment/schemas.py
class EnrichmentTechnique(StrEnum):
    ROUTING = "routing"
    REWRITING = "rewriting"
    DECOMPOSITION = "decomposition"
    EXPANSION = "expansion"
    HYPOTHETICAL_ANSWER = "hypothetical_answer"


ENRICHMENT_ORDER: tuple[EnrichmentTechnique, ...] = (
    EnrichmentTechnique.ROUTING,
    EnrichmentTechnique.REWRITING,
    EnrichmentTechnique.DECOMPOSITION,
    EnrichmentTechnique.EXPANSION,
    EnrichmentTechnique.HYPOTHETICAL_ANSWER,
)
LANGUAGE_MODEL_TECHNIQUES = frozenset(ENRICHMENT_ORDER) - {EnrichmentTechnique.ROUTING}


class QueryPlan(FrozenModel):
    question: str = Field(min_length=1)                       # the original question, never changed
    search_queries: tuple[str, ...] = Field(min_length=1)
    root_folders: tuple[str, ...] = ()                        # empty: search the whole index


class EnrichmentRequest(FrozenModel):
    plan: QueryPlan
    available_root_folders: tuple[str, ...] = ()


class EnrichmentResult(FrozenModel):
    plan: QueryPlan
    usage: ModelUsage = ModelUsage()


class EnrichmentStep(FrozenModel):
    technique: EnrichmentTechnique
    search_queries: tuple[str, ...]
    root_folders: tuple[str, ...]
    usage: ModelUsage
    latency_ms: float = Field(ge=0)

    @classmethod
    def after(cls, technique, plan, *, usage, latency_ms) -> Self: ...


class EnrichmentOutcome(FrozenModel):
    plan: QueryPlan
    steps: tuple[EnrichmentStep, ...]
    usage: ModelUsage


# Settings: each field uses Field(title=..., description=..., ge/le, json_schema_extra=parameter_guidance(...))
class RoutingSettings(FrozenModel):
    minimum_probability: float = Field(default=0.5, ge=0.05, le=0.95)
    maximum_folders: int = Field(default=2, ge=1, le=10)

class RewritingSettings(FrozenModel):
    keep_original_query: bool = False

class DecompositionSettings(FrozenModel):
    maximum_sub_questions: int = Field(default=3, ge=2, le=6)

class ExpansionSettings(FrozenModel):
    maximum_terms: int = Field(default=4, ge=1, le=10)

class HypotheticalAnswerSettings(FrozenModel):
    keep_original_query: bool = True


class QueryEnrichmentConfig(FrozenModel):
    """A technique is on when its settings are present."""
    routing: RoutingSettings | None = None
    rewriting: RewritingSettings | None = None
    decomposition: DecompositionSettings | None = None
    expansion: ExpansionSettings | None = None
    hypothetical_answer: HypotheticalAnswerSettings | None = None

    @property
    def techniques(self) -> tuple[EnrichmentTechnique, ...]: ...   # enabled, in ENRICHMENT_ORDER

    @property
    def uses_language_model(self) -> bool: ...


ENRICHMENT_SETTINGS_MODELS: Mapping[EnrichmentTechnique, type[FrozenModel]]


# packages/rag-sdk/src/rag_sdk/query_enrichment/errors.py
class QueryEnrichmentError(RagSdkError): ...

class EnrichmentOutputError(QueryEnrichmentError):
    def __init__(self, *, technique: EnrichmentTechnique, reason: str) -> None: ...

class EnrichmentUnavailableError(QueryEnrichmentError):
    def __init__(self, *, technique: EnrichmentTechnique, reason: str) -> None: ...


# packages/rag-sdk/src/rag_sdk/query_enrichment/factory.py
def build_query_enrichment(
    config: QueryEnrichmentConfig,
    *,
    language_model: LanguageModel,
    decision_model: DecisionModel | None,
    tracing: TracingRuntime | None = None,
) -> QueryEnrichmentChain | None: ...   # None when no technique is on


# packages/rag-sdk/src/rag_sdk/query_enrichment/catalog.py
class EnrichmentTechniqueCatalog(FrozenModel):
    technique: EnrichmentTechnique
    label: str
    description: str
    model_role: Literal["enrichment_llm", "decision"]
    parameters: list[ParameterSpec]           # describe_parameters(ENRICHMENT_SETTINGS_MODELS[...])
    available: bool
    unavailable_reason: str | None = None

def enrichment_catalog(*, decision_model_available: bool) -> list[EnrichmentTechniqueCatalog]: ...


# packages/rag-sdk/src/rag_sdk/prompts/schemas.py (new PromptName members)
ENRICH_REWRITE = "enrich.rewrite"
ENRICH_DECOMPOSE = "enrich.decompose"
ENRICH_EXPAND = "enrich.expand"
ENRICH_HYPOTHETICAL_ANSWER = "enrich.hypothetical_answer"
```
