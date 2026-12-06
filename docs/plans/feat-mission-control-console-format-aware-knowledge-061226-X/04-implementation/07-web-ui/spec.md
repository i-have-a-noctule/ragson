# Web UI

| | |
|---|---|
| **What changes** | The Organise step offers a "Tables" choice. The Chunking step and the Re-index form get a breadcrumb toggle. The agentic architecture and the run viewer show the new tools. |
| **Who notices** | Every user who creates a knowledge base, builds an index or tunes the agentic architecture. |
| **Files** | 1 new · 12 edited · 0 deleted |
| **Depends on** | [Chunk routing and breadcrumbs](../03-chunk-routing-and-breadcrumbs/spec.md), [Pluggable agent tools](../05-pluggable-agent-tools/spec.md), [Server wiring](../06-server-wiring/spec.md) |

## Today → Proposed

**Today.** The wizard does not ask how tables are handled. The chunking fields hold only number parameters. The agentic tools stage lists two parameters.

**Proposed.**
- When the upload holds a CSV or Excel file, the Organise step shows two option cards: "Table profiles + SQL" and "Rows as text".
- The chunking fields end with a "Add a breadcrumb to each chunk" `BooleanSetting`.
- The index id preview shows the `-breadcrumb` suffix.
- The agentic tools stage shows two new toggles and the row cap.
- The run viewer names `read_document` and `query_table` calls.

## Files

| File | Change | +/− | What happens |
|---|---|---|---|
| `apps/web-frontend-ui/src/features/knowledge-bases/model/tabular-strategy.ts` | `NEW` | `~+35` | `TabularStrategy` alias, `TABULAR_STRATEGY_OPTIONS`, `hasTabularFile(fileNames)`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/upload-limits.ts` | `EDIT` | `~+4 −1` | `uploadFormData` appends `tabular_strategy`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/OrganiseStep.tsx` | `EDIT` | `~+40` | A "Tables" `fieldset.form-step` with two `choice-option` radios. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/KnowledgeBaseCreatePage.tsx` | `EDIT` | `~+8 −2` | Hold `tabularStrategy` state. Pass it to `OrganiseStep` and the draft mutation. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/progress-steps.ts` | `EDIT` | `~+1` | Label `profiling_tables: "Profiling tables"`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/chunkers.ts` | `EDIT` | `+9` | `indexIdFor` adds `-breadcrumb`. `describeChunking` adds ", with breadcrumbs". |
| `apps/web-frontend-ui/src/features/knowledge-bases/model/chunking-draft.ts` | `EDIT` | `~+6 −3` | `configFor` and `readChunkingDraft` take `includeBreadcrumb`. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/ChunkingStrategyFields.tsx` | `EDIT` | `+14` | Props for the toggle. A `BooleanSetting` after the number parameters. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/ChunkingStep.tsx` | `EDIT` | `~+5 −1` | Hold `includeBreadcrumb` state. Off by default. |
| `apps/web-frontend-ui/src/features/knowledge-bases/ui/IndexBuildForm.tsx` | `EDIT` | `~+6 −1` | Hold `includeBreadcrumb` state, initialised from the current default index. |
| `apps/web-frontend-ui/src/features/strategies/model/pipeline-stages.ts` | `EDIT` | `+8 −2` | The tools stage lists the three new parameters. |
| `apps/web-frontend-ui/src/features/strategies/model/strategy-catalog.ts` | `EDIT` | `~+2 −2` | The agentic summary names the read and table tools. |
| `apps/web-frontend-ui/src/features/history/model/run-walkthrough.ts` | `EDIT` | `~+20` | `TOOL_CAPTIONS`, `TOOL_DETAILS` and argument text for `read_document` and `query_table`. |

## What the user sees

```text
ORGANISE STEP (an upload with travel-expenses-2026.csv)

  Tables (CSV and Excel)
  ( ) Rows as text              (•) Table profiles + SQL
      Each group of 40 rows         One searchable summary per table.
      becomes text to search.       The agent runs SQL for exact values.

CHUNKING STEP, PARAMETERS (after the number settings)

  ┌ Add a breadcrumb to each chunk ─────────────── [ Off ] ┐
  │ Starts each chunk with its file and section, for        │
  │ example q3-sales-review.pptx › Regional results.        │
  │ The agent can then read the whole document.             │
  └──────────────────────────────────────────────────────────┘
  Index id: recursive-1000-200-breadcrumb
```

> [!NOTE]
> UI checks (`CLAUDE.md`). Frames: the option cards are controls (role 2), and the `BooleanSetting` is a tunable setting card (role 2). No frame sits inside another frame. Buttons: this module adds no `Button`. The toggle is the `BooleanSetting` switch.

## Steps

### Unit 11 — `feat(web): choose how tables are handled in the organise step`

- [ ] **1. Add the tabular strategy model.** `hasTabularFile` matches `.csv`, `.xls`, `.xlsx` and `.ods`, with no case sensitivity.
    - *Done when* `hasTabularFile(["Budget.XLSX"])` returns `true`.
- [ ] **2. Show the "Tables" choice in the Organise step.** Show it only for a new knowledge base whose files include a tabular file. Preselect `table_profiles`.
    - *Done when* an upload of only Markdown files does not show the choice.
- [ ] **3. Send the choice with the draft.** Append `tabular_strategy` in `uploadFormData`. Add the `profiling_tables` progress label.
    - *Done when* the draft request shows `tabular_strategy=table_profiles` in the network panel.

### Unit 12 — `feat(web): add the breadcrumb toggle to chunking`

- [ ] **4. Mirror the index id suffix and the description.** Follow `## Changes`.
    - *Done when* the predicted index id equals the id that the server reports after the build.
- [ ] **5. Add the toggle to `ChunkingStrategyFields`.** Follow `## Changes`. Change the "This strategy has no parameters." hint to "This strategy has no size parameters." The toggle stays visible for `whole_doc`.
    - *Done when* the toggle shows in the wizard and in the Re-index form, and the chunking preview shows the breadcrumb line.

### Unit 13 — `feat(web): show the new agent tools in architectures and runs`

- [ ] **6. Put the new parameters in the tools stage.** Follow `## Changes`. Update the agentic summary copy.
    - *Done when* the three new settings show under the tools stage, not under "Other settings".
- [ ] **7. Name the new tools in the run viewer.** Add captions: "Read document" and "Query table". Show the file name or the SQL as the argument text.
    - *Done when* a saved run with a `query_table` call shows the SQL and the result rows.

> [!WARNING]
> Write no em-dash or en-dash in the new copy (`DESIGN.md` section 3). Use the `›` breadcrumb separator only inside example values.

## Changes

> [!NOTE]
> Snippets are orientative.

### `apps/web-frontend-ui/src/features/knowledge-bases/model/chunkers.ts`

```diff
--- a/apps/web-frontend-ui/src/features/knowledge-bases/model/chunkers.ts
+++ b/apps/web-frontend-ui/src/features/knowledge-bases/model/chunkers.ts
@@ -171,17 +171,26 @@ export function indexIdFor(config: ChunkingConfig): string {
 // Mirrors index_id_for in apps/server/src/rag_server/application/indexes/service.py.
+const BREADCRUMB_INDEX_SUFFIX = "-breadcrumb";
+
 export function indexIdFor(config: ChunkingConfig): string {
+	const baseIndexId = chunkerIndexIdFor(config);
+	return config.include_breadcrumb
+		? `${baseIndexId}${BREADCRUMB_INDEX_SUFFIX}`
+		: baseIndexId;
+}
+
+function chunkerIndexIdFor(config: ChunkingConfig): string {
 	switch (config.chunker) {
 		case "whole_doc":
 			return "whole-doc";
 		case "fixed_size":
 			return `fixed-size-${config.chunk_size}-${config.chunk_overlap}`;
 		case "recursive":
 			return `recursive-${config.chunk_size}-${config.chunk_overlap}`;
 		case "sentence":
 			return `sentence-${config.sentences_per_chunk}-${config.sentence_overlap}`;
 		case "markdown_headings":
 			return `markdown-headings-${config.min_section_characters}`;
 		case "semantic":
 			return `semantic-p${config.breakpoint_percentile}-buffer${config.sentence_buffer_size}-max${config.max_chunk_characters}`;
 	}
 }
```

### `apps/web-frontend-ui/src/features/knowledge-bases/ui/ChunkingStrategyFields.tsx`

```diff
--- a/apps/web-frontend-ui/src/features/knowledge-bases/ui/ChunkingStrategyFields.tsx
+++ b/apps/web-frontend-ui/src/features/knowledge-bases/ui/ChunkingStrategyFields.tsx
@@ -118,6 +118,20 @@ export function ChunkingStrategyFields({
 								onRestore={() => onDraftChange(parameter.key, defaultText)}
 							/>
 						);
 					})}
+					<BooleanSetting
+						id="parameter-include_breadcrumb"
+						title="Add a breadcrumb to each chunk"
+						name="include_breadcrumb"
+						hint={
+							"Starts each chunk with its file and section, for example " +
+							"q3-sales-review.pptx › Regional results. The agent can then read the whole document."
+						}
+						defaultText="Off"
+						isChanged={includeBreadcrumb}
+						checked={includeBreadcrumb}
+						onCheckedChange={onIncludeBreadcrumbChange}
+						onRestore={() => onIncludeBreadcrumbChange(false)}
+					/>
 				</div>
 			</fieldset>
```

> [!DECISION]
> The toggle is a separate prop pair (`includeBreadcrumb`, `onIncludeBreadcrumbChange`), not an entry in `ParameterDrafts`. The drafts are number strings, and a boolean in them would need a parse step in every consumer.

### `apps/web-frontend-ui/src/features/strategies/model/pipeline-stages.ts`

```diff
--- a/apps/web-frontend-ui/src/features/strategies/model/pipeline-stages.ts
+++ b/apps/web-frontend-ui/src/features/strategies/model/pipeline-stages.ts
@@ -174,6 +174,12 @@ export const PIPELINE_STAGES
 			{
 				id: "tools",
-				label: "Search, read, follow links",
+				label: "Search, read, follow links, query tables",
 				kind: "retrieval",
-				parameterNames: ["search_result_count", "max_tool_result_characters"],
+				parameterNames: [
+					"search_result_count",
+					"max_tool_result_characters",
+					"read_document_tool",
+					"query_table_tool",
+					"max_query_rows",
+				],
 			},
```

## Contracts

```ts
// features/knowledge-bases/model/tabular-strategy.ts
export type TabularStrategy = components["schemas"]["TabularStrategy"];

export const TABULAR_STRATEGY_OPTIONS: ReadonlyArray<{
	id: TabularStrategy;
	label: string;   // "Table profiles + SQL" | "Rows as text"
	summary: string;
}>;

export function hasTabularFile(fileNames: readonly string[]): boolean;
```
