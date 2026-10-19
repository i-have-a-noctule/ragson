# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Detailed

## 💬 Q&A and Rationale

### 🏷️ Prompt layer

**Q:** What should `generate()` return?
**A:** Single text blob — one complete prompt string; the caller decides how to split it into messages.
**Decision:** `generate(request) -> str`. Call sites that today send system+user collapse to a single message carrying the rendered text. **Rejected:** system+user DTO and ChatMessage list (both couple the prompt to chat message structure the user does not want).

**Q:** Typed input/output models (ragas pattern)?
**A:** Typed input only.
**Decision:** Each concrete prompt declares its own frozen request DTO; parsing/validation of outputs stays exactly where it is today (`parse_json_array` + `TypeAdapter`). **Rejected:** typed output models (would have replaced the ad-hoc parse lists) — kept out to keep prompts render-only.

**Q:** Where do concrete prompts live?
**A:** Base family + co-located.
**Decision:** `rag_sdk/prompts/` holds base/schemas/errors; concrete prompts live next to their consumers (rerankers, strategies, retrieval), like ragas co-locates prompts with metrics. **Rejected:** central prompts tree (prompts drift from their only consumer).

**Q:** What is the prompt id for?
**A:** Stable name id in traces.
**Decision:** `PromptName` StrEnum (e.g. `"rerank.llm_listwise"`) recorded as generation metadata on every LLM call it produces and in evaluation/experiment records. **Rejected:** internal-only id; id+content hash (may add later).

**Q:** Shared helpers on the base class?
**A:** Readable current date only.
**Decision:** `current_date()` → `"19 October 2026"` (no leading zero, English month, locale-independent). Its purpose is injection: `generate()` prepends `Today's date: <date>.` to every rendered prompt, so all prompts carry temporal grounding without `_render` doing it manually. No language/citation/formatting helpers in v1 — those stay inline in prompt text.

**Q:** Embed output JSON schema in prompt text (ragas-style)?
**A:** Keep terse JSON instruction.
**Decision:** Working prompts unchanged in wording; no schema embedding. **Rejected:** schema embedding (risk to working compliance, needs regression checks).

**Q:** Few-shot examples contract?
**A:** Field now, empty.
**Decision:** `examples: ClassVar[tuple[tuple[FrozenModel, str], ...]] = ()`; `generate` renders an examples section when non-empty. All prompts ship with `()`.

### 🏷️ Metric reasons (point 2)

**Q:** Which results get a reason, and how produced?
**A:** MetricValue + templates.
**Decision:** `MetricValue.reason: str | None`; each metric computes a deterministic template reason from its evidence (no extra model calls). `CorrectnessJudgment`/`HallucinationDetectionResult` untouched. **Rejected:** judge LLM reasons (couples to Decisions API), reusing evidence-judge per-passage reasons (v2 if wanted).

### 🏷️ Experiment (point 4)

**Q:** How much do we build now?
**A:** Full experiment entity now.
**Decision:** Named persisted experiments + `POST /experiments`, `GET /experiments`, `GET /experiments/{id}`, and scorecard comparison. Parameters + provider selections durably captured. **Rejected:** durability-only and durability+name-field (user wants the full concept).

**Q:** `ExperimentRun` name collision?
**A:** Rename to StrategyRun.
**Decision:** `ExperimentRun` → `StrategyRun`, `ExperimentKey` → `StrategyRunKey`; "experiment" now means only the new entity.

### 🏷️ Execution tuning (point 6)

**Q:** Shape of the tuning DTO?
**A:** Frozen record + seed.
**Decision:** Frozen `ExecutionTuning(request_timeout_seconds, provider_max_attempts, max_concurrent_runs=1, random_seed)` built from Settings at composition, stored on experiment records; seed threads into calibration bootstrap and retry jitter; `max_concurrent_runs` bounds evaluation run concurrency. **Rejected:** Settings cleanup only (no replay of tuning); per-run provider re-clients (too invasive).

### 🤖 Agent-decided (documented, not asked)

- Prompts are **not** `Component` subclasses (no tracing span per render) — precedent: `TracingRuntime` is a family without `Component`. Prompts are stateless singletons instantiated at import.
- Agentic `ToolSpec` descriptions are **not** migrated to prompts (they are tool schemas, not chat prompts).
- The decision-judge structured payload (systemone) is **not** migrated — it is not a text prompt.
- `CompletionRequest` gains `prompt_name: str | None = None`; `LanguageModel.complete` puts it into generation metadata — that is the trace surface.
