import type { TabularStrategy } from "./knowledge-base-draft-types";

export const DEFAULT_TABULAR_STRATEGY: TabularStrategy = "table_profiles";

// Mirrors the tabular extensions of EXTENSION_FORMATS and TABULAR_FORMATS in
// rag_sdk/conversion/formats.py.
const TABULAR_EXTENSIONS: ReadonlySet<string> = new Set([
	"csv",
	"xls",
	"xlsb",
	"xlsx",
	"xlsm",
	"ods",
]);

export interface TabularStrategyOption {
	id: TabularStrategy;
	label: string;
	summary: string;
	facts: readonly string[];
}

export const TABULAR_STRATEGY_OPTIONS: readonly TabularStrategyOption[] = [
	{
		id: "table_profiles",
		label: "Table profiles + SQL",
		summary:
			"One searchable summary per table. The agent runs SQL on the stored rows for exact values.",
		facts: ["One concept per table", "Exact sums and counts"],
	},
	{
		id: "rows_as_text",
		label: "Rows as text",
		summary:
			"Each group of 40 rows becomes text to search, like any other section.",
		facts: ["No SQL", "Rows split across concepts"],
	},
];

const extensionOf = (fileName: string) =>
	fileName.includes(".") ? (fileName.split(".").pop() ?? "").toLowerCase() : "";

export const hasTabularFile = (fileNames: readonly string[]) =>
	fileNames.some((fileName) => TABULAR_EXTENSIONS.has(extensionOf(fileName)));
