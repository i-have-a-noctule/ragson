# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🧰 CER-121: scope of the MCP server

**Q:** The MCP server has 66 tools. Which simplification strategy do you want?
**A:** Merge + cut admin.
**Decision:** Keep the comparison workflow and merge overlapping tools with a `kind` or `action` parameter. Remove provider and store administration (21 tools) from MCP. The result is 20 tools, with the evaluator tool of CER-120.
**Rejected:** "Merge only" keeps admin tools that the console does better; "Core workflow only" removes testset and knowledge base editing that agents use.

**Q:** How should the MCP handle delete actions?
**A:** One generic delete tool.
**Decision:** `delete(kind, ids)` calls the `POST /<records>/batch-delete` endpoint of each kind. Kinds: knowledge_bases, indexes, testsets, testset_cases, experiments, evaluators.
**Rejected:** Removing deletes blocks cleanup by agents; per-record deletes keep six tools.

**Q:** Do we keep aliases for the old tool names?
**A:** Hard rename.
**Decision:** Remove the old names in one change. Update the web example prompts and the site demo after it.
**Rejected:** Aliases double the tool list for one release, which defeats the goal.

### 🆕 CER-121: MCP 2026-07-28 features

**Q:** The `compare_rag_configurations` prompt and the `ragson://status` resource: what do we keep?
**A:** Use the new features of the newest MCP revision (research it) and expose skills for the main actions of the app.
**Decision:** Research found the 2026-07-28 revision. FastMCP 4.2.7 (already pinned) supports its Skills extension (SEP-2640), its Tasks extension (SEP-2663), visibility and namespaces. Remove the prompt and the resource. Serve skills with `SkillsDirectoryProvider` from `ragson_agent/mcp/skills/`.
**Rejected:** Keeping the prompt duplicates the `compare-configurations` skill.

**Q:** Which app actions become skills?
**A:** All four: compare-configurations, build-knowledge-base, make-testset, read-experiment-result.
**Decision:** One folder with one `SKILL.md` per skill. Claude Code shows them as `/ragson:<skill>`.

**Q:** Do we use the Tasks extension for long jobs?
**A:** Tasks + polling fallback.
**Decision:** `build_index`, `create_testset` (generate), `create_experiment` and `rescore_experiment` use `TaskConfig(mode="optional")` with the in-memory backend. In a task, the tool waits for the job and reports progress. Without a task, it returns the job at once, and `get_job` reads it.
**Rejected:** Polling only ignores a feature that Claude Code supports.

**Q:** Do we add the server-side tool search transform?
**A:** No.
**Decision:** 20 tools need no search. Claude Code already defers MCP tools.

### 📏 CER-120: how an evaluator scores

**Q:** How does a custom evaluator score an answer?
**A:** Pass/fail probability.
**Decision:** The user writes an instruction, a pass criterion and a fail criterion. The decision model returns the probability of pass in `[0, 1]`.
**Rejected:** A 1-5 rubric needs a new kind of model call.

**Q:** How do the testset variables reach the evaluator prompt?
**A:** `{{placeholders}}`.
**Decision:** The server substitutes `{{question}}`, `{{expected_answer}}`, `{{answer}}`, `{{passages}}`, `{{category}}` and `{{expected_sources}}` into the instruction before the call. Save rejects an unknown placeholder. An evaluator that names a value the case does not have is not applicable to that answer.
**Rejected:** Named state in backticks keeps the prompt cache, but the user chose placeholders.

**Q:** How are evaluator questions sent to the decision model?
**A:** One call per evaluator.
**Decision:** Each evaluator makes its own decision call per answer. A failure of one evaluator never touches the judge or another evaluator.
**Rejected:** One shared call is cheaper but couples the failures.

### 🧪 CER-120: where evaluators live and how they are chosen

**Q:** Where do the user's evaluators live in the console?
**A:** Tab inside Prompts.
**Decision:** The Prompts section gets two underline tabs in `?tab=`: Answer approaches and Evaluators. Evaluator screens are level 2 routes under `/prompts/evaluators/`. The backend noun is `evaluators`, so the code is a new feature folder `features/evaluators`, and the route passes its tab into the Prompts page as a slot.
**Rejected:** A new sidebar section adds a ninth section for a configuration list.

**Q:** What are "prebuilt cases to test this"?
**A:** Built-in evaluators, try it on sample cases, and try it on a real answer.
**Decision:** Four read-only built-in evaluators ship in the SDK. The editor has a Try it region: "Sample answers" runs the evaluator on two built-in samples (a good and a bad answer); "A real answer" runs it on one answer of a saved experiment. Each trial shows its call count before the click.

**Q:** Where does the user choose the evaluators of a run?
**A:** Experiment level.
**Decision:** The Setup step of New experiment picks 0 to 8 evaluators. Every contender gets the same evaluators. The experiment keeps a full copy of each.
**Rejected:** Per-contender evaluators break the shared scoreboard.

**Q:** Does a custom evaluator change who wins?
**A:** Evidence only.
**Decision:** Custom scores show in a Custom Scoreboard group, in Categories and in the Compare answers drawer. The verdict, win rates and frontier stay on Correct.
**Rejected:** A second quality metric breaks "one verdict per screen".

**Q:** Can Re-score change the evaluators of a finished experiment?
**A:** Yes, pick on Re-score.
**Decision:** Re-score opens a drawer with the stored evaluators checked and the call count. The new set replaces the stored copies only when every answer was evaluated.

**Q:** How does the MCP reach custom evaluators?
**A:** Full CRUD in MCP.
**Decision:** `save_evaluator` creates or updates a saved evaluator, `delete(kind="evaluators")` deletes, `get_catalog` lists them, and `create_experiment` and `rescore_experiment` take `evaluator_ids`.

### 🤖 Decisions taken by the agent

- **Metric keys.** Custom scores use keys `custom:<evaluator_id>` in a separate `AnswerEvaluation.custom_metrics` dict. `ScorecardMetric` adds a constrained `CustomMetricKey` string, so aggregation, categories and baseline differences work with no new code.
- **Cost.** Evaluator usage goes to `AnswerEvaluation.custom_usage` and `JudgeProvenance.evaluator_cost_usd`, not into the judge cost.
- **Judge required.** Evaluators need a decision model. The server refuses an experiment with evaluators and no decision model (422), and the form disables the picker with the reason.
- **Version.** Each evaluator copy keeps a version: the first 12 hex characters of a sha256 of its instruction and criteria.
- **Ids.** Saved evaluator ids are `evl_` plus 12 hex characters. Built-in ids are fixed words (`concise`).
