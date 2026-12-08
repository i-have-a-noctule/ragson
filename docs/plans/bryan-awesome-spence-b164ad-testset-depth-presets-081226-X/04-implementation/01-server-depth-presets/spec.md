# Server depth presets

| | |
|---|---|
| **What changes** | The generation request takes a depth, and the agent writes the count, the query types and the personas of that depth. |
| **Who notices** | The generation agent and the API clients (the web UI). |
| **Files** | 1 new · 9 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** `POST /testsets/generations` takes `case_count` (default 30, minimum 5). Every run plans all eight query types and asks the writer for three fixed personas.

**Proposed.** The request takes `depth` (`quick`, `balanced`, `extensive`; default `balanced`). The server derives the case count, the allowed query types and the personas from `DEPTH_PROFILES`, and stores the depth on the testset.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/server/src/rag_server/infrastructure/app_database/schemas.py` | `EDIT` | `~+7` | Adds the `TestsetDepth` StrEnum and `TestsetGenerationSummary.depth`. |
| `apps/server/src/rag_server/agents/testset_generation/depth.py` | `NEW` | `~+45` | `DepthProfile` and `DEPTH_PROFILES`: count, query types, personas, styles per depth. |
| `apps/server/src/rag_server/agents/testset_generation/schemas.py` | `EDIT` | `~+5 −1` | `GenerationInput.depth` replaces `case_count`; the prompt requests get the query types, the personas and the styles. |
| `apps/server/src/rag_server/agents/testset_generation/quotas.py` | `EDIT` | `+5 −2` | `normalised_quotas` keeps only the allowed query types. |
| `apps/server/src/rag_server/agents/testset_generation/prompts.py` | `EDIT` | `+12 −7` | The planner lists only the allowed types; the writer gets the personas and the styles. |
| `apps/server/src/rag_server/agents/testset_generation/pipeline.py` | `EDIT` | `~+25 −6` | Reads the depth profile and passes it to the planner, the quotas and the writer. |
| `apps/server/src/rag_server/application/testset_generation/schemas.py` | `EDIT` | `+7 −5` | `TestsetGenerationRequest.depth` replaces `case_count`; the job records `depth`. |
| `apps/server/src/rag_server/application/testset_generation/service.py` | `EDIT` | `+10 −5` | Derives `case_count` from the depth, checks the cap, passes and saves the depth. |
| `apps/server/src/rag_server/application/testset_generation/errors.py` | `EDIT` | `~+4 −3` | `TestsetGenerationTooLargeError` names the depth. |
| `apps/server/src/rag_server/config.py` | `EDIT` | `~+1 −1` | `testset_generation_max_cases` default 60 → 80. |

## Steps

### Unit 1 — `feat(testset-generation): generate testsets by depth preset`

- [x] **1. Add the `TestsetDepth` enum.** Put it after `QueryType` in the infrastructure schemas.
    - *Done when* `TestsetDepth("extensive")` imports from `rag_server.infrastructure.app_database.schemas`.
- [x] **2. Add the depth profiles.** Create `depth.py` with `DepthProfile` and `DEPTH_PROFILES` (see Contracts).
    - *Done when* each of the three depths has a profile, and each profile holds `UNANSWERABLE`.
- [x] **3. Filter the quotas by depth.** Give `normalised_quotas` an `allowed_query_types` argument.
    - *Done when* a Quick run never plans `multi_hop`, `comparative`, `abstract` or `trust_trap`.
- [x] **4. Pass the depth to the prompts.** Add `query_types` to `TestPlanPromptRequest`, and `personas` and `styles` to `CaseWritingPromptRequest`.
    - *Done when* the rendered planner prompt lists only the allowed types, and the writer prompt names the personas of the depth.
- [x] **5. Read the depth in the pipeline.** Replace `GenerationInput.case_count` with `depth`, and pass the profile to the planner, the quotas and the writer.
    - *Done when* `generate_testset` targets `min(profile.case_count, 3 × concepts)`.
- [x] **6. Take the depth in the request.** Replace `case_count` with `depth` in `TestsetGenerationRequest`, add `depth` to the job, and derive `case_count` in `start`.
    - *Done when* `POST /testsets/generations` with `{"knowledge_base_id": …, "depth": "quick"}` returns 202 and the job shows `case_count: 10`.
- [x] **7. Raise the cap.** Set the default of `testset_generation_max_cases` to 80, and name the depth in the 422 message.
    - *Done when* Extensive starts with the default settings, and `TESTSET_GENERATION_MAX_CASES=60` returns a 422 that names "extensive".

> [!WARNING]
> Update `test_testset_generation_agent.py` and `test_testset_generation.py` in this unit. They build `GenerationInput(case_count=…)` and post `case_count`, so `make test-server` fails without the update.

### Unit 2 — `feat(testsets): record the depth of a generated testset`

- [x] **8. Store the depth on the summary.** Add `depth: TestsetDepth | None = None` to `TestsetGenerationSummary`, and set it in `_save`.
    - *Done when* `GET /testsets/{id}` of a new generated testset returns `generation.depth`, and an old testset returns `null`.

> [!NOTE]
> Old stored summaries have no `depth` key. The default `None` keeps them valid, so no migration is needed.

## Changes

> [!NOTE]
> Snippets are orientative.

### How the depth flows

```callstack [generate_testset(GenerationInput)]
 TestsetGenerationService.start(request)
-├── case_count = request.case_count
+├── case_count = DEPTH_PROFILES[request.depth].case_count
 └── generate_testset(GenerationInput)
-    ├── target = min(input.case_count, 3 × concepts)
+    ├── depth_profile = DEPTH_PROFILES[input.depth]
+    ├── target = min(depth_profile.case_count, 3 × concepts)
     ├── _planned_test_mix(profile, bundle, target)
-    │   ├── TestPlanPrompt(all eight query types)
-    │   └── normalised_quotas(plan, profile, target)
+    │   ├── TestPlanPrompt(depth_profile.query_types)          # planner sees only the allowed types
+    │   └── normalised_quotas(plan, profile, target, allowed)   # supported ∩ allowed
     └── CaseWriter.write(quotas)
-        └── CaseWritingPrompt(fixed personas)
+        └── CaseWritingPrompt(depth_profile.personas, depth_profile.styles)
```

### `apps/server/src/rag_server/agents/testset_generation/depth.py` (new)

```python
from collections.abc import Mapping

from pydantic import Field

from rag_sdk.core.schemas import FrozenModel
from rag_server.infrastructure.app_database.schemas import QueryType, TestsetDepth


class DepthProfile(FrozenModel):
    case_count: int = Field(ge=1)
    query_types: frozenset[QueryType]
    personas: tuple[str, ...] = Field(min_length=1)
    styles: tuple[str, ...] = Field(min_length=1)


CORE_QUERY_TYPES = frozenset(
    {QueryType.SINGLE_HOP_FACT, QueryType.EXACT_TERM, QueryType.PARAPHRASE, QueryType.UNANSWERABLE}
)
BALANCED_QUERY_TYPES = CORE_QUERY_TYPES | {
    QueryType.MULTI_HOP, QueryType.COMPARATIVE, QueryType.ABSTRACT
}

DEPTH_PROFILES: Mapping[TestsetDepth, DepthProfile] = {
    TestsetDepth.QUICK: DepthProfile(
        case_count=10,
        query_types=CORE_QUERY_TYPES,
        personas=("everyday user",),
        styles=("search-like",),
    ),
    TestsetDepth.BALANCED: DepthProfile(
        case_count=30,
        query_types=BALANCED_QUERY_TYPES,
        personas=("new hire", "manager", "expert"),
        styles=("search-like", "conversational"),
    ),
    TestsetDepth.EXTENSIVE: DepthProfile(
        case_count=80,
        query_types=frozenset(QueryType),
        personas=("new hire", "manager", "expert", "auditor", "customer", "non-native speaker"),
        styles=("search-like", "conversational", "terse", "with a typo", "with background context"),
    ),
}
```

> [!DECISION]
> The profiles live in the agents layer, because they drive the prompts and the quotas. The application imports `DEPTH_PROFILES` only to derive `case_count`.

### `apps/server/src/rag_server/agents/testset_generation/quotas.py`

```diff
--- a/apps/server/src/rag_server/agents/testset_generation/quotas.py
+++ b/apps/server/src/rag_server/agents/testset_generation/quotas.py
@@ -52,5 +52,8 @@ def normalised_quotas(
 def normalised_quotas(
-    plan: TestPlan, profile: KnowledgeBaseProfile, case_count: int
+    plan: TestPlan,
+    profile: KnowledgeBaseProfile,
+    case_count: int,
+    allowed_query_types: frozenset[QueryType],
 ) -> tuple[QueryTypeQuota, ...]:
-    supported = supported_query_types(profile)
+    supported = supported_query_types(profile) & allowed_query_types
     planned = _planned_quotas(plan, supported)
```

> [!WARNING]
> Keep `UNANSWERABLE` in every allowed set. The function always sets the 10% unanswerable quota, and `single_hop_fact` keeps the answerable weights non-empty.

### `apps/server/src/rag_server/agents/testset_generation/prompts.py`

```diff
--- a/apps/server/src/rag_server/agents/testset_generation/prompts.py
+++ b/apps/server/src/rag_server/agents/testset_generation/prompts.py
@@ -51,4 +51,4 @@ TEST_PLAN_INSTRUCTION
 TEST_PLAN_INSTRUCTION = """You design an evaluation testset that tells retrieval-augmented \
 generation (RAG) architectures apart, for the knowledge base profiled below.
-Plan {case_count} test cases in total, mixing these query types:
+Plan {case_count} test cases in total. Use only these query types:
 {query_types}
@@ -73,2 +73,2 @@ CASE_WRITING_INSTRUCTION
-- Vary the persona (new hire, manager, expert), the style (search-like or conversational) and \
-the length.
+- Ask as one of these personas, and spread the cases across them: {personas}.
+- Write in one of these styles, and spread the cases across them: {styles}. Vary the length.
@@ -88,4 +88,6 @@ def _query_type_lines
-def _query_type_lines() -> str:
+def _query_type_lines(query_types: frozenset[QueryType]) -> str:
     return "\n".join(
-        f"- {query_type.value}: {guide}" for query_type, guide in QUERY_TYPE_GUIDE.items()
+        f"- {query_type.value}: {guide}"
+        for query_type, guide in QUERY_TYPE_GUIDE.items()
+        if query_type in query_types
     )
@@ -138,3 +140,4 @@ class TestPlanPrompt
         instruction = TEST_PLAN_INSTRUCTION.format(
-            case_count=plan_request.case_count, query_types=_query_type_lines()
+            case_count=plan_request.case_count,
+            query_types=_query_type_lines(plan_request.query_types),
         )
@@ -150,3 +152,5 @@ class CaseWritingPrompt
         instruction = CASE_WRITING_INSTRUCTION.format(
-            unanswerable_answer=UNANSWERABLE_EXPECTED_ANSWER
+            unanswerable_answer=UNANSWERABLE_EXPECTED_ANSWER,
+            personas=", ".join(writing_request.personas),
+            styles=", ".join(writing_request.styles),
         )
```

### `apps/server/src/rag_server/agents/testset_generation/pipeline.py`

Apply these edits:

1. Import `DEPTH_PROFILES` and `DepthProfile` from `depth.py`.
2. `_target_case_count(depth_profile, profile)` returns `min(depth_profile.case_count, profile.concept_count * SEED_REUSES_PER_CONCEPT)`.
3. `_planned_test_mix` takes `depth_profile`. It passes `query_types=depth_profile.query_types` to `TestPlanPromptRequest` and to `normalised_quotas`.
4. `CaseWriter.__init__` takes a keyword-only `depth_profile` and keeps it. `_write_batch` passes `personas` and `styles` to `CaseWritingPromptRequest`.
5. `generate_testset` reads `depth_profile = DEPTH_PROFILES[generation_input.depth]` and passes it to the three calls.

### `apps/server/src/rag_server/application/testset_generation/schemas.py`

```diff
--- a/apps/server/src/rag_server/application/testset_generation/schemas.py
+++ b/apps/server/src/rag_server/application/testset_generation/schemas.py
@@ -9,17 +9,19 @@
-from rag_server.infrastructure.app_database.schemas import MAXIMUM_TESTSET_NAME_LENGTH, TestPlan
-
-DEFAULT_GENERATED_CASE_COUNT = 30
-MINIMUM_GENERATED_CASE_COUNT = 5
+from rag_server.infrastructure.app_database.schemas import (
+    MAXIMUM_TESTSET_NAME_LENGTH,
+    TestPlan,
+    TestsetDepth,
+)
 
 
 class TestsetGenerationRequest(FrozenModel):
     knowledge_base_id: str = Field(min_length=1)
-    case_count: int = Field(default=DEFAULT_GENERATED_CASE_COUNT, ge=MINIMUM_GENERATED_CASE_COUNT)
+    depth: TestsetDepth = TestsetDepth.BALANCED
     name: str | None = Field(default=None, min_length=1, max_length=MAXIMUM_TESTSET_NAME_LENGTH)
     language_model: ProviderSelection | None = None
 
 
 class TestsetGeneration(BaseModel):
     generation_id: str
     knowledge_base_id: str
+    depth: TestsetDepth
     case_count: int
```

> [!DECISION]
> The job keeps `case_count` as the derived target. The progress view reads it before the plan exists.

### `apps/server/src/rag_server/application/testset_generation/service.py`

```diff
--- a/apps/server/src/rag_server/application/testset_generation/service.py
+++ b/apps/server/src/rag_server/application/testset_generation/service.py
@@ -13,1 +13,2 @@
+from rag_server.agents.testset_generation.depth import DEPTH_PROFILES
 from rag_server.agents.testset_generation.errors import TestsetGenerationAgentError
@@ -141,14 +142,16 @@ def start
     def start(self, request: TestsetGenerationRequest) -> TestsetGeneration:
         ensure_knowledge_base_exists(request.knowledge_base_id, self._settings)
+        case_count = DEPTH_PROFILES[request.depth].case_count
         maximum_cases = self._settings.testset_generation_max_cases
-        if request.case_count > maximum_cases:
+        if case_count > maximum_cases:
             raise TestsetGenerationTooLargeError(
-                case_count=request.case_count, maximum_cases=maximum_cases
+                depth=request.depth, case_count=case_count, maximum_cases=maximum_cases
             )
         key = self._resolver.resolve_tool_calling_language_model(request.language_model)
         language_model = self._factory.language_model(key)
         generation = TestsetGeneration(
             generation_id=uuid4().hex,
             knowledge_base_id=request.knowledge_base_id,
-            case_count=request.case_count,
+            depth=request.depth,
+            case_count=case_count,
             language_model=ProviderSelection(connection_id=key.connection_id, model=key.model),
@@ -161,2 +164,3 @@ def start
             knowledge_base_id=request.knowledge_base_id,
-            case_count=request.case_count,
+            depth=request.depth,
+            case_count=case_count,
@@ -211,4 +215,4 @@ async def _generated_output
             GenerationInput(
                 bundle=bundle,
-                case_count=request.case_count,
+                depth=request.depth,
                 random_seed=self._settings.execution_random_seed,
@@ -247,2 +251,3 @@ async def _save
                 usage=output.usage,
                 generated_at=finished_at,
+                depth=request.depth,
```

> [!NOTE]
> The last hunk belongs to Unit 2. The other hunks belong to Unit 1.

### `apps/server/src/rag_server/application/testset_generation/errors.py`

`TestsetGenerationTooLargeError.__init__(self, *, depth: TestsetDepth, case_count: int, maximum_cases: int)`. The message reads: `"The {depth} depth writes {case_count} cases; this server allows at most {maximum_cases} (TESTSET_GENERATION_MAX_CASES)"`. The 422 mapping in `api/testsets/dependencies.py` stays the same.

## Contracts

```python
# infrastructure/app_database/schemas.py
class TestsetDepth(StrEnum):
    QUICK = "quick"
    BALANCED = "balanced"
    EXTENSIVE = "extensive"

class TestsetGenerationSummary(FrozenModel):
    ...                                  # existing fields unchanged
    depth: TestsetDepth | None = None    # None for testsets generated before this change

# application/testset_generation/schemas.py
class TestsetGenerationRequest(FrozenModel):
    knowledge_base_id: str
    depth: TestsetDepth = TestsetDepth.BALANCED
    name: str | None = None
    language_model: ProviderSelection | None = None

class TestsetGeneration(BaseModel):     # the job, returned by GET /testsets/generations/{id}
    depth: TestsetDepth                  # new
    case_count: int                      # derived: DEPTH_PROFILES[depth].case_count
    ...
```

| Depth | `case_count` | Query types | Personas | Styles |
|---|---|---|---|---|
| `quick` | 10 | 4 core | 1 | 1 |
| `balanced` | 30 | 7 (no `trust_trap`) | 3 | 2 |
| `extensive` | 80 | 8 | 6 | 5 |
