# Risks & Mitigations

## Technical Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Clustering quality is bad on real uploads: one giant folder, or many singletons | high | All tuning lives in `HybridTopicComposerConfig`. The silhouette gate falls back to the heading-tree layout. Folders that get too big are re-clustered (depth ≤ 2), and singletons are attached to their nearest cluster. The `layout` field in the draft shows which path was taken. |
| Determinism breaks: the same files produce a different bundle (float ties, set iteration, timestamps) | high | Canonical sort keys everywhere. Floats are rounded to 6 decimals before clustering, and labels are canonicalised by their smallest member key. `generated_at` is injected by the server, never computed by the composer. There are no `set` iterations in output paths. |
| anydoc 0.x changes its Markdown output between releases | med | Pin `firecrawl-anydoc==0.2.4`. Regeneration is only ever triggered by a user action, so an upgrade never silently rewrites published bundles. |
| anydoc gives no page numbers or document metadata, so citations are file-level only | low | `SourceCitation` cites the file. Heading paths keep the location readable. Page-level citation is left for later. |
| okflint is unavailable at runtime (it needs Python ≥3.12 and the project runs 3.11.11) | med | The validator is optional and detected with `shutil.which`. okf-schema always runs. `KnowledgeBaseDraft.validators_run` lists the validators that ran, so the UI can show "okflint not installed". |
| A generated bundle trips validator warnings (W7 block lists, W10 actor, W13 resource, S204 date format) | med | `okf_writer` emits flow-style lists, `generated: {by: process:rag-sdk/hybrid_topic, at: …Z}`, `upload://` resources and no `stale_after`. Every generator output is shaped to produce zero warnings. |
| scikit-learn memory/CPU on large uploads (n² similarity matrix) | med | The upload limits cap the input. A unit cap (`MAX_UNITS = 5000`) fails the draft with `CompositionTooLargeError` before clustering. The work runs in `asyncio.to_thread`, so the event loop stays free. |
| Multipart uploads spool to memory or disk without limits | med | Copy in 1 MiB chunks to the draft folder while counting bytes, and abort with 413 the moment a limit is crossed. Check `Content-Length` up front when it is present. |
| Path traversal through uploaded filenames or the draft file preview | high | `sanitize_file_name` keeps only the basename and `[A-Za-z0-9._-]`, deduplicates names, and rejects empty names. The preview resolves the path and requires `is_relative_to(draft/bundle)`. |

## Integration Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Bootstrap or a store switch runs during a publish and prunes or ingests a half-written folder | high | Publish under `app.state.reindex_lock`. It writes to a hidden `.<id>.publishing` folder (which `available_knowledge_bases` skips), then calls `os.replace`. |
| Add-documents regeneration moves concept paths, so `expected_concept_paths` in datasets go stale | med | This is accepted by the user's choice of full regeneration. `select_experiment_cases` already drops expected paths that no longer exist. The draft preview makes path changes visible before publishing. |
| Delete leaves stale references in history and experiments | low | History and experiments are records of the past and are left untouched. Dataset assignments are removed. |
| Deleting while an index build is running | med | `DELETE` returns 409 when `IndexBuildRegistry.builds_for(id)` has any build still `BUILDING`. |
| Mistaking a built-in knowledge base for an uploaded one | high | The origin is `uploaded` only when `uploads/<id>/upload.json` exists. Delete, add-documents and publish all check it. |
| The pre-push hook fails because `schema.gen.ts` is stale | low | Run `pnpm generate:api` in the frontend task and commit the result. |
| Polling stops immediately on the new statuses | med | Add `converting`, `composing`, `validating` and `publishing` to `ACTIVE_STATUSES`. `ready` is intentionally terminal. |
| Ids collide in vector collection naming (`collection_name_prefix_for` truncates to 52 characters, and `startswith` pruning) | med | The slug regex `^[a-z0-9][a-z0-9_]{0,39}$`. An id that is a prefix of an existing id plus `_` is rejected with `KnowledgeBaseIdConflictError`. |

## Edge Cases Identified

- Every uploaded file is skipped or failed (for example, only images): the draft fails with `NoConvertibleDocumentsError`, and the file outcomes still list a reason for each file.
- A document has no headings at all: it is segmented by paragraphs into budget-sized parts titled `"<doc title> (part n)"`.
- A single short document: the heading-tree fallback applies, and a bundle with one concept is still valid.
- Two files with identical bytes: the second is reported as a duplicate (`status=skipped`, `error="duplicate of <file_name>"`) and not composed twice.
- In add mode, a file name collides with an existing original: the new file gets a `-2` suffix. Identical bytes are reported as a duplicate.
- The same heading appears in many documents ("Introduction"): titles are qualified as `"<doc title>: Introduction"`, and the units are merged only when their content similarity is ≥ `duplicate_similarity`.
- Spreadsheets with an empty header row: the column header is `Column n`.
- Very wide tables: kept as they are. Splitting is by rows only.
- A CSV in a non-UTF-8 encoding: the bytes are passed to anydoc as `"csv"`. A decode error becomes `status=failed`.
- Encrypted or password-protected files: `EncryptedError` becomes `status=failed`, with the error "file is encrypted".
- The server restarts mid-draft: the in-memory job is lost, and `discard_stale_drafts` removes `uploads/*/draft/` on boot. The UI then shows 404 "no draft", and the user re-uploads.
- A user creates a draft for a new id, abandons it, and another draft for the same id is posted: 409 while it is active. A `ready` or `failed` draft can be discarded with `DELETE …/draft`, and posting again replaces a `failed` draft.
