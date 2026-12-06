# Format-aware knowledge, chunk breadcrumbs and two new agent tools

> "We spent six months building a semantic search engine, then fed it a spreadsheet one pipe character at a time."
> - El Barto

## Overview

**Request**: Use a different knowledge and chunk strategy for each file format. CSV and Excel files get a custom table strategy: one semantic "table profile" chunk with a table id, plus an agent tool that runs read-only SQL on the original table. Chunks get an optional breadcrumb. A second agent tool reads a whole document from the breadcrumb. The user can turn on and off each new piece, so that experiments can compare configurations. Every piece is modular.

**Created**: 2026-12-06

## What

- **Format families.** Each `DocumentFormat` belongs to one family: `prose` or `tabular`. A knowledge base selects one strategy for each family. Today only `tabular` has a choice: `table_profiles` (new, the default) or `rows_as_text` (the current behaviour).
- **Table profiles.** Knowledge generation turns each CSV file and each Excel sheet into one table. Each table gets one concept that describes it: its columns, types, ranges, top values and sample rows, plus an optional LLM paragraph. The rows go into a read-only SQLite file for each knowledge base. The rows do not go into the bundle.
- **Chunk routing.** A chunker router selects a chunker for each concept kind. A table-profile concept is always one chunk. Prose concepts use the chunker of the index.
- **Breadcrumbs.** A new chunking toggle, `include_breadcrumb`, adds a line such as `q3-sales-review.pptx › Regional results` to the top of each chunk. The breadcrumb is also stored in a typed field, `Chunk.breadcrumb`. The index id gets a `-breadcrumb` suffix, so two indexes can be compared.
- **Pluggable agent tools.** The agentic loop gets an `AgentTool` ABC with one file for each tool. Two new tools are added:
  - `read_document`: returns the converted markdown of one original document. It is for prose documents only.
  - `query_table`: runs one read-only `SELECT` on one stored table.
- **Gating.** Two new architecture toggles, both on by default, control the new tools:
  - The agent gets `read_document` only when its toggle is on AND the index of the query has breadcrumbs.
  - The agent gets `query_table` only when its toggle is on AND the knowledge base has stored tables.

## Why

A real run of the pipeline on the test files showed that the current strategy adds noise for tables:
- A CSV file of 150 rows became 4 concepts of 40 rows each.
- `recursive` produced 11 of 15 table chunks with no header row.
- `fixed_size` cut 15 of 19 chunks inside a row.
- The embedding model received rows such as `| EXP-1010 | 2026-10-31 | ... |` with no column names and no file name.

Semantic search cannot match these chunks to a question. An LLM also cannot do arithmetic on 40-row fragments. A table needs a description for search and SQL for the numbers.

Chunks of prose documents also lose their place. A chunk does not say which file or which section it comes from.

## Impact

- **SDK:** two new families (`tables`, `source_documents`), a format-routing layer in `authoring`, a chunker router in `chunking`, and a new `strategies/agent_tools` package.
- **Server:** the draft pipeline, the upload manifest, the publish step and the strategy factory change.
- **Record format:** the record format goes to version 3 and the chunking algorithm goes to version 2. Every index re-embeds one time on its next ingest.
- **UI:**
  - The Organise step gets a "Tables" choice.
  - The Chunking step and the Re-index form get a breadcrumb toggle.
  - The agentic architecture lists the new toggles.
  - The run viewer names the new tools.

## Flow

```mermaid
flowchart LR
  U[Uploaded files] --> C[RoutingDocumentConverter]
  C --> R{FormatFamily}
  R -- prose --> P[Bundle composer<br/>hybrid_topic / agentic]
  R -- tabular + table_profiles --> T[TableProfileAuthor]
  R -- tabular + rows_as_text --> P
  T --> TC[Table-profile concepts]
  T --> DB[(tables.sqlite3<br/>read-only)]
  P --> B[OKF bundle]
  TC --> B
  B --> CR{ChunkerRouter}
  CR -- table profile --> W[whole_doc: 1 chunk]
  CR -- prose --> X[index chunker<br/>+ optional breadcrumb]
  W --> V[(Vector index)]
  X --> V
  V --> A[Agentic loop]
  A -- query_table --> DB
  A -- read_document --> M[converted/*.md]
```

## Watch out

> [!WARNING]
> Bump the record format to 3 and the chunking algorithm to 2 in the same unit as the `Chunk.breadcrumb` field. Each collection re-embeds one time on its next ingest, which costs provider calls.

> [!WARNING]
> Regenerate `schema.gen.ts` in each unit that changes a wire schema. The pre-push hook fails when the generated file is not in sync.

> [!WARNING]
> Never open `tables.sqlite3` in write mode from the strategy side. Agent SQL comes from an LLM and is untrusted input.
