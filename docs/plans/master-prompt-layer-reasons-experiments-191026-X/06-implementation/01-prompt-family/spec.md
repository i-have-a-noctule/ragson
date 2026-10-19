# Prompt Family Implementation

## Overview

New `rag_sdk/prompts/` family: the `Prompt` ABC that all concrete prompts extend, the `PromptName` registry, and the shared `current_date` helper. Non-Component family (precedent: `TracingRuntime`).

## Files to Modify/Create

- `packages/rag-sdk/src/rag_sdk/prompts/__init__.py` (new) — empty, like all family inits
- `packages/rag-sdk/src/rag_sdk/prompts/base.py` (new) — `Prompt` ABC + `current_date`
- `packages/rag-sdk/src/rag_sdk/prompts/schemas.py` (new) — `PromptName`, `ExamplePair`
- `packages/rag-sdk/src/rag_sdk/prompts/errors.py` (new) — `PromptError`
- `packages/rag-sdk/src/rag_sdk/language_models/schemas.py` — add `prompt_name: str | None = None` to `CompletionRequest` (after `tools`)
- `packages/rag-sdk/src/rag_sdk/language_models/base.py` — in `complete()`, build generation metadata: `metadata={"component": self.name, "tools": [...], **({"prompt": request.prompt_name} if request.prompt_name else {})}`

## Implementation Guidelines

```python
# prompts/schemas.py
class PromptName(StrEnum):
    RERANK_LLM_LISTWISE = "rerank.llm_listwise"
    RERANK_EVIDENCE_JUDGE = "rerank.evidence_judge"
    ANSWER_GENERATE = "answer.generate"
    ANSWER_FORCED = "answer.forced"
    AGENTIC_NAVIGATE = "agent.navigate"
    AGENTIC_NAVIGATE_WITHOUT_GRAPH = "agent.navigate_without_graph"
    RETRIEVE_QUERY_VARIANTS = "retrieve.query_variants"


class ExamplePair(FrozenModel):
    example_input: JsonObject
    example_output: str
```

```python
# prompts/base.py
class Prompt(ABC):
    family: ClassVar[str] = "prompt"
    name: ClassVar[PromptName]
    examples: ClassVar[tuple[ExamplePair, ...]] = ()

    @final
    def generate(self, request: FrozenModel, *, now: datetime | None = None) -> str:
        dated = f"Today's date: {self.current_date(now)}.\n\n{self._render(request)}"
        if not self.examples:
            return dated
        example_lines = "\n\n".join(
            f"Example {index + 1}\nInput: {json.dumps(pair.example_input, ensure_ascii=False)}"
            f"\nOutput: {pair.example_output}"
            for index, pair in enumerate(self.examples)
        )
        return f"{dated}\n\nExamples\n{example_lines}"

    @abstractmethod
    def _render(self, request: FrozenModel) -> str: ...

    def current_date(self, now: datetime | None = None) -> str:
        moment = now if now is not None else datetime.now()
        return f"{moment.day} {calendar.month_name[moment.month]} {moment.year}"
```

```python
# prompts/errors.py
class PromptError(RagSdkError):
    pass
```

Type note: `generate`/`_render` are typed `FrozenModel` at the base; each concrete prompt narrows the parameter type in its override (pyright accepts narrowing overrides). Do NOT add generics — the user chose a simple contract.

Date injection is the point of the helper: `generate()` prepends `Today's date: 19 October 2026.` to EVERY rendered prompt — temporal grounding is uniform, no `_render` does it manually, and stale-flag weighing (evidence judge) and time-sensitive answers get today's date for free. `now` keyword makes renders deterministic in tests. `_render` implementations never call `current_date` themselves.

`current_date` uses local time (`datetime.now()` no tz), matching how a human states "today". `calendar.month_name` (not `strftime('%B')`) guarantees English month names regardless of locale.

## Dependencies

`rag_sdk.core.schemas.FrozenModel`, `rag_sdk.core.errors.RagSdkError` only. The family must not import any other family (except `language_models` does not import prompts — the dependency is the reverse: call sites import prompts).

## Integration Notes

- Add `rag_sdk.prompts` to `.importlinter` `ports-before-integrations` source_modules (module 07).
- `LanguageModel.complete` metadata change is the trace surface: Langfuse generations gain `"prompt": "<PromptName value>"`.
- No `Component` inheritance: no `tracing=` kwarg, no spans on render.
