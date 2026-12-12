# Server: evaluator library

| | |
|---|---|
| **What changes** | The server stores saved evaluators, lists them with the built-in ones and runs a paid trial of an evaluator. |
| **Who notices** | The web console and the MCP server, through `/evaluators`. |
| **Files** | 8 new · 6 edited · 0 deleted |
| **Depends on** | [SDK: custom evaluators](../01-sdk-custom-evaluators/spec.md) |

## Today → Proposed

**Today.** The server has no evaluator record. The only saved user text is the answer approach of the Prompts feature.

**Proposed.** A `saved_evaluators` table and an `EvaluatorLibraryService` copy the Prompts pattern. `/evaluators` lists, creates, edits and deletes evaluators. `POST /evaluators/trial` scores sample answers or one real answer with the decision model of the Models screen.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/application/evaluators/schemas.py` | `NEW` | `+67` | `EvaluatorWrite`, `EvaluatorEntry`, `EvaluatorList`, `EvaluatorChoice`, `StoredEvaluator`, trial DTOs. |
| `apps/server/src/rag_server/application/evaluators/errors.py` | `NEW` | `~+40` | Not found, name taken, built-in read-only, unknown choice, no decision model. |
| `apps/server/src/rag_server/application/evaluators/service.py` | `NEW` | `~+150` | `EvaluatorLibraryService`: list, detail, create, update, delete, resolve. |
| `apps/server/src/rag_server/application/evaluators/trial.py` | `NEW` | `~+90` | `EvaluatorTrialService`: runs one evaluator on samples or on one stored answer. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/tables.py` | `EDIT` | `+13 −0` | Adds the `SAVED_EVALUATORS` table. |
| `apps/server/src/rag_server/infrastructure/app_database/schemas.py` | `EDIT` | `~+10 −0` | Adds `SavedEvaluatorRecord`. |
| `apps/server/src/rag_server/infrastructure/app_database/base.py` | `EDIT` | `~+45 −0` | Adds the `EvaluatorStore` ABC and `AppDatabase.evaluators`. |
| `apps/server/src/rag_server/infrastructure/app_database/errors.py` | `EDIT` | `~+4 −0` | Adds `SavedEvaluatorNameTakenError`. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/evaluators.py` | `NEW` | `~+80` | `SqlEvaluatorStore`. |
| `apps/server/src/rag_server/infrastructure/app_database/sql/app_database.py` | `EDIT` | `~+6 −0` | Builds the store and exposes the property. |
| `apps/server/src/rag_server/api/evaluators/router.py` | `NEW` | `~+120` | The `/evaluators` routes and the error mapping. |
| `apps/server/src/rag_server/api/evaluators/schemas.py` | `NEW` | `~+8` | `EvaluatorBatchDeleteRequest`. |
| `apps/server/src/rag_server/api/evaluators/dependencies.py` | `NEW` | `~+30` | `get_evaluator_library`, `get_evaluator_trial`. |
| `apps/server/src/rag_server/main.py` | `EDIT` | `~+2 −0` | Adds the router to `CONSOLE_ROUTERS`. |

## Steps

### Unit 4 — `feat(evaluators): store saved evaluators`

- [ ] **1. Add the table.** Add `SAVED_EVALUATORS` to `tables.py`, with a unique `name`. `METADATA.create_all` creates it on boot, so add no migration.
    - *Done when* a boot on an existing SQLite database creates `saved_evaluators`.
- [ ] **2. Add the record and the error.** Add `SavedEvaluatorRecord` and `SavedEvaluatorNameTakenError(AppDatabaseError, ValueError)`.
    - *Done when* `pyright` passes on the server.
- [ ] **3. Add the store.** Add `EvaluatorStore` to `base.py` with final `save`, `find`, `find_by_name`, `list_all` and `delete`, each wrapped by `_operation_errors_wrapped`. Implement `SqlEvaluatorStore` as a copy of `SqlPromptStore`.
    - *Done when* `app_database.evaluators.save(record)` then `find(record.evaluator_id)` returns the record on SQLite and PostgreSQL.

### Unit 5 — `feat(evaluators): add the evaluator library api`

- [ ] **4. Add the application schemas and errors.** Create `application/evaluators/schemas.py` and `errors.py`. `EvaluatorWrite` rejects an unknown placeholder with the names of the valid ones.
    - *Done when* `EvaluatorWrite(instruction="{{questoin}}", ...)` raises a validation error that lists `question`.
- [ ] **5. Add the service.** Create `EvaluatorLibraryService`. `list` returns the built-ins first, then the saved ones, plus the variable list. `resolve(choices)` returns one `StoredEvaluator` per choice, with its version.
    - *Done when* `resolve([EvaluatorChoice(source="built_in", evaluator_id="concise")])` returns a copy with a 12-character version.
- [ ] **6. Add the router.** Create `/evaluators` with `GET ""`, `POST ""`, `POST /batch-delete`, `GET /{id}`, `PUT /{id}` and `DELETE /{id}`. Log `evaluator_created`, `evaluator_updated`, `evaluator_deleted` and `evaluators_batch_deleted`. Register it in `CONSOLE_ROUTERS`.
    - *Done when* `GET /api/evaluators` returns the four built-ins for an admin and 401 without a session.

> [!WARNING]
> Compare a new name with the built-in names too, case-insensitively. A saved "Concise" next to the built-in "Concise" makes the scoreboard ambiguous.

### Unit 6 — `feat(evaluators): try an evaluator on samples or a real answer`

- [ ] **7. Add the trial service.** Create `EvaluatorTrialService`. It builds a `DecisionCustomEvaluator` from the `decision` role default. For `samples` it scores `EVALUATOR_SAMPLES`. For `answer` it loads the experiment, the case and the run, and scores that answer.
    - *Done when* a trial with a fake decision model returns two results and a summed cost.
- [ ] **8. Add the route.** Add `POST /evaluators/trial`. Map "no decision model" to 422, and an unknown experiment, case or contender to 404.
    - *Done when* a trial on an experiment run with no stored answer returns 422 with the reason.
- [ ] **9. Regenerate the wire types.** Run `pnpm generate:api`.
    - *Done when* `make check-api-contract` passes.

> [!WARNING]
> Never log the instruction or the answer text in the trial events. Log only ids, the score and the cost.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/server/src/rag_server/application/evaluators/schemas.py` (new)

```diff
--- /dev/null
+++ b/apps/server/src/rag_server/application/evaluators/schemas.py
@@ -0,0 +1,67 @@
+from datetime import datetime
+from typing import Annotated, Literal
+
+from pydantic import BaseModel, ConfigDict, StringConstraints, field_validator
+from rag_sdk.evaluation.evaluator_prompts import EVALUATOR_VARIABLE_NAMES, unknown_placeholders
+
+MAXIMUM_EVALUATOR_INSTRUCTION_CHARACTERS = 4_000
+MAXIMUM_CRITERION_CHARACTERS = 500
+
+EvaluatorSource = Literal["built_in", "saved"]
+EvaluatorName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
+Criterion = Annotated[
+    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAXIMUM_CRITERION_CHARACTERS)
+]
+
+
+class EvaluatorWrite(BaseModel):
+    model_config = ConfigDict(extra="forbid")
+
+    name: EvaluatorName
+    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""
+    instruction: Annotated[
+        str,
+        StringConstraints(
+            strip_whitespace=True, min_length=1, max_length=MAXIMUM_EVALUATOR_INSTRUCTION_CHARACTERS
+        ),
+    ]
+    pass_criterion: Criterion
+    fail_criterion: Criterion
+
+    @field_validator("instruction")
+    @classmethod
+    def placeholders_are_known(cls, instruction: str) -> str:
+        unknown = unknown_placeholders(instruction)
+        if unknown:
+            known = ", ".join(sorted(EVALUATOR_VARIABLE_NAMES))
+            raise ValueError(f"unknown placeholders {sorted(unknown)}; use one of {known}")
+        return instruction
+
+
+class EvaluatorEntry(BaseModel):
+    evaluator_id: str
+    source: EvaluatorSource
+    name: str
+    description: str
+    instruction: str
+    pass_criterion: str
+    fail_criterion: str
+    version: str
+    updated_at: datetime | None = None
+
+
+class EvaluatorVariable(BaseModel):
+    name: str
+    description: str
+
+
+class EvaluatorList(BaseModel):
+    variables: list[EvaluatorVariable]
+    evaluators: list[EvaluatorEntry]
+
+
+class EvaluatorChoice(BaseModel):
+    model_config = ConfigDict(extra="forbid")
+
+    source: EvaluatorSource
+    evaluator_id: str
```

> [!NOTE]
> `StoredEvaluator`, `EvaluatorTrialRequest` and `EvaluatorTrial` follow in the same file. Their shapes are in the Contracts section.

### `apps/server/src/rag_server/infrastructure/app_database/sql/tables.py`

```diff
--- a/apps/server/src/rag_server/infrastructure/app_database/sql/tables.py
+++ b/apps/server/src/rag_server/infrastructure/app_database/sql/tables.py
@@ -107,0 +108,13 @@ SAVED_PROMPTS
+
+SAVED_EVALUATORS = Table(
+    "saved_evaluators",
+    METADATA,
+    Column("evaluator_id", Text, primary_key=True),
+    Column("name", Text, nullable=False, unique=True),
+    Column("description", Text, nullable=False),
+    Column("instruction", Text, nullable=False),
+    Column("pass_criterion", Text, nullable=False),
+    Column("fail_criterion", Text, nullable=False),
+    Column("created_at", Text, nullable=False),
+    Column("updated_at", Text, nullable=False),
+)
```

### `apps/server/src/rag_server/application/evaluators/service.py` (new)

```python
SAVED_EVALUATOR_ID_PREFIX = "evl_"

class EvaluatorLibraryService:
    def __init__(self, *, store: EvaluatorStore) -> None: ...
    def list(self) -> EvaluatorList: ...                       # built-ins, then saved by name
    def detail(self, evaluator_id: str) -> EvaluatorEntry: ...  # EvaluatorNotFoundError
    def create(self, write: EvaluatorWrite) -> EvaluatorEntry: ...
    def update(self, evaluator_id: str, write: EvaluatorWrite) -> EvaluatorEntry: ...  # BuiltInEvaluatorReadOnlyError
    def delete(self, evaluator_id: str) -> None: ...
    def resolve(self, choices: Sequence[EvaluatorChoice]) -> tuple[StoredEvaluator, ...]: ...  # UnknownEvaluatorError
```

### `apps/server/src/rag_server/application/evaluators/trial.py` (new)

```python
class EvaluatorTrialService:
    def __init__(
        self,
        *,
        evaluator_for: Callable[[], CustomEvaluator | None],   # None = no decision model
        experiments: ExperimentStore,
    ) -> None: ...

    def trial(self, request: EvaluatorTrialRequest) -> EvaluatorTrial:
        evaluator = self._evaluator_for()
        if evaluator is None:
            raise EvaluatorTrialNeedsDecisionModelError()
        definition = definition_of(request.evaluator)          # id "trial"
        targets = self._targets(request.target)                # samples, or one stored answer
        results = tuple(self._scored(evaluator, definition, target) for target in targets)
        return EvaluatorTrial(results=results, cost_usd=summed_cost(results))
```

> [!DECISION]
> The trial runs inside the request with `run_in_threadpool`, because it makes at most two decision calls with a 30 s cap each. It needs no job.

## Contracts

```python
# application/evaluators/schemas.py
class StoredEvaluator(BaseModel):            # the copy an experiment keeps
    source: EvaluatorSource
    evaluator_id: str
    name: str
    instruction: str
    pass_criterion: str
    fail_criterion: str
    version: str
    def as_definition(self) -> CustomEvaluatorDefinition: ...

class EvaluatorTrialSamples(BaseModel):
    kind: Literal["samples"] = "samples"

class EvaluatorTrialAnswer(BaseModel):
    kind: Literal["answer"] = "answer"
    experiment_id: str
    case_id: str
    contender_id: str

class EvaluatorTrialRequest(BaseModel):
    evaluator: EvaluatorWrite
    target: Annotated[EvaluatorTrialSamples | EvaluatorTrialAnswer, Field(discriminator="kind")]

class EvaluatorTrialResult(BaseModel):
    label: str                               # "Good answer", "Bad answer" or the contender name
    question: str
    answer: str
    score: float | None
    reason: str

class EvaluatorTrial(BaseModel):
    results: list[EvaluatorTrialResult]
    cost_usd: float | None
```

| Method and path | Request | Response | Errors |
|---|---|---|---|
| `GET /evaluators` | none | `EvaluatorList` | |
| `POST /evaluators` | `EvaluatorWrite` | `EvaluatorEntry` (201) | 409 name taken, 422 unknown placeholder |
| `POST /evaluators/batch-delete` | `{evaluator_ids}` | `BatchDeleteResult` | |
| `GET /evaluators/{id}` | none | `EvaluatorEntry` | 404 |
| `PUT /evaluators/{id}` | `EvaluatorWrite` | `EvaluatorEntry` | 404, 409 built-in or name taken |
| `DELETE /evaluators/{id}` | none | 204 | 404, 409 built-in |
| `POST /evaluators/trial` | `EvaluatorTrialRequest` | `EvaluatorTrial` | 404 target, 422 no decision model or no stored answer |
