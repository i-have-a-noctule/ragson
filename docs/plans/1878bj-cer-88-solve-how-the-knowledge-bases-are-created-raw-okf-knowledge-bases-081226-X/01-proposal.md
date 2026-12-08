# Raw OKF knowledge bases (CER-88)

> "We built a library that rewrites every book on the way to the shelf. Now we are going to try shelving the books."
> - El Barto

## Overview

**Request**: Solve how the knowledge bases are created. The files that the user uploads must stay exactly as they are. The knowledge base is those files in an Open Knowledge Format (OKF) folder structure, with an `index.md` in each folder and generated metadata only. Parsing to Markdown exists only for the preview and, later, for the index build.

**Created**: 2026-12-08

**Linear**: CER-88. **Branch**: `1878bj/cer-88-solve-how-the-knowledge-bases-are-created`.

## What

A knowledge base becomes the raw material for the indexes:

- Each uploaded file stays byte for byte, inside an OKF folder of the knowledge base.
- Next to each file, a generated metadata file `<file name>.md` holds the OKF frontmatter, a short summary and Related links.
- Each folder has an `index.md`. The root has `index.md` (`okf_version: "0.3"`) and `log.md`.
- A hidden parse cache `.parsed/<path>.md` holds the Markdown of each file. OKF ignores dot folders, so the bundle stays clean.
- The organisers (Agentic, Local clustering) choose a folder and write metadata. They never split, merge, drop or rewrite a file.
- Spreadsheet rows, table profiles and the table strategy move to the index build.

## Why

Today, one upload becomes many generated concept files:

- The segmentation splits each document by heading and size.
- The assembly replaces the H1 and rebuilds tables.
- The organisers merge or drop duplicate sections.
- The table strategy replaces a spreadsheet with a profile.

The published knowledge base holds only this generated Markdown. The originals sit outside it. A user who compares RAG pipelines needs one fixed source of truth, so that each index compares chunking and retrieval, not two different rewrites of the documents.

## Impact

- `rag_sdk.knowledge`: the loader reads metadata files plus the parse cache. `ConceptDoc` gets `asset_path` and `summary`.
- `rag_sdk.authoring`: a new asset bundle writer and per-file organisers. Segmentation and bundle assembly stop being used at creation.
- `rag_server` drafts: the draft bundle holds the originals. Publishing moves the whole bundle. Uploads keep only the manifest and the draft.
- Index build: a new table strategy field and a `profiling_tables` step. The tables database is scoped to an index.
- Boot: each legacy uploaded knowledge base is rebuilt once from its originals.
- Web UI: the Organise step loses the table cards. The Files tab shows the originals with a preview and a download. The index builder asks the table strategy.

## Flow

```mermaid diff [Knowledge base creation]
 flowchart LR
   U[Uploaded files] --> C[Convert to Markdown]
-  C --> S[Split into sections]
-  S --> O[Organiser: folders, titles, merge duplicates]
-  O --> W[Write concept .md files]
-  W --> KB[(KB: generated .md only)]
-  U --> X[(uploads/originals, outside KB)]
+  C --> P[(KB/.parsed cache)]
+  C --> O2[Organiser: folder + metadata per file]
+  U --> KB2[(KB: originals unchanged)]
+  O2 --> M[metadata .md + index.md per folder]
+  M --> KB2
   KB2 --> I[Index build: tables, chunks, embeddings]
```

```text
data/knowledge_bases/acme/
├── index.md                     okf_version "0.3", title, description
├── log.md
├── .parsed/                     hidden, derived, rebuildable
│   └── finance/budget-2026.xlsx.md
├── finance/
│   ├── index.md                 * [Budget 2026](budget-2026.xlsx.md) - ...
│   ├── budget-2026.xlsx         original bytes
│   └── budget-2026.xlsx.md      type, title, tags, resource, summary, Related
└── leave-policy/
    ├── index.md
    ├── handbook.pdf
    └── handbook.pdf.md
```

## Watch out

> [!WARNING]
> Keep the concept path equal to the metadata file path. Chunk ids, graph nodes, testset `expected_source_paths` and the agent tools all key on it.

> [!WARNING]
> Expect old testsets of a rebuilt knowledge base to lose their expected sources. Their paths point at split concepts that no longer exist, and `existing_concept_paths` drops them.

> [!WARNING]
> Expect provider cost on the first boot. Each legacy uploaded knowledge base is rebuilt and its default index is embedded again.
