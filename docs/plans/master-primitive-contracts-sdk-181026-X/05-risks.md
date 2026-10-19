# Risks & Mitigations

## Technical Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Big-bang relocation (every module moves) breaks imports in ways a mechanical rewrite misses | high | Module 01 is move-only with no behaviour change, and must end with pytest green and the app booting before any contract work starts |
| Score normalization changes absolute values (RRF ~0.016 becomes ~1.0, cosine is mapped to `(1+cos)/2`, BM25 is max-normalized per knowledge base) | med | Orderings are preserved, so existing order assertions still hold. Grep for numeric score thresholds in backend and frontend (module 14). Scorecards compare strategies run after the change |
| BM25 merging across knowledge bases changes from per-KB RRF to max-normalized scores | med | Called out in module 06; with one knowledge base (the common case) the order is unchanged. Multi-KB runs may rank differently, which is the intended uniform semantics |
| LLM reranker transport errors now fall back instead of failing the query | med | Visible as `RerankResult.status="fallback"` with `error` in the trace and a UI "fallback order" tag. Authentication errors still propagate |
| `question_context_similarity` returns `None` instead of `0.0` when there are no chunks | low | The mismatch gate reports `not_evaluated`. Calibration code already handles `None` metric values |
| Library APIs to verify: chromadb `configuration={"hnsw": {"space": "cosine"}}`, the sentence-transformers `CrossEncoder(activation_fn=...)` parameter, the pinecone/weaviate/qdrant/chromadb exception base classes, the langfuse error base | med | Each spec names the check command or fallback. Verify against the installed versions before coding the adapter |
| Pydantic validation cost on large embedding results (`tuple[tuple[float, ...], ...]`) | low | Measure on the largest knowledge base during module 10. If ingestion time regresses by more than 20%, revisit that one DTO |
| pyright strict on `rag_sdk` produces a large initial error baseline | med | The baseline is recorded in module 01 and driven to 0 by module 10. Server code stays on "standard" mode |
| Lazy model loading moves `ModelUnavailableError` from construction to first use | low | Connection-test probes call the operation, so a missing local model still surfaces in the providers UI |

## Integration Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Every existing vector collection lacks a manifest, so the first boot rebuilds all of them (full re-embedding cost; paid providers incur token cost) | high | This is intended (it also fixes Chroma L2 collections). Documented in `CLAUDE.md` § Data migrations. Bootstrap logs `rebuilt=true` per collection. Warn the user before deploying |
| The connections SQLite migration corrupts or loses stored secrets | high | One transaction with `INSERT OR IGNORE`; legacy tables are dropped only after all copies succeed. Back up `data/providers.sqlite3` before the first boot (add this to `CLAUDE.md`) |
| The frontend and backend deploy out of sync (wire change) | med | Module 14 lands in the same change set, and both repos are run together locally before merge |
| Tests rely on `app.dependency_overrides` keyed by old composition getters and on monkeypatched `CLIENT_BUILDERS` | med | Modules 08, 09 and 13 list the renamed getters. Tests are ported in the module that renames the getter |
| The infrastructure-layer work was still untracked at planning time (`git status` showed ~60 changes even though the user said it was committed) | med | Module 01 precondition: stop and ask if the tree is not clean |
| Langfuse SDK v4 gotchas (double-shutdown deadlock, proxy bypass, module-level `propagate_attributes`) regress during the adapter port | med | Module 02 keeps those guards inside the adapter, unchanged |

## Edge Cases Identified

- **Empty knowledge base:** ingestion skips the manifest (it needs `embedding_dimensions > 0`) and logs `ingestion_manifest_skipped`. The next ingest with content writes it.
- **Rerank with zero candidates:** the base returns `status=reranked` with empty tuples and makes no model call.
- **Agentic tool call with invalid arguments:** the model receives `invalid arguments for <tool>: ...` as the tool output instead of the run crashing.
- **Query expansion when the LLM returns non-JSON:** falls back to the original query only; `QueryExpansionDetails.variants == ()` records it.
- **Graph neighbours with unknown hop count:** score `0.0`, `graph_hops=None` (unchanged semantics).
- **`DecisionModel` provider omits an answer:** `DecisionIncompleteError` becomes `CorrectnessJudgeError`, which surfaces as `MetricValue.error`, never as a silent missing metric.
- **Vector store missing during `query`, `fetch` or `delete`:** empty or no-op by contract. `describe_collection` returns `None`.
- **Legacy-format chunk records** (no `concept_json`): never read, because the missing manifest forces a rebuild first.
- **Two app-database names on one SQL implementation:** `PostgresAppDatabase` subclasses only to change `name`.
- **Embedding model returns vectors of mixed dimensions:** raises `EmbeddingDimensionsMismatchError` in the base.
