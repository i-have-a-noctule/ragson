# User Preferences & Decisions

## 👤 Configuration Preferences

- **Context Level**: Moderado
- **Participation Level**: Equilibrado
- **Detail Level**: Neutral

## 💬 Q&A and Rationale

### 🏷️ Format strategy

**Q:** At which stage do CSV and Excel files get their own strategy?
**A:** Generation + chunking.
**Decision:** Knowledge generation turns each table into one table-profile concept with a table id. A chunker router keeps each profile as one chunk. The bundle holds no row concepts.
**Rejected:** Chunking only. The bundle would keep the row noise.

**Q:** Where does the user choose the strategy for each file format?
**A:** Per knowledge base.
**Decision:** The Organise step shows a "Tables" choice: `table_profiles` or `rows_as_text`. `UploadManifest.tabular_strategy` stores it. The default is `table_profiles`.
**Rejected:** A fixed strategy. The user could not compare the new strategy against the current one.

**Q:** For an Excel workbook, what is one table?
**A:** One table per sheet.
**Decision:** Each sheet gets its own table id and profile concept. A sheet with fewer than two named columns goes to the prose path.
**Rejected:** One table per workbook. The profile would mix unrelated sheets.

**Q:** How do existing knowledge bases with CSV or Excel files migrate?
**A:** On the next draft.
**Decision:** No migration on boot. A draft converts all the originals again, so the next draft applies the saved strategy. A manifest without the field reads as `table_profiles`.
**Rejected:** Automatic migration on boot. It changes bundles that the user did not touch, and it costs provider calls.

### 🏷️ Tables and SQL

**Q:** Which SQL engine runs the read-only queries?
**A:** SQLite from the standard library.
**Decision:** At publish, the draft pipeline writes one `tables.sqlite3` file for each knowledge base. The query side opens it with `mode=ro`, `PRAGMA query_only`, an authorizer that allows only reads, one statement, a row cap and a time cap. No new dependency.
**Rejected:** DuckDB. It adds a native dependency, and reading XLSX needs an extension that downloads at runtime.

**Q:** How does the table-profile chunk describe the table?
**A:** A template plus an optional LLM paragraph.
**Decision:** `TemplateTableDescriber` always writes the profile. When the knowledge base has a language model, `LanguageModelTableDescriber` adds one paragraph about the subject of the table.
**Rejected:** Template only, because it has less natural language for semantic matches. LLM only, because it costs more and can invent facts.

**Q:** When does the agent get the SQL tool?
**A:** When its toggle is on and the knowledge base has stored tables.
**Decision:** The breadcrumb setting does not gate `query_table`. The profile chunk carries the table id.
**Rejected:** Also requiring breadcrumbs. The table id does not depend on breadcrumbs.

### 🏷️ Breadcrumbs and document reading

**Q:** Where does the breadcrumb go?
**A:** Into the text as a prefix, and into a typed field.
**Decision:**
- The breadcrumb is the first line of the embedded chunk text.
- `Chunk.breadcrumb` stores it in a typed field.
- The record format goes to version 3.
- The index id gets a `-breadcrumb` suffix.
**Rejected:** A text prefix only, because the UI and the tools would have to parse it from the text. A field only, because retrieval quality would not change.

**Q:** What does `read_document` return?
**A:** The converted markdown, for prose documents only. It is not available for CSV or Excel files.
**Decision:** The tool reads `converted/<file_name>.md`, which is cut to the character limit. For a tabular file, the tool refuses and names the table ids, so that the agent uses `query_table`.
**Rejected:** Joined concept bodies. They can miss content that deduplication merged into another file.

### 🏷️ Agent tools

**Q:** How do the new tools plug in?
**A:** With pluggable `AgentTool` classes.
**Decision:** There is one `AgentTool` ABC and one file for each tool. The server factory builds the list of enabled tools for each query, and the toolbox dispatches by name.
**Rejected:** Extending the if-chain. Each new tool would edit the same file.

**Q:** What is the default of the two new architecture toggles?
**A:** On.
**Decision:** `read_document_tool` and `query_table_tool` default to `True`. The conditions still gate each tool. This changes existing agentic runs when the conditions are true.
**Rejected:** Off.

### 🏷️ Agent decisions (not asked)

- **Breadcrumb text.** The breadcrumb is `<source file> › <concept title> › <heading path>`, joined with ` › `. For an imported bundle with no upload source, it starts with the concept path.
- **Table ids.** Table ids are snake_case SQL identifiers, unique in a knowledge base: `<file_stem>` for a CSV file, `<file_stem>__<sheet>` for a sheet. Column names are snake_case. The profile keeps the original labels.
- **Profile content.** A profile has the row count and, for each column, its type, its distinct count and its range or top values. It also has 5 sample rows and the table id.
- **Query limits.** `max_query_rows` is an agentic parameter (default 50, from 1 to 500). The time cap is a constant of 2 seconds.
- **Query results in the run.** Each `query_table` call records a synthetic `RetrievedChunk` with `found_by="query_table"`, so that the evaluation sees the evidence.
- **Content kind.** A concept is a table profile when one of its sources has the `table://` resource scheme.
