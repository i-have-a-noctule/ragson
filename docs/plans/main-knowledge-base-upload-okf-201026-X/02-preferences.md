# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral (snippets are orientative; implementer decides final code)

## 💬 Q&A and Rationale

### 🏷️ Bundle structure

**Q:** How should one uploaded document map onto the OKF bundle structure?
**A:** Neither "folder per doc" nor "doc = concept" — "create something more smart".
**Decision:** Hybrid topic engine (follow-up question): heading-tree segmentation within a character budget → TF-IDF over all units → deterministic agglomerative clustering into topic folders named from top terms → near-duplicate merge (multi-source concepts) → "Related" links between the most similar concepts; fall back to a heading-tree layout for single small documents or weak clustering.
**Rejected:** Pure topic clustering (awkward folders for small uploads); normalized heading tree only (not smart enough per user).

**Q:** How should spreadsheets be represented?
**A:** Parsed to markdown and "dynamically and smart included" in the bundle.
**Decision:** Sheets are not special-cased structurally: each sheet becomes a heading section whose table blocks enter the same segmentation/clustering pipeline. Oversized tables are split into row ranges with the header row repeated; table-dominant units are typed `reference`.
**Rejected:** Fixed "one concept per sheet/workbook" layouts.

**Q:** Concept typing.
**A:** Heuristic `concept` / `guide` / `reference`; profile gets a `reference` type.
**Decision:** Ordered-step or imperative-list units → `guide`; table-dominant units → `reference`; otherwise `concept`.
**User directive:** "We are going to have more than just this strategy — use a Strategy pattern to add more ways to generate the OKF knowledge base later." → `BundleComposer` ABC with `BundleComposerName` StrEnum; `hybrid_topic` is the first implementation; composer name persisted per knowledge base so regeneration reuses it.

### 🏷️ Formats

**Q:** Formats anydoc does not handle (.md, .txt, .html, images)?
**A:** "Add a layer to handle these formats."
**Decision:** `conversion` SDK family with a routing converter: anydoc (doc/docx/odt/rtf/epub/ppt/pptx/odp/xls/xlsx/ods/csv/pdf), markdownify (html/htm), passthrough (md/markdown/txt), image notice (png/jpg/jpeg/gif/webp/tiff/bmp).

**Q:** Scanned PDFs (anydoc `NeedsOcrError`)?
**A:** "Include for now something where we mention this limitation of images processing."
**Decision:** Images and scanned PDFs produce a `skipped` file outcome with a fixed limitation reason; it is shown in the draft report, in the upload UI hint, and recorded in the bundle's `log.md`. anydoc always runs with `ocr="reject"` (offline, deterministic). If every file is skipped the draft fails with `NoConvertibleDocumentsError`.

### 🏷️ Clustering & libraries

**Q:** TF-IDF + clustering implementation?
**A:** scikit-learn + numpy.
**Decision:** `TfidfVectorizer` + `AgglomerativeClustering(metric="cosine", linkage="average", distance_threshold=…)` behind a `TopicClusterer` port in `rag_sdk/integrations/scikit_learn/`. Determinism enforced by canonical input order, float rounding before clustering, and canonical cluster ordering. scikit-learn is already in `uv.lock` transitively (1.9.1); add it explicitly to a new extra.
**Rejected:** Pure-Python stdlib implementation.

**Q:** HTML converter?
**A:** markdownify.

### 🏷️ Validation

**Q:** Strictness of the OKF gate before publishing?
**A:** okf-schema errors block, okflint if present.
**Decision:** `okf_schema.api.validate_bundle` in-process (moved from dev group to an SDK extra); errors → draft `failed`, warnings kept in the report. `okflint validate --json` runs as a subprocess with a generated per-draft manifest when `shutil.which("okflint")` resolves; its `error`-severity diagnostics also block.

### 🏷️ Lifecycle & storage

**Q:** Keep original uploads?
**A:** Keep, hidden from the loader.
**Decision:** Originals live **outside** the bundle in `data/knowledge_base_uploads/<id>/originals/` (an uploaded `.md` original inside the bundle would be read as a concept by `OKFKnowledgeBaseLoader` and both validators). `sources[].resource` uses the URI form `upload://<id>/<file_name>` so okf-schema W13 skips it.

**Q:** Lifecycle scope?
**A:** Create from upload, add documents, delete uploaded KB, preview before publish (all four).

**Q:** Auto-ingest after publish?
**A:** No — manual build via the existing "Build an index" form.

**Q:** Adding documents later?
**A:** Full deterministic regeneration from all originals; concept paths may move; ingestion's content-hash diff handles changes.

**Q:** Upload limits?
**A:** 25 MB/file, 50 files, 200 MB total; configurable in `Settings`; 413 on violation.

**Q:** UI placement?
**A:** New route `/knowledge-bases/new` wizard; the Knowledge bases page gets "New knowledge base" plus per-KB "Add documents" / "Delete" actions for uploaded KBs.

### 🏷️ Agent-decided (not asked)

- Endpoints nest under the existing `knowledge_bases` router as a singular draft resource `/knowledge-bases/{knowledge_base_id}/draft` (one active draft per KB) — avoids a new router/feature folder and the `/{id}` path-segment collision a `/knowledge-bases/drafts/...` prefix would cause.
- Knowledge base id = slug of the user-typed name (`^[a-z0-9][a-z0-9_]{0,39}$`, hyphens/spaces → `_`), validated server-side; the frontend mirrors the slug rule for the URL.
- `origin: "built_in" | "uploaded"` derived from the presence of `upload.json`.
- Draft job state is in-memory (like `IndexBuildRegistry`); stale `draft/` folders are removed on boot.
- `generated.at` comes from the request (upload time), never from the composer, so the composer is a pure function of its inputs.
