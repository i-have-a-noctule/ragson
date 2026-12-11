# Answer approaches in the SDK (CER-91)

| | |
|---|---|
| **What changes** | Every answer prompt takes an approach text between its role line and its fixed rules. Three built-in approaches ship. |
| **Who notices** | Nobody yet (internal). The default "Direct" keeps today's prompts and versions. |
| **Files** | 1 new · 12 edited · 0 deleted |
| **Depends on** | [Search tool delivery](../06-search-tool-delivery/spec.md) (its two prompts take the approach too) |

## Today → Proposed

**Today.** Each answer prompt is a fixed instruction: a role line, its mechanics and `ANSWER_CONTRACT`. Generators hold the prompt as a class variable.

**Proposed.** An answer prompt is `role line + approach + mechanics + ANSWER_CONTRACT`. The approach comes from `RAGQuery.answer_approach`. An empty approach renders the exact text of today.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/answering/approaches.py` | `NEW` | `+70` | `AnswerApproachName`, `BUILT_IN_APPROACHES`, `AnswerApproach`, `instruction_with_approach`. |
| `packages/rag-sdk/src/rag_sdk/answering/prompts.py` | `EDIT` | `+16 −8` | Split each instruction into role, mechanics and contract; constructor takes `approach_text`. |
| `packages/rag-sdk/src/rag_sdk/answering/generators/single_prompt.py` | `EDIT` | `+6 −2` | Instance prompt from `approach_text`. |
| `packages/rag-sdk/src/rag_sdk/answering/generators/cite_first.py` | `EDIT` | `~+3 −1` | Same. |
| `packages/rag-sdk/src/rag_sdk/answering/base.py` | `EDIT` | `~+3` | `approach_text` keyword argument. |
| `packages/rag-sdk/src/rag_sdk/answering/factory.py` | `EDIT` | `~+3 −1` | Pass `approach_text`. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/agentic_prompts.py` | `EDIT` | `~+12 −6` | Navigation and forced prompts take `approach_text`. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/agentic.py` | `EDIT` | `~+4 −2` | Build the prompts with the approach. |
| `packages/rag-sdk/src/rag_sdk/strategies/search_tool_answering.py` | `EDIT` | `~+3` | Same for the search tool prompts. |
| `packages/rag-sdk/src/rag_sdk/strategies/schemas.py` | `EDIT` | `+1` | `RAGQuery.answer_approach: AnswerApproach \| None = None`. |
| `apps/server/src/rag_server/application/strategies/builders/parts.py` | `EDIT` | `~+4 −1` | `answer_generator(parameters, approach_text)`. |
| `apps/server/src/rag_server/application/strategies/builders/*.py` | `EDIT` | `~+1 each` | Read `query.answer_approach`. |
| `apps/server/src/rag_server/application/jobs/service.py` | `EDIT` | `~+1` | `_contender_query` passes `contender.answer_approach`. |

## Steps

### Unit 12 — `feat(answering): render answer prompts with an approach`

- [ ] **1. Add the approaches.** Write the three built-in texts below. `AnswerApproach` holds `source`, `approach_id`, `name` and `text` (at most 4,000 characters).
    - *Done when* `BUILT_IN_APPROACHES` has three entries and Direct has an empty text.
- [ ] **2. Split the instructions.** Each prompt class keeps `role_line` and `mechanics` as class variables. `_instruction` joins role, approach, mechanics and `ANSWER_CONTRACT`.
    - *Done when* a test asserts that the Direct rendering of every answer prompt equals today's text, so `version()` does not change.
- [ ] **3. Pass the approach to every answer prompt.** Generators, agentic and the search tool loop build their prompts from `approach_text`.
    - *Done when* a Quote first run shows a new version for `answer.generate` in `prompt_versions`.
- [ ] **4. Thread it through the query.** Add `RAGQuery.answer_approach`. The builders pass its text, or `""`.
    - *Done when* every strategy test passes.

> [!WARNING]
> Never put a per-call value in the approach. The instruction is the cached system prefix.

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/answering/prompts.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/answering/prompts.py
+++ b/packages/rag-sdk/src/rag_sdk/answering/prompts.py
@@ -13,2 +13,3 @@
-ANSWER_INSTRUCTION = f"""You answer a question from the numbered passages in the user message.
-{ANSWER_CONTRACT}"""
+ANSWER_ROLE_LINE = "You answer a question from the numbered passages in the user message."
+ANSWER_MECHANICS = ""
+ANSWER_INSTRUCTION = instruction_with_approach(ANSWER_ROLE_LINE, "", ANSWER_MECHANICS)
@@ -56,7 +57,14 @@ class AnswerPrompt(Prompt):
 class AnswerPrompt(Prompt):
     name = PromptName.ANSWER_GENERATE
     shows_date = True
-    fixed_instruction: ClassVar[str] = ANSWER_INSTRUCTION
+    role_line: ClassVar[str] = ANSWER_ROLE_LINE
+    mechanics: ClassVar[str] = ANSWER_MECHANICS
+
+    def __init__(self, *, approach_text: str = "") -> None:
+        self._approach_text = approach_text
 
     @override
     def _instruction(self, request: FrozenModel) -> str:
-        return self.fixed_instruction
+        return instruction_with_approach(self.role_line, self._approach_text, self.mechanics)
```

### `packages/rag-sdk/src/rag_sdk/answering/approaches.py` (new)

```python
class AnswerApproachName(StrEnum):
    DIRECT = "direct"
    QUOTE_FIRST = "quote_first"
    REASON_FIRST = "reason_first"


QUOTE_FIRST_TEXT = """Before you answer, find the sentences in the evidence that answer the \
question. Copy each one word for word, with its citation. Then write the answer from those \
sentences only. If no sentence answers the question, do not copy anything."""

REASON_FIRST_TEXT = """Before you answer, decide for each piece of evidence if it applies to the \
question, and if two pieces disagree, which one is current and trusted. Do not write this \
reasoning. Write only the answer."""


def instruction_with_approach(role_line: str, approach_text: str, mechanics: str) -> str:
    parts = (role_line, approach_text.strip(), mechanics, ANSWER_CONTRACT)
    return "\n".join(part for part in parts if part)
```

> [!DECISION]
> Direct is the empty approach. Saved experiments keep their prompt versions, and a Direct contender matches an old baseline.

## Contracts

```python
class AnswerApproach(FrozenModel):
    source: Literal["built_in", "saved"]
    approach_id: str          # an AnswerApproachName value, or a saved prompt id
    name: str
    text: str = Field(default="", max_length=4000)


class BuiltInApproach(FrozenModel):
    approach_id: AnswerApproachName
    name: str                 # "Direct", "Quote first", "Reason first"
    description: str
    text: str
```
