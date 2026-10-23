# Implementation Tasks

## Task Breakdown

### 1. Dependencies & contracts ([spec](06-implementation/01-dependencies-and-contracts/spec.md))
- [x] Add the `anydoc`, `html`, `topic-clustering` and `okf-validation` extras to rag-sdk with `uv add --package rag-sdk --optional …`
- [x] Add `markdown-it-py` to the rag-sdk base dependencies and `python-multipart` to rag-server
- [x] Add the new extras to `all`, and move `okf-schema` out of the root `dev` group
- [x] Extend `.importlinter` with the new families and vendor modules
- [x] Add the `reference` type to `okf-base.yaml`
- [x] Add the upload settings to `Settings` and `.env.example`

### 2. SDK: conversion family ([spec](06-implementation/02-sdk-conversion/spec.md))
- [x] `S/conversion/{base,schemas,errors,formats,markdown_blocks}.py`
- [x] The `converters/passthrough.py`, `converters/image_notice.py` and `converters/routing.py` converters
- [x] `integrations/anydoc/document_converter.py`, which maps anydoc's blocks and errors
- [x] `integrations/markdownify/html_converter.py`
- [x] Fakes in `S/testing/conversion.py`

### 3. SDK: authoring family ([spec](06-implementation/03-sdk-authoring/spec.md))
- [x] `S/authoring/{base,schemas,errors,clustering,validation}.py` (the ports)
- [x] `segmentation.py`: heading-tree units within a budget, table row-range splits, small-unit merging
- [x] `concept_typing.py`: the guide/reference/concept heuristics
- [x] `slugs.py`, `descriptions.py`
- [x] `composers/hybrid_topic.py`: the topic layout and the heading-tree fallback, duplicate merging, related links, indexes and log
- [x] `okf_writer.py`: writes a deterministic bundle with flow-style frontmatter
- [x] `okflint_manifest.py`: the per-draft manifest
- [x] `validators/okflint_cli.py`
- [x] Fakes in `S/testing/authoring.py`

### 4. SDK: topic clustering integration ([spec](06-implementation/04-sdk-topic-clustering/spec.md))
- [x] `integrations/scikit_learn/topic_clusterer.py`: TF-IDF, average-linkage cosine clustering, c-TF-IDF terms, silhouette
- [x] Canonical label ordering and float rounding

### 5. SDK: OKF validation integration ([spec](06-implementation/05-sdk-okf-validation/spec.md))
- [x] `integrations/okf_schema/bundle_validator.py`: wraps `validate_bundle` and maps each `Finding` to a `ValidationFinding`

### 6. Server: knowledge base drafts ([spec](06-implementation/06-server-knowledge-base-drafts/spec.md))
- [x] `R/application/knowledge_base_drafts/{schemas,errors,storage,registry,factory,service}.py`
- [x] Streamed upload with limits, filename sanitizing and slug validation
- [x] Draft pipeline: convert → compose → write → validate → ready, with a settling `finally`
- [x] Publish: atomic swap under `reindex_lock`, persist the originals and update `upload.json`
- [x] Discard the draft, delete the knowledge base, and clean up stale drafts on boot
- [x] Wire `composition.py` (getters and `app.state`)
- [x] `R/api/knowledge_bases/{router,schemas,dependencies}.py`: the routes and error mapping
- [x] Add `KnowledgeBaseInfo.origin`, plus the `forget_*` helpers in the knowledge_bases and indexes modules

### 7. Frontend: knowledge base authoring ([spec](06-implementation/07-frontend-knowledge-base-authoring/spec.md))
- [x] `pnpm generate:api`, then add the type aliases to `model/knowledge-base-draft-types.ts`
- [x] `model/knowledge-base-slug.ts`, `model/upload-limits.ts`, `model/draft-tree.ts`, `model/conversion-limitations.ts`
- [x] `api/knowledge-base-draft-queries.ts` (polling) and `api/knowledge-base-draft-mutations.ts` (multipart)
- [x] `ui/KnowledgeBaseCreatePage.tsx`, `DocumentDropZone.tsx`, `DraftProgress.tsx`, `DraftPreview.tsx`, `DraftFileOutcomes.tsx`, `ValidationReport.tsx`
- [x] `ui/KnowledgeBaseActions.tsx`, plus the "New knowledge base" link on `KnowledgeBasesPage`
- [x] `routes/knowledge-bases/new.tsx` (zod search `{ knowledgeBaseId? }`)
- [x] Add the new statuses to `shared/api/polling.ts` `ACTIVE_STATUSES`
- [x] Export the new pieces from `features/knowledge-bases/index.ts`, update `project-architecture.md` (folder tree and routes), and run `make check`

### Post-Implementation Quality Gate
- [x] Run a two-subagent quality pass over the recently applied change:
  - [x] **Bug sweep:** launch a subagent to search the modified code for possible bugs, issues and inconsistencies (logic errors, edge cases, broken contracts, dead code, regressions). Report concrete findings as `file:line` references.
  - [x] **Polish:** launch a subagent that invokes the `codebase-change` skill and applies the polish DIRECTLY to the changed files: delete unnecessary comments, make the code self-explanatory, give every variable an obvious purpose, maximize readability and maintainability, and remove unnecessary complexity. It also resolves any real issues the bug sweep surfaced.

## Task Order

```
1 deps/contracts ──▶ 2 conversion ──┐
                 ├─▶ 4 sklearn ─────┼─▶ 3 authoring ──▶ 6 server ──▶ (generate:api) ──▶ 7 frontend ──▶ quality gate
                 └─▶ 5 okf-schema ──┘
```
Task 3 defines the ports that tasks 4 and 5 implement. Write the `clustering.py` and `validation.py` ports first, after which tasks 3, 4 and 5 can proceed in parallel.

## Implementation Notes (deviations from the plan)

- **Knowledge base ids are capped at 37 characters** (`^[a-z0-9][a-z0-9_]{0,36}$`), not 40. Longer ids are truncated inside `collection_name_prefix_for`, so two ids could share a vector collection prefix. The collision check compares collection prefixes, includes the ids reserved by in-flight drafts, and runs again at publish.
- **`KnowledgeBaseOrigin` lives in `application/knowledge_bases/schemas.py`**, because it describes a knowledge base. The drafts domain imports it.
- **Upload size is enforced before parsing** by `api/knowledge_bases/upload_limits.py` (ASGI middleware), because FastAPI spools the whole multipart body before any dependency runs. A missing `Content-Length` returns 411 and an oversized body returns 413. Per-file and total limits are enforced again while copying.
- **No `UploadLimits` DTO and no `get_upload_limits`.** The service reads the limits from `Settings`.
- **`KnowledgeBaseDraftService` is a class**, not free functions. `get_knowledge_base_draft_service` builds it. The convert, compose and validate pipeline is in `pipeline.py`. The filesystem publish and the boot recovery are in `publishing.py`.
- **Anydoc detects every format from the file content**, except CSV, where `"csv"` is passed explicitly. Legacy `.xls` and the macro-enabled variants therefore work without a hardcoded format map.
- **HTML decoding uses BeautifulSoup's own charset detection** instead of `charset_normalizer`, which is not a declared dependency. `pyyaml` was added explicitly, because the passthrough converter catches `yaml.YAMLError` for malformed front matter.
- **Stop words reuse `rag_sdk.retrieval.stopwords`**, so there is no new `stop_words.py`. TF-IDF keeps accents so that Spanish folder titles stay readable; slugs strip them.
- **`DocumentBlock.items`**: list blocks carry their items, so concept typing does not parse the Markdown again.
- **`MAX_UNITS = 2000`**, not 5000, because the dense similarity matrix is held as Python tuples.
- **`write_okf_bundle` is a function**, not a stateless `OKFBundleWriter` class.
- **Converted Markdown is stored as `<file_name>.md`**, not `<stem>.md`, so `a.docx` and `a.pdf` cannot collide.
- **Leftover singletons are grouped by counting document terms**, not with an extra clusterer call.
- **Heading-tree fallback**: a document with a single concept, or a section with a single unit, sits at the parent level instead of in a folder with one concept.
- **Relative `.md` links inside uploaded documents are unlinked** in concept bodies. They would point at files that do not exist in the bundle.
- **Graph-store cleanup on delete is best-effort.** When the graph store is unreachable, cleanup is deferred and bootstrap prunes the graph later. Vector-store failures still return 503.
- **Publish and delete also hold the per-knowledge-base ingest lock** (`ingest_lock_for`), so they never race an index build or an ingest.
- **The registry forgets a published draft**, so "Add documents" works right after publishing.
- **An unavailable validator produces a warning finding** instead of failing the draft. This covers an okflint timeout, a crash or unreadable JSON.
- **Multipart typing**: `useStartDraft` casts `File[]` once. The cast is documented in `project-architecture.md` rule 17.
- **The polish pass removed unused fakes** (`FakeDocumentConverter`, `FakeBundleValidator`). `FakeTopicClusterer` is used by the tests and stays.
- **Bug-sweep fixes**:
  - zero-unit documents and numeric tables no longer crash the composer
  - control characters in titles are stripped from the YAML front matter
  - source slicing no longer splits on `\x0b`
  - file names are capped at 150 characters
  - an interrupted publish is restored on boot
