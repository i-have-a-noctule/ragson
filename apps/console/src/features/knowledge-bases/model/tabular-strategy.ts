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
		label: "Table cards + SQL",
		summary:
			"One searchable card per table. When a search finds the card, the model queries the rows with SQL.",
		chunkingNote:
			"Each table becomes one card: its columns, their ranges and a few sample rows. The rows go to SQLite, where the model queries them after a search finds the card.",
		readyNote:
			"Its tables are ready for SQL. Every architecture can query a table after its search finds the card, and Just grep sees every table.",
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
