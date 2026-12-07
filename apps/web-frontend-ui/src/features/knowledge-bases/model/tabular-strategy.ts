import type { TabularStrategy } from "./knowledge-base-draft-types";

export interface TabularStrategyCopy {
	label: string;
	summary: string;
	facts: readonly string[];
	steps: readonly string[];
	storedIn: string;
	agentAccess: string;
	/** What the chunker does with the tables, said on the Chunking step. */
	chunkingNote: string;
	/** What a ready index means for the tables, if anything beyond the usual. */
	readyNote: string | null;
}

// Keyed by the server's TabularStrategy, so a strategy the server adds fails the type check until
// it has its copy here.
export const TABULAR_STRATEGY_COPY: Record<
	TabularStrategy,
	TabularStrategyCopy
> = {
	table_profiles: {
		label: "Table profiles + SQL",
		summary:
			"One searchable summary per table. The agent runs SQL on the stored rows for exact values.",
		facts: ["One concept per table", "Exact sums and counts"],
		steps: [
			"Each sheet is read as a table. A table needs a header row with at least 2 names.",
			"Its rows are stored in SQLite with typed columns.",
			"One profile concept per table names its columns, types and row count.",
		],
		storedIn: "Rows in SQLite, profiles in the search index",
		agentAccess: "Search finds the profile. Agentic runs SQL on the rows.",
		chunkingNote:
			"Table profiles are chunked like any concept. Table rows stay in SQLite and are not chunked: Agentic reads them with SQL.",
		readyNote:
			"Its tables are ready for SQL. Agentic runs query_table on them, and the other architectures read the table profiles.",
	},
	rows_as_text: {
		label: "Rows as text",
		summary:
			"Each group of 40 rows becomes text to search, like any other section.",
		facts: ["No SQL", "Rows split across concepts"],
		steps: [
			"Each group of 40 rows becomes a text section.",
			"The sections are organised into concepts with the documents.",
		],
		storedIn: "Concepts in the search index",
		agentAccess: "Search reads the rows as text. Nothing counts or sums them.",
		chunkingNote:
			"Your table rows are text concepts, so the chunker splits them like any other concept.",
		readyNote: null,
	},
};
