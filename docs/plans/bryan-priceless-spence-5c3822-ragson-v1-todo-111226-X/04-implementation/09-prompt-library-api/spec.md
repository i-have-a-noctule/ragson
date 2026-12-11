# Prompt library API (CER-91)

| | |
|---|---|
| **What changes** | The server stores saved answer approaches, lists them with the built-in ones, renders the full prompts, and copies the chosen approach into each contender. |
| **Who notices** | The Prompts section and New experiment. The MCP agent through the API. |
| **Files** | 7 new · 9 edited · 0 deleted |
| **Depends on** | [Answer approaches](../08-answer-approaches/spec.md) |

## Today → Proposed

**Today.** No endpoint returns prompt text. A contender stores only prompt names and version hashes.

**Proposed.** `/prompts` lists, reads, creates, edits and deletes approaches. A contender sends `answer_approach: {source, approach_id}`. The server stores the full `AnswerApproach` copy on the contender.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/prompts/schemas.py` | `NEW` | `+50` | `SavedPrompt`, `PromptEntry`, `RenderedPrompt`, `PromptDetail`, requests. |
| `apps/server/src/rag_server/application/prompts/errors.py` | `NEW` | `+15` | `PromptNotFoundError`, `PromptNameTakenError`, `BuiltInPromptReadOnlyError`. |
| `apps/server/src/rag_server/application/prompts/service.py` | `NEW` | `+110` | `PromptLibraryService`: list, detail, create, update, delete, batch delete, `resolve(choice)`. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/prompts.py` | `NEW` | `+80` | `SqlPromptStore`. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/tables.py` | `EDIT` | `~+12` | Table `saved_prompts`. |
| `apps/server/src/rag_server/infrastructure/app_database/base.py` | `EDIT` | `~+20` | `PromptStore` ABC; `AppDatabase.prompts`. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/app_database.py` | `EDIT` | `~+3` | Build the store. |
| `apps/server/src/rag_server/api/prompts/router.py` | `NEW` | `+90` | The routes below. |
| `apps/server/src/rag_server/api/prompts/schemas.py` | `NEW` | `+30` | HTTP models. |
| `apps/server/src/rag_server/main.py` | `EDIT` | `+2` | Include the router. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+10` | Build `PromptLibraryService`. |
| `apps/server/src/rag_server/application/jobs/schemas.py` | `EDIT` | `~+6` | `ContenderRequest.answer_approach: AnswerApproachChoice \| None`; `Contender.answer_approach: AnswerApproach \| None = None`. |
| `apps/server/src/rag_server/application/jobs/contenders.py` | `EDIT` | `~+10 −1` | Resolve the choice in `_contender`; compare it in `_runs_the_same_configuration`. |
| `apps/server/src/rag_server/application/jobs/service.py` | `EDIT` | `~+4` | Pass the library to `plan_experiment_execution`. |
| `apps/server/src/rag_server/application/infrastructure/app_data.py` | `EDIT` | `~+3` | `copy_app_data` also copies saved prompts. |
| `apps/server/tests/conftest.py` | `EDIT` | `~+3` | The harness builds the in-memory store. |

## Steps

### Unit 13 — `feat(prompts): store and serve answer approaches`

- [ ] **1. Add the table and the store.** Columns: `prompt_id`, `name` (unique), `description`, `text`, `created_at`, `updated_at`. Ids start with `prm_`.
    - *Done when* the store tests pass on SQLite and PostgreSQL.
- [ ] **2. Add the service.** `list` returns the three built-ins first, then the saved ones by name. `detail` renders every answer prompt with the approach. A built-in is read-only.
    - *Done when* an edit of a built-in returns `BuiltInPromptReadOnlyError`.
- [ ] **3. Add the routes.** Map the errors to 404, 409 and 409.
    - *Done when* `POST /prompts/batch-delete` returns `{deleted, failures}`.
- [ ] **4. Copy saved prompts with the database.** Add the table to `copy_app_data`.
    - *Done when* a database switch with Copy keeps the saved prompts.

### Unit 14 — `feat(experiments): run each contender with its answer approach`

- [ ] **5. Accept and resolve the choice.** `_contender` calls `library.resolve(choice)` and stores the full copy. No choice means Direct.
    - *Done when* an experiment keeps its approach text after the saved prompt is deleted.
- [ ] **6. Compare it for the baseline.** `_runs_the_same_configuration` compares `answer_approach.text`.
    - *Done when* two contenders that differ only by approach do not match.
- [ ] **7. Regenerate the types.** Run `pnpm generate:api`.
    - *Done when* `schema.gen.ts` has the `/prompts` paths.

> [!WARNING]
> Return 422 when `approach_id` names no saved prompt. A missing approach must not fall back to Direct silently.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/jobs/contenders.py`

```diff
--- a/apps/server/src/rag_server/application/jobs/contenders.py
+++ b/apps/server/src/rag_server/application/jobs/contenders.py
@@ -38,6 +38,7 @@ def _contender(
 def _contender(
     request: ContenderRequest,
     shared_selections: ProviderSelections,
+    approaches: PromptLibraryService,
 ) -> Contender:
     return Contender(
         ...
         query_enrichment=request.query_enrichment,
+        answer_approach=approaches.resolve(request.answer_approach),
     )
@@ -143,6 +144,8 @@ def _runs_the_same_configuration(contender: Contender, candidate: Contender) -> bool:
     return (
         contender.parameters == candidate.parameters
         and contender.query_enrichment == candidate.query_enrichment
+        and approach_text_of(contender) == approach_text_of(candidate)
         and ...
     )
```

> [!DECISION]
> `resolve(None)` returns the Direct built-in. `Contender.answer_approach` stays `None` only on payloads saved before this change.

## Contracts

```text
GET    /prompts                       -> PromptList { contract: str, prompts: PromptEntry[] }
GET    /prompts/{prompt_id}           -> PromptDetail
POST   /prompts                       <- PromptWrite { name, description, text } -> PromptEntry
PUT    /prompts/{prompt_id}           <- PromptWrite                            -> PromptEntry
DELETE /prompts/{prompt_id}           -> 204
POST   /prompts/batch-delete          <- { prompt_ids } -> { deleted, failures }
```

```python
class AnswerApproachChoice(BaseModel):          # request
    model_config = ConfigDict(extra="forbid")
    source: Literal["built_in", "saved"]
    approach_id: str


class PromptEntry(BaseModel):
    prompt_id: str                               # "direct" or "prm_…"
    source: Literal["built_in", "saved"]
    name: str
    description: str
    text: str
    updated_at: datetime | None


class RenderedPrompt(BaseModel):
    prompt_name: PromptName                      # answer.generate, answer.cite_first, …
    used_by: str                                 # "Answer style: Single prompt", "Agentic"
    instruction: str                             # the full system message
    version: str


class PromptDetail(PromptEntry):
    rendered: tuple[RenderedPrompt, ...]
```
