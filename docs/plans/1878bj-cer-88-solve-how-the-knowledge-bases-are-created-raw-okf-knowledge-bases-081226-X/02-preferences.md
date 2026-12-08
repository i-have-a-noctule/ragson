# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🧱 Shape of the knowledge base

**Q:** What should one uploaded file become in the new knowledge base?
**A:** One file, one concept.
**Decision:** The original stays byte for byte. One generated metadata `.md` sits next to it. Creation never splits a file; the chunkers split at index time.
**Rejected:** Keep sections as concepts: it still writes a modified copy of each document.

**Q:** Where should the parsed Markdown of each original live?
**A:** Hidden cache in the knowledge base.
**Decision:** `<kb>/.parsed/<relative path>.md`. OKF excludes dot folders, so validators and other OKF readers ignore it. The loader joins each metadata file with its parse.
**Rejected:** Body of the metadata file: the bundle would hold a converted copy of each document. Outside the knowledge base: the knowledge base is no longer self-contained.

**Q:** Should the originals move into the knowledge base folder?
**A:** Yes, and the knowledge base holds the only copy.
**Decision:** `knowledge_base_uploads/<id>/` keeps only `upload.json` and `draft/`. Its `originals/`, `converted/` and `tables.sqlite3` go away.
**Rejected:** Keep a second copy in uploads: two copies can drift.

**Q:** What name should the metadata file of an original get?
**A:** The full original name plus `.md` (`budget-2026.xlsx.md`).
**Decision:** No clash between `report.pdf` and `report.docx`. The metadata file path is the concept path.
**Rejected:** Stem only: same-stem files clash.

**Q:** Which OKF version should new knowledge bases declare?
**A:** 0.3.
**Decision:** The root `index.md` declares `okf_version: "0.3"` with `title` and `description`. `okf-base.yaml` moves to 0.3. Non-`.md` files are assets. Links resolve from the folder of the file.
**Rejected:** Stay on 0.2: assets are outside the 0.2 text.

### 🗂️ Organisers

**Q:** How should the folder structure be decided?
**A:** The organiser proposes folders.
**Decision:** Keep the two organisers (Agentic, Local clustering). Each one places whole files into folders and writes metadata. Files move unchanged.
**Rejected:** Keep the folders of the upload: uploads today are a flat list of files.

**Q:** What should the organiser do when two files look like duplicates?
**A:** Keep both and report it.
**Decision:** Never drop a file. The draft lists each pair as a `ValidationFinding` with `WARNING` severity, so the review step shows it. No Related link is added for this reason.
**Rejected:** Keep both and link them: the link hides the problem from the user.

**Q:** Which metadata should the Agentic organiser write for each file?
**A:** Title, description, tags, type, Related links, a short summary body and folder intros.
**Decision:** One LLM call plans folders with an intro line each. One LLM call per batch of files writes the rest. The summary is the body of the metadata file, under the Related section.
**Rejected:** None.

### 🧮 Index build

**Q:** Which text should the indexes chunk and embed?
**A:** The parse only.
**Decision:** `ConceptDoc.body` is the parse. The summary is `ConceptDoc.summary`. It shows in the Files tab and in `read_concept`, and it never becomes a chunk.
**Rejected:** Parse plus a summary chunk: answers could cite generated text.

**Q:** What happens to spreadsheets at creation?
**A:** Keep the sheet unchanged and add the metadata file. Write nothing to SQLite at creation.
**Decision:** Rows and profiles are index data. The index build creates them.
**Rejected:** Profile at creation: the knowledge base is raw material.

**Q:** Where should the table strategy be chosen?
**A:** Per index, in the index builder.
**Decision:** `ChunkingConfig` gets `tabular_strategy`. It is part of the index id and of the fingerprint. The tables database is scoped to one index, so two indexes can compare both strategies.
**Rejected:** Once per knowledge base: it blocks a comparison of the two strategies.

**Q:** What happens to images and scanned PDFs?
**A:** Keep them as assets with no index.
**Decision:** They get a metadata file (title from the file name) and no parse. They show in the Files tab and give no chunks.
**Rejected:** Reject them at upload.

### 🖥️ Preview and import

**Q:** How should the Files tab show one file?
**A:** A tree of originals with a preview.
**Decision:** The tree lists the originals in their folders, plus `index.md` and `log.md`. A selected file shows its metadata, then the parsed Markdown, and a Download original action.
**Rejected:** A tree that lists the originals and the metadata files as separate entries.

**Q:** What should the OKF import accept?
**A:** Assets too.
**Decision:** Keep every file of the bundle unchanged. Parse each asset that a metadata file names in `resource`. Keep `.md` concepts as they are.
**Rejected:** No change: imported bundles with assets lose their files.

### 🔁 Migration

**Q:** What happens to the knowledge bases in the old layout?
**A:** Rebuild them from their originals on boot.
**Decision:** On boot, an uploaded knowledge base with `uploads/<id>/originals/` is rebuilt once in the new layout, with its stored organiser, then its default index is rebuilt. Built-in and imported knowledge bases stay as they are.
**Rejected:** Leave them as legacy. Rebuild on a user action.

## 🤖 Agent decisions (no question asked)

- A metadata file links to its original with `resource: <file name>`, relative to its own folder (OKF 0.3).
- `sources` keeps one entry with `resource: <file name>` and `id: src-1`, so breadcrumbs and `source_ids` keep working.
- The draft step names become `converting`, `planning_folders`, `cataloguing`, `clustering`, `writing`, `validating`. `segmenting`, `assembling` and `profiling_tables` leave KB creation. `profiling_tables` moves to the index build.
- The Agentic table subject paragraph is replaced by the summary of the metadata file of the sheet.
- `hybrid_topic` stays as the server default organiser and works on whole files.
- The parse cache is written with the conversion. A missing parse at index time is converted again from the original.
