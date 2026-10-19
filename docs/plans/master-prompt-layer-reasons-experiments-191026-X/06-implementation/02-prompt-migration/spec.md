# Prompt Migration Implementation

## Overview

Migrate the six prompt sites to `Prompt` subclasses co-located with their consumers, keeping instruction text byte-identical and output parsing untouched.

## Files to Modify/Create

- `packages/rag-sdk/src/rag_sdk/reranking/prompts.py` (new) — `LLMListwiseRerankPrompt`, `EvidenceJudgePrompt` + request DTOs (stays in `reranking/` because both rerankers share `passage_prompts.py` rendering)
- `packages/rag-sdk/src/rag_sdk/reranking/rerankers/llm_listwise.py` — delete `RERANK_SYSTEM_PROMPT`, use prompt instance, set `prompt_name`
- `packages/rag-sdk/src/rag_sdk/reranking/rerankers/evidence_judge.py` — delete `EVIDENCE_JUDGE_SYSTEM_PROMPT`, same wiring
- `packages/rag-sdk/src/rag_sdk/strategies/prompts.py` (new) — `AnswerPrompt` + request DTO
- `packages/rag-sdk/src/rag_sdk/strategies/answer_generator.py` — delete `ANSWER_SYSTEM_PROMPT`/`answer_prompt()`, use prompt
- `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/agentic_prompts.py` (new) — `AgentNavigationPrompt`, `AgentNavigationWithoutGraphPrompt`, `ForcedAnswerPrompt` (shared `ConversationRequest` DTO)
- `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/agentic.py` — delete the three constants; loop uses prompt instances
- `packages/rag-sdk/src/rag_sdk/retrieval/prompts.py` (new) — `QueryVariantsPrompt` + request DTO
- `packages/rag-sdk/src/rag_sdk/retrieval/retrievers/query_expansion.py` — delete `VARIANTS_SYSTEM_PROMPT`/`build_variants_prompt()`

## Implementation Guidelines

Pattern per site (showing rerank as the exemplar; all sites identical in shape):

```python
# reranking/prompts.py
class PassagePromptRequest(FrozenModel):
    query: str
    passages: tuple[PassageForPrompt, ...]


class PassageForPrompt(FrozenModel):
    passage_number: int
    chunk_id: str
    concept_path: str
    text: str
    trust_tier: str | None = None
    status: str | None = None
    is_stale: bool | None = None


class LLMListwiseRerankPrompt(Prompt):
    name = PromptName.RERANK_LLM_LISTWISE

    @override
    def _render(self, request: PassagePromptRequest) -> str:
        passages = render_passages(request.passages, include_evidence_attributes=False)
        return f"{RERANK_INSTRUCTION}\n\n{passages}"
```

- `RERANK_INSTRUCTION` = today's `RERANK_SYSTEM_PROMPT` text verbatim (file-local constant in `prompts.py`).
- `render_passages` = today's `passage_lines` + `query_and_passages_prompt` from `reranking/passage_prompts.py`, refactored to consume `PassageForPrompt` (the clipping constant `MAXIMUM_PASSAGE_CHARACTERS` moves with it). `passage_prompts.py` is deleted; its two functions fold into `prompts.py`.
- `EvidenceJudgePrompt` sets `name = PromptName.RERANK_EVIDENCE_JUDGE`, renders with `include_evidence_attributes=True` (today's ` trust=… status=… stale=…` suffixes).

Call-site change (llm_listwise `_score`, evidence_judge `_score`):

```python
completion = self._language_model.complete(
    CompletionRequest(
        messages=(ChatMessage.user(self._prompt.generate(request)),),
        prompt_name=self._prompt.name.value,
    )
)
```

Message collapse: today's `system=..., user=...` pair becomes ONE user message holding `generate()`'s full text. Parsing below the call stays byte-for-byte identical (`parse_json_array`, `TypeAdapter(list[PassageScore])` etc.).

Per-site specifics:

- **AnswerGenerator**: `AnswerPromptRequest(question, passages: tuple[AnswerPassage, ...])`; render = today's system text + `"\n\n"` + today's `answer_prompt()` body (numbered passages with trust/status, `MAX_ANSWER_PASSAGE_CHARACTERS` clipping). `name = PromptName.ANSWER_GENERATE`.
- **Agentic**: three prompts over one `ConversationRequest(question, messages: tuple[ChatMessage, ...])` — navigation prompts render instruction + `"\n\n"` + question (tool results are already conversation messages and are NOT re-rendered); `ForcedAnswerPrompt` renders its instruction + the gathered conversation transcripts. Loop in `_execute`/`_run_agent_loop`/`_force_final_answer` picks the prompt instance by `self._graph_store is not None` and passes `prompt_name` on every `complete`.
- **QueryVariants**: `QueryVariantsRequest(query, variant_count)`; render = today's system text + `"\n\nQuestion: {query}\n\nGenerate {variant_count} alternative search queries."`; `name = PromptName.RETRIEVE_QUERY_VARIANTS`. The `query_expansion_fallback_applied` log-and-empty-variants behavior stays.

All prompts are instantiated once per consumer component (`self._prompt = LLMListwiseRerankPrompt()` in `__init__`) — stateless singletons.

## Dependencies

`rag_sdk.prompts.base.Prompt`, `rag_sdk.prompts.schemas.PromptName` (module 01). No output-model changes anywhere.

## Integration Notes

- Instruction text must be byte-identical to today's constants — the only wording changes are the join (single message instead of system+user pair) and the automatic `Today's date: …` line that `generate()` prepends to every prompt (module 01).
- `FakeLanguageModel._scripted_content` in `tests/conftest.py` dispatches on system-prompt markers — update its dispatch to the rendered single-message markers (it matches content substrings; keep the same distinctive substrings in instruction constants).
- Tool specs (`agentic_toolbox.py`) and the decision-judge payload are untouched.
