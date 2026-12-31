import type { TabularStrategy } from "./knowledge-base-draft-types";

export interface TabularStrategyCopy {
	label: string;
	summary: string;
	/** What the chunker does with the tables, said where the index is configured. */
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
			"One searchable profile per table. The agent runs SQL on the rows for exact values.",
		chunkingNote:
			"Each table becomes one profile chunk. Its rows go to SQLite and are not chunked: Just grep reads them with SQL.",
		readyNote:
			"Its tables are ready for SQL. Just grep runs query_table on them, and the other architectures read the table profiles.",
	},
	rows_as_text: {
		label: "Rows as text",
		summary:
			"Each group of 40 rows becomes one chunk of text, with the header row repeated.",
		chunkingNote:
			"Each group of 40 table rows becomes one chunk, with the header row repeated. Nothing counts or sums them.",
		readyNote: null,
	},
};

// The server default of ChunkingParameters.tabular_strategy (ragson_sdk/chunking/schemas.py).
export const DEFAULT_TABULAR_STRATEGY: TabularStrategy = "table_profiles";

export const TABULAR_STRATEGY_ORDER: readonly TabularStrategy[] = [
	"table_profiles",
	"rows_as_text",
];
