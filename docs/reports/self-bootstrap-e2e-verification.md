# Self-Bootstrap End-to-End Verification: Document Lifecycle Against Live Stores

> *"I tested it on real Docker volumes so you don't have to trust a fake."*
> — **El Barto**

## Executive Summary

The self-bootstrapping feature was verified against the **real running infrastructure** (ChromaDB 1.0.15 and Neo4j 5.26 in Docker, real files on disk, real production code paths: `OKFBundleLoader` → `IngestionPipeline` → `bootstrap_knowledge_bases`). All three document lifecycle actions — **modify**, **create**, **delete** — behave exactly as specified, with per-document (in fact per-chunk) granularity, zero redundant embedding work, and correct dual-store synchronization. The verification also **found and fixed one real bug** (service crash at boot when Chroma is unreachable) that fake-based tests could not catch.

## Test Environment

| Component | Status |
|---|---|
| ChromaDB (`rag-chroma`, port 8010) | **Real** — real `ChromaVectorStore` HTTP client |
| Neo4j (`rag-neo4j`, bolt 7687) | **Real** — real `Neo4jGraphStore` driver + Cypher |
| Knowledge base (`knowledge_bases/demo_kb`, 9 docs) | **Real files** on disk, backed up and restored after testing |
| Loader / pipeline / bootstrap orchestration | **Real production code** — the exact `bootstrap_knowledge_bases()` the FastAPI lifespan calls |
| Embeddings | **Substituted** with deterministic local vectors (64-dim) |

**Embedding substitution caveat:** `OPENROUTER_API_KEY` in `.env` is still the placeholder (`sk-or-...`), so OpenRouter calls would 401. Embedding vectors are a pure function of chunk text and orthogonal to the hash-diff logic under test; every other layer is production code. Each script invocation equals one service boot (one bootstrap run). Boot-to-boot evidence was captured by diffing full store snapshots (chunk-id → content-hash maps, graph nodes, edge counts).

## Core Behavior: The Three Actions

### 1. Modify a document (`concepts/rag.md` — paragraph appended)

| Evidence | Value |
|---|---|
| Chunks re-hashed | `[concepts/rag.md::2]` — **only the chunk containing the edit** |
| Chunks unchanged | 11 of 12 |
| Embedding batches / chunks re-embedded | 1 call, **1 chunk** |
| Graph nodes re-hashed | `[demo_kb::concepts/rag.md]` — only that document's node |

A second append produced the identical pattern: `chunks_rehashed: ["concepts/rag.md::2"]`, 11 untouched. Granularity is finer than requested: appending to one section does not even touch the sibling chunk of the same document.

### 2. Create a document (`concepts/new-doc.md`, with a link to `rag.md`)

| Evidence | Value |
|---|---|
| Chunks added | `[concepts/new-doc.md::0]` |
| Graph nodes added | `[demo_kb::concepts/new-doc.md]` |
| Graph edges | 10 → 11 (the new `new-doc.md → rag.md` link) |
| Everything else | 12 chunks unchanged, no rehashing |

### 3. Delete documents (`new-doc.md` —just created— and original `concepts/bm25.md`)

| Evidence | Value |
|---|---|
| Chunks removed | `[concepts/bm25.md::1, concepts/new-doc.md::0]` |
| Graph nodes removed | both nodes (DETACH DELETE also drops their edges) |
| Embedding calls | **0** — deletion never re-embeds |
| Collateral damage | none — 11 other chunks untouched |

## Edge Cases

| # | Case | Result |
|---|---|---|
| E1 | **Restart with zero changes** | Perfect no-op: 0 embed calls, `chunks_upserted=0`, `chunks_unchanged=12`, empty diff on both stores |
| E2 | **Rename** (`hybrid.md` → `busqueda-hibrida.md` in one boot) | Old 2 chunks removed + 2 new added + node swapped; ⚠ edges 11→6 because inbound links from other files still reference the old filename — correct behavior (broken links are skipped and counted), but renames break the link graph |
| E3 | **Invalid document** (`sources: [not-a-dict]` in frontmatter) | KB lands in `failed`, error logged with traceback, **zero partial writes** (diff completely empty — the failure occurs at load time, before any store mutation), boot continues (exit 0) |
| E4 | **Orphaned KB data** (ghost Chroma collection + ghost Neo4j KB seeded manually) | Both pruned on next boot: `pruned_collections=["knowledge_base_ghost"]`, `pruned_graph_knowledge_bases=["ghost_kb"]`; live KB untouched |
| E5 | **Embedding model changed** between boots | Auto-rebuild: `rebuilt=["demo_kb"]`, all 11 chunks re-embedded, collection metadata updated to the new model — no manual `?rebuild=true` needed |
| E6 | **Chroma stopped at boot** (real `uvicorn`, store container down) | `Application startup complete`, `GET /docs` → 200, `bootstrap_failed` logged once with full traceback — service serves degraded instead of dying (see bug fix below) |

## Bug Found and Fixed During Verification

**Boot crash with an unreachable store.** chromadb 1.x's `HttpClient()` connects *eagerly* — with Chroma down, `ChromaVectorStore.__init__` raises `ValueError` inside the lifespan **before** `bootstrap_knowledge_bases`' internal error handling is reached, so uvicorn refused to start. This violated the agreed "log & continue serving" policy and was invisible to the fake-based suite (fake constructors cannot fail).

- **Fix:** `src/rag_backend/main.py` — the bootstrap block (including provider construction) is wrapped in `try/except Exception` → `logger.exception("bootstrap_failed")`; the app always finishes startup.
- **Regression test:** `tests/test_api_e2e.py::test_startup_survives_store_client_construction_failure` (store provider raising at construction → app still boots and serves `/docs`).
- **Verified live:** with `rag-chroma` stopped, the real service printed `Application startup complete` and served requests.

## Known Limitation (pre-existing, out of bootstrap scope)

While Chroma is down, API routes that need the vector store (e.g. `GET /knowledge-bases`) return 500 rather than a clean degraded payload — the eager-connecting `HttpClient` raises from the `lru_cache` provider at request time. This predates the bootstrap feature; `/health` correctly reports `vector_store: false` only if the client can be constructed. Worth hardening independently if store outages are expected in operation.

## Key Findings

- **The three lifecycle actions work exactly as specified** against live stores, with evidence at chunk-id and node-key granularity: modify → only the edited chunk(s) of the edited document re-embedded; create → new chunks + node + edges; delete → chunks, nodes and edges pruned with zero embedding work.
- **Idempotent no-op boots are free**: a restart with no changes performs zero embedding calls and completes in ~200 ms (vs ~3.9 s for the initial 12-chunk ingest).
- **Document-level hash is now persisted in both stores**: chunk hashes in Chroma metadata (pre-existing) and `Concept.content_hash` in Neo4j (confirmed directly via `cypher-shell`: e.g. `concepts/bm25.md → 2316cdbedcf0…`).
- **Failure isolation is real**: an unloadable KB fails atomically (no partial store writes) without blocking other KBs or the boot.
- **One production bug was found and fixed** (eager Chroma constructor crashing startup) — the kind only observable with real infrastructure.

## Recommendations

1. Set a real `OPENROUTER_API_KEY` in `.env` and re-run one boot to confirm the OpenRouter embedding path end-to-end (everything else about it is already covered by adapter tests).
2. Consider guarding the per-request store providers (`get_vector_store`) so routes degrade gracefully during store outages (known limitation above).
3. Document for KB authors that renaming a file severs inbound links until the referencing files are updated (edges are path-based).
4. The stray non-project variables in `.env` (NEXTAUTH, POSTGRES, REDIS, MINIO, LANGFUSE…) are harmless now (`Settings` uses `extra="ignore"`) but belong to the Langfuse stack — fine to keep since `docker-compose.yml` hosts that stack too.

## Final State Left Behind

- `knowledge_bases/demo_kb` restored byte-identical from backup (verified: same 9 files).
- Stores reconciled to disk on the final boot: 12 chunks, 9 Concept nodes, 10 edges — matching the pristine first boot.
- Full test suite: **85 passed**, `ruff check` clean.

---
*Report generated by: El Barto*
*Date: 2026-10-07*
