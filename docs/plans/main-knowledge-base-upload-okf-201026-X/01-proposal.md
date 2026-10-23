# User-Uploaded Knowledge Bases as OKF Bundles

> "Everyone wants a knowledge base. Nobody wants to admit their knowledge is 40 PDFs titled `final_v3_REAL.docx`."
> - El Barto

## Overview

**Request**: Let users create their own knowledge base on the Knowledge bases screen by uploading documents (PDF, Word, Excel, PowerPoint, HTML, text, …). Every document is converted to Markdown with deterministic code (anydoc), organised automatically into an Open Knowledge Format (OKF 0.2) bundle with a sensible structure, and validated with the OKF tooling before it is published.

**Created**: 2026-10-20

## What

- **Upload → draft → preview → publish.** The user names a knowledge base and drops files. A background job then:
  1. converts the files to a common block model and to Markdown,
  2. composes an OKF bundle,
  3. validates it with `okf-schema` (and `okflint` when it is installed),
  4. shows the generated tree and the validation report for review.
  
  Publishing moves the bundle into `data/knowledge_bases/<id>/`. Indexing stays manual, through the existing "Build an index" form.
- **Add documents** to an uploaded knowledge base. The originals are kept, so the whole bundle is regenerated deterministically from every source.
- **Delete** an uploaded knowledge base. This removes the bundle, the originals, every vector index, the graph and the dataset assignments. Built-in knowledge bases (`noctule_corp`) are protected.
- **Composer strategies.** The OKF structure is produced by a `BundleComposer`, which follows the SDK's family/strategy pattern. The first one is `hybrid_topic`; later composers plug in through `BundleComposerName`.
- **Format layer.** A `DocumentConverter` family routes each file by format:
  - anydoc for office files, PDF, EPUB and CSV
  - markdownify for HTML
  - passthrough for `.md` and `.txt`
  - an explicit limitation notice for images and scanned PDFs, because OCR is not supported yet

## Why

Today a knowledge base is a hand-authored OKF folder on disk, and the only one is `noctule_corp`. To try the RAG strategies on their own data, users currently have to write OKF Markdown by hand. The tricky part is not converting files but **structuring** the content: one folder per document, or one concept per document, produces bad retrieval units. A deterministic topic engine fixes that. It segments documents by their headings within a size budget, clusters the segments across documents into topic folders, merges duplicates, types each concept and links related ones.

## Impact

- **SDK:**
  - new families `conversion` and `authoring`
  - new integrations `anydoc`, `markdownify`, `scikit_learn`, `okf_schema`
  - new optional extras
  - `markdown-it-py` becomes a base dependency
- **Server:**
  - new application domain `knowledge_base_drafts` (registry, service, storage, factory)
  - multipart upload endpoints under `/knowledge-bases/{id}/draft`
  - `DELETE /knowledge-bases/{id}`
  - an `origin` field on `KnowledgeBaseInfo`
  - new upload limit settings
- **Frontend:**
  - new route `/knowledge-bases/new`
  - draft queries and mutations with polling
  - a wizard UI (drop zone, progress, preview tree, validation report)
  - per-knowledge-base actions on the existing page
- **Nothing changes** for ingestion, retrieval or the strategies. A published bundle is a normal OKF folder, which the existing `OKFKnowledgeBaseLoader` reads.

## Flow

```
 Browser (/knowledge-bases/new)                 rag_server                                     disk
 ─────────────────────────────                  ──────────                                     ────
 name + files ──POST multipart /knowledge-bases/{id}/draft──▶ stream + size check ──▶ uploads/<id>/draft/originals/
        ◀──202 {status: pending}──                  │
                                                    ▼  background task (to_thread)
                                          DocumentConverter (routing)
                                            anydoc | markdownify | passthrough | image notice
                                                    ▼  ConvertedDocument[]  ──────────────▶ uploads/<id>/draft/converted/*.md
                                          BundleComposer (hybrid_topic)
                                            segment → TF-IDF → cluster → dedupe → type → link
                                                    ▼  ComposedBundle
                                          OKFBundleWriter ───────────────────────────────▶ uploads/<id>/draft/bundle/
                                          BundleValidators (okf-schema, okflint?)
                                                    ▼
 poll GET …/draft  ◀── status: ready (tree, report, file outcomes)
 preview concept   ──GET …/draft/files/{path}──▶
 Publish ──POST …/draft/publish──▶ atomic swap ──────────────────────────────────────────▶ knowledge_bases/<id>/
                                                                                         uploads/<id>/originals/, upload.json
 (later) Build an index ── existing POST /knowledge-bases/{id}/indexes
```
