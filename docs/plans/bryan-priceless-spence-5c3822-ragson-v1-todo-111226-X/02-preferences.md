# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🗄️ CER-118: default infrastructure

**Q:** Which graph store replaces Neo4j as the default?
**A:** Memgraph.
**Decision:** Memgraph speaks Bolt, so the `neo4j` driver and the Cypher queries stay. Only the index DDL, the version read and the optional password change.
**Rejected:** FalkorDB needs a full adapter on the Redis protocol.

**Q:** What happens to the Neo4j integration?
**A:** Keep it as an option.
**Decision:** The adapter and the catalog entry stay. Only `docker-compose.yml` and `.env.example` stop starting it.
**Rejected:** Removal deletes a working integration for no gain.

**Q:** How does PostgreSQL become the default app database?
**A:** Compose default, SQLite fallback.
**Decision:** `docker-compose.yml` always starts `postgres-app`, and `.env.example` sets `DATABASE_CONNECTION_ID=env:postgres`. `builtin:sqlite` stays in `BUILTIN_FALLBACKS`.
**Rejected:** Postgres only breaks `make dev` without Docker.

**Q:** What happens to the SQLite data of an existing install?
**A:** Delete everything. This is a test install, so start from scratch.
**Decision:** No migration code. The proposal tells the user to remove the volumes and the SQLite files once.
**Rejected:** A copy on boot is code that runs once for no user.

### 🔎 CER-110: stage audit

**Q:** Where does the stage view of one answer live?
**A:** A level 2 screen.
**Decision:** The route `/experiments/$experimentId/cases/$caseId` shows the audit of one contender. The Compare answers drawer and the Questions grid link to it. The `BackLink` returns to the Questions tab with its filters.
**Rejected:** A collapsible in the drawer is too narrow for six stages.

**Q:** How much stage data does each run store?
**A:** The full audit.
**Decision:** Store the candidates before every cut (id, path, score, 400-character text), the passages each step dropped and the data message sent to the answer model.
**Rejected:** Ids and scores alone can not explain a wrong passage.

**Q:** How does the agent read the audit?
**A:** A new tool.
**Decision:** `get_run_audit(experiment_id, case_id, contender)` returns the same stages as the screen. `ask_question` also returns them.
**Rejected:** Extending `get_experiment_case` makes every case call much larger.

**Q:** Does `/rag/execute` return the audit?
**A:** Yes.
**Decision:** The audit is a field of `RAGResult`, so it goes back with every response at no storage cost.
**Rejected:** Experiments only gives the agent no audit for a single question.

### 🧰 CER-92: context delivery

**Q:** What does the answer model get in tool mode?
**A:** The contender pipeline as a tool.
**Decision:** Every non-agentic architecture gets `context_delivery` (Inject passages, Search tool). In tool mode the up-front retrieval does not run. The answer model calls one search tool that runs the contender's own enrichment, retrieval, rerank and selection. The agentic search tool gets the same filters.
**Rejected:** Agentic only leaves five architectures without the choice.

**Q:** Which metadata can the model filter on?
**A:** The existing filters with listed values.
**Decision:** The tool takes the `ConceptFilter` fields: type, tags, status, trust tier, root folder and exclude stale. The tool spec lists the real tags, types and root folders of the knowledge base. Each result line shows the title.
**Rejected:** New record fields force a re-embed of every index.

**Q:** How many searches can the answer model make?
**A:** A new setting, default 3.
**Decision:** `max_searches` (1 to 10) sits under the Answer stage and shows only in tool mode. At the cap the model answers with what it has.
**Rejected:** A fixed cap can not be compared in a sweep.

**Q:** What happens when the model can not call tools?
**A:** Refuse before the run.
**Decision:** Create experiment returns 422 with the contender and the model. The form shows the reason on the model picker. An unknown support value is allowed.
**Rejected:** A silent fallback compares something the user did not ask for.

### ✍️ CER-91: prompts

**Q:** Which prompts can a contender change?
**A:** The answer prompts only.
**Decision:** Generate, cite first, agentic navigate (both variants), forced answer and the new search tool answer prompt.
**Rejected:** The rerank and enrichment prompts add a large UI for a small effect.

**Q:** What can a custom prompt replace?
**A:** The approach only. The contract stays locked.
**Decision:** An answer prompt is: a role line, the approach, the fixed mechanics of that prompt, then `ANSWER_CONTRACT`. The user writes the approach. The screen shows the rest read-only.
**Rejected:** Full text lets a contender break the refusal sentence that the judge relies on.

**Q:** Which three built-in approaches ship?
**A:** Direct, Quote first, Reason first.
**Decision:** Direct is an empty approach, so today's prompts and versions do not change. Quote first copies the supporting sentences before the answer. Reason first decides which passages apply before the answer and does not write that reasoning.
**Rejected:** Length variants differ in style, not in method.

**Q:** Where do custom prompts live?
**A:** A saved prompt library.
**Decision:** A new `saved_prompts` table, the `/prompts` API and level 2 screens to create, view and edit an approach.
**Rejected:** Per-contender text can not be reused.

**Q:** Where does the library live in the console?
**A:** A new section, Prompts.
**Decision:** An eighth sidebar section in the Configure group, icon `ScrollText`, shortcut `8`.
**Rejected:** A tab under Architectures hides the library.

**Q:** Can a used prompt be deleted?
**A:** Experiments keep a copy.
**Decision:** `Contender.answer_approach` stores the name and the text the contender ran with. A later edit or delete never changes a saved experiment.
**Rejected:** Blocking the delete couples the library to old experiments.

### 🚚 Delivery

**Q:** How do the four issues ship?
**A:** One plan, one branch.
**Decision:** All units are commits on `bryan/priceless-spence-5c3822`, in module order, and one PR.
**Rejected:** One branch per issue.

### 🤖 Decisions taken by the agent

- **Memgraph adapter.** `MemgraphGraphStore` subclasses `Neo4jGraphStore` in `rag_sdk/integrations/memgraph/`. Integrations may import the `neo4j` driver, so `.importlinter` does not change.
- **Typed audit, not a richer trace.** `RAGResult.audit` is a typed list of `AuditStage`. The trace step names stay a wire contract and stay unchanged.
- **Audit endpoint.** `GET /experiments/{id}/cases/{case_id}/runs/{contender_id}/audit` serves the screen and the MCP tool, so neither loads the full experiment.
- **Conditional parameter.** `ParameterSpec.shown_when` hides `max_searches` in inject mode. The frontend reads the condition from the catalog.
- **No new latency names.** Tool-mode searches reuse the retrieval components. The answer turns reuse `agent_reasoning` and `answer_generation`.
- **Approach request.** A contender sends `{source, approach_id}`. The server resolves it and stores the full copy.
