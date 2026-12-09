# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🏗️ Architecture

**Q:** Where does query enrichment plug into the pipeline?
**A:** Retrieval only.
**Decision:** An `EnrichedRetriever` wraps the retriever of each architecture. Rerank, the answer prompt, `RAGResult.query` and the judge keep the original question. The enrichment runs inside `RAGStrategy.execute`, so latency, tokens, cost and prompt versions are recorded with no extra work.
**Rejected:** Whole pipeline, because the judge and the answer model would see a rewritten question.

**Q:** How does enrichment apply to the agentic architecture?
**A:** Rewrite the question only.
**Decision:** `AgenticStrategy.supported_enrichments` holds only `rewriting`. The agent gets the rewritten question. Its search tool is not wrapped. The server rejects other techniques on an agentic contender.
**Rejected:** Wrap the search tool, because each agent search would cost one more chain run.

**Q:** Which language model runs the LLM techniques?
**A:** A new enrichment role.
**Decision:** Add the provider role `enrichment_llm` with capability `llm`. It falls back to the `llm` role, like `judge_llm`. Each contender can override it. It is not a tab on the Models screen, the same as `judge_llm`.
**Rejected:** The contender's language model, because the enrichment model and the answer model must be separate variables.

**Q:** Where does the code live in `rag_sdk`?
**A:** A new `query_enrichment` family.
**Decision:** One ABC, `QueryEnricher`, takes a `QueryPlan` and returns a new `QueryPlan`. Each technique is one file in `enrichers/`. `QueryEnrichmentChain` runs the enabled ones.
**Rejected:** Extend `query_transformation`, because routing returns folders, not query text.

### 🧪 Techniques

**Q:** How does expansion find related terms?
**A:** LLM terms, one query.
**Decision:** The enrichment model writes up to `maximum_terms` terms for each search query. The terms join that query as one search text. No fan-out.
**Rejected:** One search per term, because it duplicates decomposition and costs more searches.

**Q:** How does decomposition split a question?
**A:** LLM split and fusion.
**Decision:** The model returns one to `maximum_sub_questions` sub-questions for the primary search query. Each sub-question is searched, and the lists are fused with reciprocal rank fusion.
**Rejected:** A rule-based split, because it is weak on real questions.

**Q:** What does routing choose between?
**A:** The root folders of the knowledge base, decided by the decision model.
**Decision:** A root folder is the first segment of `Chunk.concept_path` (for example `policies` in `policies/leave-policy.md`). The router asks the decision model one question per root folder. Folders with a probability at or above `minimum_probability` are kept, up to `maximum_folders`. The search filters on `ConceptFilter.root_folders`. If no folder passes, the search uses the whole index.
**Rejected:** Concept types, retrieval mode and knowledge bases.

**Q:** Which engine decides the route?
**A:** The decision model.
**Decision:** Routing uses the experiment's shared `decision` role. If no decision model is configured, the catalog marks routing unavailable with a reason.
**Rejected:** The enrichment LLM and embedding similarity.

**Q:** What happens to HyDE (hypothetical answer)?
**A:** It becomes a fifth technique.
**Decision:** `HypotheticalAnswerEnricher` moves into `query_enrichment` with a new prompt name, `enrich.hypothetical_answer`.
**Rejected:** Delete it.

### 🔗 Composition

**Q:** In which order do several techniques run?
**A:** Fixed order.
**Decision:** `ENRICHMENT_ORDER` is routing, rewriting, decomposition, expansion, hypothetical answer. Routing reads the original question. Each later step works on the plan of the step before.
**Rejected:** A user-defined order.

**Q:** What happens to the `multi_query` architecture?
**A:** Retire it now and remove it entirely. The project is not released.
**Decision:** Delete the strategy, its builder, its parameters, its explainer scene, `TransformedQueryRetriever`, `QueryExpansionDetails` and the `query_transformation` family. Keep no legacy reader.
**Rejected:** A read-only legacy name and a convert-on-read rule.

**Q:** What happens when an enrichment step fails?
**A:** Fail the run.
**Decision:** An enricher raises `QueryEnrichmentError` on bad JSON, an empty output or a model error. The case run fails with that error at the documented `_run_and_evaluate` boundary.
**Rejected:** Fall back and record the fallback.

### 🖥️ Interface

**Q:** Where does the user see what enrichment did?
**A:** The trace and the Compare drawer.
**Decision:** Each technique writes one trace step, `enrich.<technique>`. `RAGResult.enrichment` holds the final search queries, the folders and each step. The Compare drawer of the Questions tab shows them. A new latency group, "Query enrichment", shows the time.
**Rejected:** Trace only.

**Q:** How does a contender row show the choice?
**A:** A new Query column.
**Decision:** The first pipeline column holds one toggle per technique, the settings of each enabled technique, and the enrichment model picker.
**Rejected:** A field in the retrieval column.

**Q:** How does the user open the explainer drawer?
**A:** From the row, at that technique.
**Decision:** Each toggle has an info `IconButton` that opens the drawer on its technique. A segmented control in the drawer switches technique. A `text` link in the Contenders heading opens the drawer on routing. The drawer footer has a `primary` "Turn on" action for the contender that opened it.
**Rejected:** One link only.

### 🤖 Agent decisions (not asked)

- **Fan-out size.** Each enriched search query uses the `top_k` of the request. No new candidate-count parameter.
- **Empty routed search.** If the routed search returns no chunk, the retriever searches the whole index once and records `route_widened`.
- **Root folder list.** The server lists the top-level, non-hidden directories of the knowledge base source. Files at the root of the bundle have an empty root folder, so a routed search never returns them.
- **Latency name.** The wire name `query_rewriting` is replaced by `query_enrichment`.
- **Rewriting language.** Every enrichment prompt keeps the language of the question, so the agentic answer keeps the language of the question.
