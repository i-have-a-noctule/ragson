# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Control pleno
- **Detail Level**: Neutral (snippets are orientative; implementer decides final code)
- **Testing**: the user explicitly asked for tests, which overrides plan-mode's default exclusion. Test tasks are part of this plan.

## 💬 Q&A and Rationale

### 🏷️ Agent architecture

**Q:** Which architecture for agents (tri-approach)?
**A:** Approach 2: a server-owned `rag_server/agents/` layer, but with ONE LLM configuration shared by single calls and agents.
**Decision:** There are no native Pydantic AI providers. Agents get a Pydantic AI `Model` that wraps the `LanguageModel` built by `ProviderFactory`.
**Rejected:** Native provider mapping, because it duplicates `call_arguments.py` / credentials and loses provider coverage.

**Q:** Where does the Pydantic AI model adapter live?
**A:** SDK integration.
**Decision:** `packages/rag-sdk/src/rag_sdk/integrations/pydantic_ai/`. `pydantic_ai` is added to the `vendor-sdks-confined` forbidden list for SDK families, `rag_server.api` and `rag_server.application`.
**Rejected:** `rag_server/agents/models.py`, because the adapter is vendor glue reusable by SDK users.

**Q:** Where is the agents layer in the import order?
**A:** Below application.
**Decision:** `main → api → composition → application → agents → infrastructure → config`. Application resolves models, loads data and injects them. Agents import `rag_sdk`, `pydantic_ai`, `rag_server.infrastructure` and `rag_server.config` only.
**Rejected:** Above application, because job orchestration would have to move out of `application`.

**Q:** Add `tool_choice` to `CompletionRequest`?
**A:** Yes.
**Decision:** `tool_choice: Literal["auto", "required", "none"] | None = None`. The adapter sends `"required"` when Pydantic AI disallows text output.
**Rejected:** Relying on retries, which is costly on weak models.

**Q:** How far does the bundle-authoring agent go in this plan?
**A:** Implement now.
**Decision:** Implemented in `rag_server/agents/bundle_authoring/`.

**Q:** Replace or add the bundle agent?
**A:** Replace "agentic".
**Decision:** `BundleComposerName.AGENTIC` and the wizard card stay. `AgenticComposer` keeps deterministic assembly and delegates both LLM steps to a new `ConceptPlanner` port, implemented by the Pydantic AI agent. The JSON-array prompting path is deleted.
**Rejected:** A third organiser card, which would leave two agentic implementations.

**Q:** Bundle agent shape?
**A:** Plan + catalogue.
**Decision:** Two typed agent calls (folder plan, then concept catalogue per batch of `units_per_batch`), as today but with typed outputs and validated retries.
**Rejected:** A tool-driven explorer, which is unbounded on large uploads.

### 🏷️ Dataset generation agent

**Q:** Which LLM does generation use?
**A:** A picker that defaults to the saved `llm` selection.
**Decision:** The request carries `language_model: ProviderSelection | None`, resolved with `ProviderSelectionResolver.resolve_language_model`.
**Rejected:** A fixed llm role, or a new `agent_llm` role.

**Q:** Should the user review the plan before generation?
**A:** No, fully automatic.
**Decision:** The plan is shown live in the progress view and saved in the dataset's `generation` summary.
**Rejected:** A two-step review with a paused job state.

**Q:** Dataset size?
**A:** The user picks; default 30.
**Decision:** Choices 15 / 30 / 60, capped by `Settings.dataset_generation_max_cases` (60).

**Q:** Quality gates?
**A:** Evidence check (code) only.
**Decision:** Each case carries `evidence` quotes. Code checks that each quote is found in the cited concept body, that the paths exist, and that the path cardinality fits the query type. Failing cases are dropped and topped up.
**Rejected:** The critic agent (doubles LLM calls) and leakage/dedup filters. The user did not select them.

**Q:** Query taxonomy?
**A:** All 8 types, weighted by the agent.
**Decision:** `single_hop_fact, exact_term, paraphrase, multi_hop, comparative, abstract, trust_trap, unanswerable`. Code enforces at least 10% `unanswerable` and drops types the knowledge base cannot support (see design).
**Rejected:** User-selected type checkboxes.

**Q:** Where to store the query type?
**A:** `category`.
**Decision:** `DatasetCase.category = QueryType value`. No case schema change.

**Q:** What if the model can't call tools?
**A:** Mark it unavailable.
**Decision:** If litellm's catalog says `supports_function_calling` is `False`, generation is rejected with 422 and the agentic organiser shows as unavailable. Unknown (`None`) is allowed.
**Rejected:** A PromptedOutput fallback.

### 🏷️ Datasets section

**Q:** Rename "Dataset" to "Test set"?
**A:** No. Standardise on "Dataset", because a rename is a huge migration.
**Decision:** Keep every backend and frontend name. Revert the existing "Test sets" rail label in `app/shell/sections.ts:55` and its test `sections.test.ts:12` to "Datasets".
**Rejected:** UI-only or full-stack rename.

**Q:** Where are CSV/JSON uploads parsed?
**A:** Server, stdlib `csv`.
**Decision:** New multipart `POST /datasets/import-file` (file, knowledge_base_id, optional name). The client-side JSON parse (`parseDatasetFile`) is removed.
**Rejected:** papaparse in the browser.

**Q:** How is "one knowledge base per dataset" enforced?
**A:** UI only.
**Decision:** Radio-style `KnowledgeBaseSelect` everywhere. The server still accepts a list. Legacy multi-KB datasets show "kb_a +N" and are reduced to the chosen one on save.
**Rejected:** Server validation of max 1.

**Q:** How are generated datasets marked?
**A:** `source='generated'`.
**Decision:** Add a migration for the CHECK constraint (Postgres: drop/add; SQLite: table rebuild) plus a nullable `generation` JSON column holding the summary.
**Rejected:** Keeping `source='user'` with the summary in the description.

**Q:** What does "test this section" mean?
**A:** Both.
**Decision:** Automated pytest + Vitest for the new logic, and an end-to-end browser pass over import, create, edit, generate and the wizard progress after implementation.

### 🏷️ Knowledge base wizard

**Q:** Which table or cards need fixing?
**A:** The organiser ("strategy to bundle") cards: local clustering vs agentic. They look weird.
**Decision:** Verified in the app at 1280px. The two cards are squeezed side by side inside the step panel; summary text and the `Uses sentence-transformers/…` line overflow past the card edge. Fix: a full-width, one-per-row layout for the organiser step (modifier class), plus `overflow-wrap:anywhere` on card notes globally. The document drop-zone list and outcomes table are unchanged.

**Q:** Bundle build progress?
**A:** Real counts.
**Decision:** Server progress per converted document, per composer step or batch, and per validator.

**Q:** Index build progress?
**A:** Real counts.
**Decision:** Per concept chunked, then per embed+upsert batch (chunks done/total), then graph sync.

**Q:** Messages: language and placement?
**A:** English, beside the real step.
**Decision:** The bar caption shows the real step and counts ("Embedding 340 / 1,200 chunks"). A rotating playful line sits under it.

**Q:** Pools and rotation?
**A:** 3 pools, random interval between 2.5 and 4 seconds.
**Decision:** 20 bundle, 20 index and 10 dataset-generation messages. Each pool is shuffled with no repeat until exhausted. Each tick waits a random 2500–4000 ms. Rotation is static under reduced motion.

### 🏷️ Agent-decided (not asked; reasons recorded)

- **Progress API shape:** `rag_sdk/core/progress.py` with frozen `ProgressUpdate(step, done, total)` and `ProgressListener` (a callable Protocol). It is passed as a keyword-only `progress=` argument to the final `BundleComposer.compose` and `IngestionPipeline.ingest`; the default is a no-op. This is a deliberate exception to "one request DTO", because a callback isn't data. Recorded in AGENTS.md.
- **Wire type reuse:** server job models expose `progress: ProgressUpdate | None` directly. There is no duplicate server type.
- **Job registry:** extend `JobRegistry`'s TypeVar and `_tracked_job_id` with `DatasetGeneration` instead of writing a new registry.
- **Generation status:** reuse `JobStatus` (pending/running/completed/failed). The phase is `progress.step`, so `polling.ts` needs no new statuses.
- **KB page slot:** `KnowledgeBaseDatasets` becomes a read-only list of this KB's datasets, with "Generate a dataset" and "Open Datasets" links. The checkbox grid contradicts single-KB.
- **Strategy catalog for the planner:** not needed. The taxonomy itself maps each query type to the architectures it stresses, and that mapping is written into the planner prompt.
