# Temperature

| | |
|---|---|
| **What changes** | Every LLM step that writes text gets a temperature: the answer, the agent turns, query enrichment and the evidence judge. |
| **Who notices** | The user who compares contenders: answers vary less between runs, and a sweep on temperature becomes possible. |
| **Files** | 4 new · ~24 edited · 0 deleted |
| **Depends on** | Nothing |

## Today → Proposed

**Today.** No call sends a temperature, so each provider uses its own default (often 1.0). Two runs of one contender give different answers.

**Proposed.** The Models screen saves four default temperatures (answer 0.1, agent turn 0.1, enrichment 0.3, evidence judge 0.1). Each contender shows them under their stages and can change them. Setup shows the value that each step used, "Model default" when the model refuses a temperature, or "Not recorded" for an old experiment.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `packages/rag-sdk/src/rag_sdk/language_models/schemas.py` | `EDIT` | `+1 −0` | `CompletionRequest.temperature: float \| None`. |
| `packages/rag-sdk/src/rag_sdk/language_models/base.py` | `EDIT` | `~+2` | `complete` records the temperature in the trace metadata. |
| `packages/rag-sdk/src/rag_sdk/prompts/base.py` | `EDIT` | `+3 −1` | `completion_request(..., temperature=None)`. |
| `packages/rag-sdk/src/rag_sdk/integrations/litellm/language_model.py` | `EDIT` | `+6 −0` | Sends `temperature` when the request has one and the model accepts it. |
| `packages/rag-sdk/src/rag_sdk/integrations/pydantic_ai/language_model_adapter.py` | `EDIT` | `~+4 −1` | Forwards `model_settings["temperature"]` to the request. |
| `packages/rag-sdk/src/rag_sdk/reranking/schemas.py` | `EDIT` | `~+1` | `RerankRequest.temperature: float \| None = None`. |
| `packages/rag-sdk/src/rag_sdk/reranking/rerankers/evidence_judge.py` | `EDIT` | `~+2 −1` | Passes `request.temperature` to the prompt. |
| `packages/rag-sdk/src/rag_sdk/strategies/schemas.py` | `EDIT` | `+38 −0` | Four temperature fields and `TEMPERATURE_PARAMETER_NAMES`. |
| `packages/rag-sdk/src/rag_sdk/strategies/pipeline.py` | `EDIT` | `~+1 −1` | The `ANSWER` stage lists `answer_temperature`. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/agentic.py` | `EDIT` | `~+8 −3` | Turns use `agent_turn_temperature`; the forced answer uses `answer_temperature`. |
| `packages/rag-sdk/src/rag_sdk/strategies/rag_strategies/evidence_judge.py` | `EDIT` | `~+1 −1` | The judge stage lists `judge_temperature`. |
| `packages/rag-sdk/src/rag_sdk/answering/` (`base.py`, `factory.py`, `generators/single_prompt.py`) | `EDIT` | `~+8 −3` | The generator takes a keyword-only `temperature`. |
| `packages/rag-sdk/src/rag_sdk/query_enrichment/` (`factory.py`, four `enrichers/*.py`) | `EDIT` | `~+10 −5` | Each LLM technique sends the enrichment temperature. |
| `packages/rag-sdk/src/rag_sdk/strategies/` (the rerank call of `RerankAndAnswerStrategy`) | `EDIT` | `~+2` | Puts `judge_temperature` on the `RerankRequest`. |
| `apps/server/src/rag_server/application/strategies/builders/*.py` | `EDIT` | `~+12 −6` | Pass the temperatures to the generator and the enrichment. |
| `apps/server/src/rag_server/infrastructure/app_database/schemas.py` | `EDIT` | `+1 −0` | `AppSettingName.DEFAULT_TEMPERATURES`. |
| `apps/server/src/rag_server/application/providers/generation_settings.py` | `NEW` | `~+70` | `GenerationSettingsService`: read, cache and save the four defaults. |
| `apps/server/src/rag_server/application/providers/temperature_support.py` | `NEW` | `~+35` | `accepts_temperature(provider_type, model) -> bool`. |
| `apps/server/src/rag_server/application/providers/schemas.py` | `EDIT` | `~+20` | `DefaultTemperatures`, `DefaultTemperaturesUpdate`. |
| `apps/server/src/rag_server/api/providers/router.py` | `EDIT` | `~+14` | `GET` and `PUT /providers/default-temperatures`. |
| `apps/server/src/rag_server/api/rag/router.py` | `EDIT` | `~+6 −2` | The parameter catalog reports the saved defaults. |
| `apps/server/src/rag_server/application/jobs/contenders.py` | `EDIT` | `~+30` | Fills unset temperatures and records `Contender.temperatures`. |
| `apps/server/src/rag_server/application/jobs/schemas.py` | `EDIT` | `+3 −0` | `Contender.temperatures: dict[str, float \| None] \| None = None`. |
| `apps/server/src/rag_server/application/providers/factory.py` | `EDIT` | `~+3` | Builds each language model with `accepts_temperature`. |
| `apps/server/src/rag_server/composition.py` | `EDIT` | `~+10` | Wires the settings service. |
| `apps/web-frontend-ui/src/features/providers/ui/DefaultTemperaturesSection.tsx` | `NEW` | `~+90` | Four `NumberSetting`s and Save, on the Models screen. |
| `apps/web-frontend-ui/src/features/providers/api/*` | `EDIT` | `~+25` | Query and mutation for the defaults. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-pipeline.ts` | `EDIT` | `~+6 −1` | Places `enrichment_temperature` in the Query column. |
| `apps/web-frontend-ui/src/features/experiments/model/contender-setup.ts` | `EDIT` | `~+15 −2` | Shows "Model default" or "Not recorded" for temperature rows. |
| `apps/web-frontend-ui/src/shared/api/schema.gen.ts` | `EDIT` | generated | `pnpm generate:api`. |

## What the user sees

```text
NEW EXPERIMENT, contender open
┌ Query ───────────┬ Retrieve ─────┬ Answer ─────────────────┐
│ Rewriting   [on] │ Candidates 20 │ Passages per answer  5  │
│ Enrichment       │               │ Answer style  Single    │
│ temperature 0.3  │               │ Answer temperature 0.1  │
└──────────────────┴───────────────┴─────────────────────────┘

MODELS › Default models                    SETUP of an experiment
 Default temperatures                       Answer temperature   0.1 │ Model default │ Not recorded
 Answer          − 0.1 +                    (contender A)  (B: Opus 5.5)  (old run)
 Agent turn      − 0.1 +
 Query enrichment− 0.3 +
 Evidence judge  − 0.1 +       [Save]
```

## Steps

### Unit 1 — `feat(sdk): carry a temperature on completion and rerank requests`

- [ ] **1. Add the request fields.** Add `temperature: float | None = Field(default=None, ge=0, le=2)` to `CompletionRequest` and `RerankRequest`.
    - *Done when* `make lint` passes.
- [ ] **2. Pass it through the prompt.** Add a keyword-only `temperature` to `Prompt.completion_request`.
    - *Done when* every caller still compiles with no change.
- [ ] **3. Send it to LiteLLM.** Add the constructor kwarg `accepts_temperature: bool = True` to `LiteLLMLanguageModel`. In `_complete`, add `temperature` when the request has one and the model accepts it.
    - *Done when* a test with a fake `litellm.completion` sees `temperature=0.1`, and sees none when `accepts_temperature=False`.
- [ ] **4. Forward the agent setting.** In `LanguageModelAgentModel.request`, keep the merged `model_settings` and copy `temperature` to the `CompletionRequest`.
    - *Done when* an agent run with `model_settings={"temperature": 0.2}` sends 0.2.
- [ ] **5. Trace it.** Record `temperature` in the metadata of `LanguageModel.complete` when it is set.
    - *Done when* a trace of an answer shows the temperature.

### Unit 2 — `feat(sdk): add temperature parameters to the strategies`

- [ ] **6. Declare the parameters.** Add the four fields in the table below with `parameter_guidance`. Add `TEMPERATURE_PARAMETER_NAMES`.
    - *Done when* `GET /rag/strategies/parameters` lists them with bounds 0 to 2.
- [ ] **7. Place them in stages.** Add `answer_temperature` to the `ANSWER` and `FORCED_ANSWER` stages, `agent_turn_temperature` to `AGENT_TURN`, and `judge_temperature` to `EVIDENCE_JUDGE`.
    - *Done when* `StrategyParameterCatalog` validation (stage names exist in the model) passes.
- [ ] **8. Use them in each step.** Pass the answer temperature to `build_answer_generator`, the enrichment temperature to `build_query_enrichment`, the agent temperatures to `AgenticRAGStrategy`, and the judge temperature on the `RerankRequest`.
    - *Done when* a fake language model records the right temperature for each prompt name.

| Field | Model | Default | Stage |
|---|---|---|---|
| `answer_temperature` | `RankedRetrievalParameters`, `AgenticParameters` | 0.1 | Answer |
| `agent_turn_temperature` | `AgenticParameters` | 0.1 | Agent turn |
| `enrichment_temperature` | `StrategyParameters` (all strategies) | 0.3 | Query column (unstaged) |
| `judge_temperature` | `EvidenceJudgeParameters` | 0.1 | Evidence judge |

> [!WARNING]
> Do not bake the temperature into the cached `LanguageModel`. `_strategy_components_for_key` shares one client per model across contenders, so the value must travel on each request.

### Unit 3 — `feat(server): save default temperatures and apply them to contenders`

- [ ] **9. Save the defaults.** Add `AppSettingName.DEFAULT_TEMPERATURES` (a JSON value) and `GenerationSettingsService`, copied from `ModelCallSettingsService`. A missing or broken value gives the SDK field defaults.
    - *Done when* `PUT /providers/default-temperatures` then `GET` returns the saved values.
- [ ] **10. Report them in the catalog.** In `GET /rag/strategies/parameters`, replace the `default` of each temperature spec with the saved value.
    - *Done when* the catalog shows 0.2 after the user saves 0.2.
- [ ] **11. Fill unset values at submit.** In `plan_experiment_execution`, set each temperature that is not in `model_fields_set` of the strategy parameters to the saved default. Do the same in `/rag/execute`.
    - *Done when* a contender with no temperature override stores the saved default, and an explicit 0 stays 0.
- [ ] **12. Detect refusing models.** Add `accepts_temperature(provider_type, model)`. It returns false when the catalog entry has `supports_sampling_params: false`, or when `litellm.get_supported_openai_params` omits `temperature`. Unknown models return true.
    - *Done when* `openai/o3` and `anthropic/claude-opus-5-5` return false and `openai/gpt-4.1` returns true.
- [ ] **13. Record what each step used.** Build each language model with `accepts_temperature`. Set `Contender.temperatures` to one entry per temperature parameter of its strategy: the value, or `None` when the model of that step refuses it.
    - *Done when* an experiment with an Opus 5.5 answer model stores `{"answer_temperature": null, ...}`.
- [ ] **14. Regenerate the wire types.** Run `pnpm --filter web-frontend-ui generate:api`.
    - *Done when* `make check-api-contract` passes.

> [!WARNING]
> Keep `Contender.temperatures` optional with `None` as default. Experiments saved before this change have no record, and their contenders run at the provider default.

### Unit 4 — `feat(web): edit default temperatures and show them per contender`

- [ ] **15. Add the Models section.** Add `DefaultTemperaturesSection` under the model calls section of the Default models tab. Use one `NumberSetting` per step (step 0.05) and one `secondary` Save.
    - *Done when* Save updates the catalog defaults of a new contender.
- [ ] **16. Place the enrichment temperature.** In `contenderColumns`, put `enrichment_temperature` in the Query column when the architecture supports enrichment, else drop it.
    - *Done when* the agentic contender shows it under Query, next to Rewriting.
- [ ] **17. Show the truth in Setup.** In `parameterGroup`, read a temperature row from `contender.temperatures`: the value, "Model default" for `null`, or "Not recorded" when the record is missing.
    - *Done when* an old experiment shows "Not recorded" in every temperature row.

## UI checks

| Check | Answer |
|---|---|
| Earned containers | The Models section is an unframed `Section`. Each `NumberSetting` is a control (a `SettingCard`). |
| Button ladder | Save is `secondary`, once in its region. Restore inside `NumberSetting` is its own `text` action. |
| Navigation levels | No new screen, drawer or dialog. |
| Predictability | One name per value: "Answer temperature" in the pipeline, in Setup and on Models. "Model default" and "Not recorded" reuse the existing Setup wording. |

## Changes

> [!NOTE]
> Snippets are orientative.

### `packages/rag-sdk/src/rag_sdk/language_models/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/language_models/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/language_models/schemas.py
@@ -43,6 +43,7 @@ class CompletionRequest(FrozenModel):
     messages: tuple[ChatMessage, ...] = Field(min_length=1)
     tools: tuple[ToolSpec, ...] = ()
     prompt_name: str | None = None
     prompt_version: str | None = None
     tool_choice: ToolChoice | None = None
+    temperature: float | None = Field(default=None, ge=0, le=2)
```

### `packages/rag-sdk/src/rag_sdk/prompts/base.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/prompts/base.py
+++ b/packages/rag-sdk/src/rag_sdk/prompts/base.py
@@ -66,8 +66,10 @@ class Prompt(ABC):
     def completion_request(
-        self, request: FrozenModel, *, now: datetime | None = None
+        self, request: FrozenModel, *, now: datetime | None = None, temperature: float | None = None
     ) -> CompletionRequest:
         return CompletionRequest(
             messages=self.messages(request, now=now),
             prompt_name=self.name.value,
             prompt_version=self.version(request),
+            temperature=temperature,
         )
```

### `packages/rag-sdk/src/rag_sdk/integrations/litellm/language_model.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/integrations/litellm/language_model.py
+++ b/packages/rag-sdk/src/rag_sdk/integrations/litellm/language_model.py
@@ -93,6 +93,7 @@ class LiteLLMLanguageModel(LanguageModel):
         generation_options: JsonObject | None = None,
+        accepts_temperature: bool = True,
         tracing: TracingRuntime | None = None,
     ) -> None:
@@ -101,2 +102,3 @@
         self._generation_options = dict(generation_options or {})
+        self._accepts_temperature = accepts_temperature
@@ -116,4 +118,6 @@ def _complete(self, request: CompletionRequest) -> CompletionResult:
             **self._generation_options,
             **self._call_arguments.keyword_arguments,
         }
+        if request.temperature is not None and self._accepts_temperature:
+            completion_arguments["temperature"] = request.temperature
         if request.tools:
```

### `packages/rag-sdk/src/rag_sdk/strategies/schemas.py`

```diff
--- a/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
+++ b/packages/rag-sdk/src/rag_sdk/strategies/schemas.py
@@ -183,2 +183,13 @@
 class StrategyParameters(FrozenModel):
-    ...
+    enrichment_temperature: float = Field(
+        default=DEFAULT_ENRICHMENT_TEMPERATURE,
+        ge=0,
+        le=2,
+        title="Enrichment temperature",
+        description="Sampling temperature of the query enrichment calls. Higher gives more varied search queries.",
+        json_schema_extra=parameter_guidance(
+            recommended_range="0-0.5", sources=(TEMPERATURE_SOURCE,)
+        ),
+    )
@@ -229,2 +240,13 @@ class RankedRetrievalParameters(StrategyParameters):
+    answer_temperature: float = Field(
+        default=DEFAULT_ANSWER_TEMPERATURE,
+        ge=0,
+        le=2,
+        title="Answer temperature",
+        description="Sampling temperature of the answer. A low value keeps answers stable, so contenders differ by retrieval.",
+        json_schema_extra=parameter_guidance(
+            recommended_range="0-0.3", sources=(TEMPERATURE_SOURCE,)
+        ),
+    )
```

> [!NOTE]
> `parseRecommendedRange` in the frontend reads only `^\d(-\d)?$`. A range like `0-0.3` gives no rail band. This matches `minimum_passage_score` today, so no frontend change is needed.

### `apps/server/src/rag_server/application/jobs/contenders.py`

```python
def with_default_temperatures(
    parameters: StrategyParameterSet, defaults: DefaultTemperatures
) -> StrategyParameterSet:
    """Sets each temperature that the request did not name to the saved default."""
    ...


def applied_temperatures(
    contender: Contender, acceptance: Mapping[str, bool]
) -> dict[str, float | None]:
    """One entry per temperature of the strategy: its value, or None when its model refuses it."""
    ...
```

> [!DECISION]
> The saved defaults fill only values that the request did not set (`model_fields_set`). The stored contender always holds concrete numbers, so a later change of the defaults never rewrites an old experiment.

## Contracts

```python
class DefaultTemperatures(FrozenModel):
    answer_temperature: float = Field(ge=0, le=2)
    agent_turn_temperature: float = Field(ge=0, le=2)
    enrichment_temperature: float = Field(ge=0, le=2)
    judge_temperature: float = Field(ge=0, le=2)

# GET  /providers/default-temperatures -> DefaultTemperatures
# PUT  /providers/default-temperatures  body DefaultTemperatures -> DefaultTemperatures

class Contender(BaseModel):
    ...
    # None in experiments saved before temperatures were recorded.
    temperatures: dict[str, float | None] | None = None
```
