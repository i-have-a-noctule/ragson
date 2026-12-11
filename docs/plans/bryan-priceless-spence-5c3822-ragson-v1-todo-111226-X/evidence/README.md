# Evidence: Ragson v1, the four Todo issues

Captured on 2026-12-11 from an isolated stack: the branch server on port 18000 with a scratch app database, and Vite on port 5186. The experiment "Audit demo" ran with the test fakes (fake LLM, fake embeddings, the demo knowledge base), so no paid call was made. It has three contenders: Hybrid BM25 (baseline), Simple · Search tool, and Simple · Quote first.

| Screenshot | Issue | What it shows |
|---|---|---|
| `01-prompts-list.jpg` | CER-91 | The Prompts section (sidebar, shortcut 8): the three built-in approaches and one saved approach. Built-in rows can not be selected; a saved row has Edit and Delete. |
| `02-prompt-detail-quote-first.jpg` | CER-91 | The details of Quote first: the approach, the locked answer rules, then each answer prompt rendered with the approach and its version. |
| `03-prompt-new-form.jpg` | CER-91 | The New prompt form: StepBar with Cancel and Save, the approach text with its character count, and the locked rules. |
| `04-prompt-saved-in-list.jpg` | CER-91 | After Save, the form returns to the list; the new approach is in the Saved rows and the counts are 5 and 2. |
| `05-setup-context-search-tool.jpg` | CER-92 | The Setup tab: the Context row shows Search tool in violet for the tool contender. |
| `06-setup-answer-approach.jpg` | CER-91 | The Setup tab: the Prompts group starts with the answer approach (Quote first in violet), and its `answer.generate` version differs from Direct. |
| `07-questions-audit-button.jpg` | CER-110 | The Questions tab: each row has Compare and the Audit icon button. |
| `08-compare-drawer-audit-link.jpg` | CER-110 | The Compare answers drawer: each answer has "Audit this answer". |
| `09-audit-hybrid-stages.jpg` | CER-110 | The audit of one answer (level 2): the stage flow, the search query, and each ranked list with rank, score, previous rank and status. |
| `10-audit-search-tool-contender.jpg` | CER-92, CER-110 | The audit of the tool contender: the prompt sent to the answer model (`answer.search_tool`) and the answer. The fake model answered without a search. |
| `11-storage-memgraph-type.jpg` | CER-118 | Storage, Add a connection, graph store: Memgraph with its logo, URI and optional user and password. |

## Checks that cover what a screenshot can not show

- Memgraph: `rag_sdk.integrations.memgraph` ran against a real `memgraph/memgraph:3.2.0` container: version read, composite index, links, neighbourhood and delete. The `mgconsole` healthcheck works in that image.
- PostgreSQL: the app database created its tables in a real `pgvector/pgvector:pg17` container, and the prompt store tests pass on SQLite and PostgreSQL.
- Search tool loop: `packages/rag-sdk/tests/test_search_tool_answering.py` (two searches then an answer, the forced answer at the cap, filters and unknown tags, an unknown tool).
- Audit: `packages/rag-sdk/tests/test_strategy_audit.py` and the audit endpoint test in `apps/server/tests/test_api_e2e.py`.
- MCP: `get_run_audit` and the stages of `ask_question` in `apps/agent-interface/tests/test_mcp_experiments.py`.
- Answer approaches: every answer prompt keeps its version with Direct (`packages/rag-sdk/tests/test_answer_approaches.py`).
- New experiment form: hidden Max searches, the tool calling problem, the approach in the request body and the call estimate are unit tested (`contender-draft.test.ts`, `model-calls.test.ts`). The scratch server had no vector store, so the form could not reach step 2 in the browser.
