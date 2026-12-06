// Mirrors apps/server/src/rag_server/infrastructure/datasets/uploaded_files.py and
// app_database/schemas.py: keep the columns, the separator and the limits in sync.
export const CASE_COLUMNS = [
	"question",
	"expected_answer",
	"category",
	"expected_source_paths",
	"case_id",
] as const;

export type CaseColumn = (typeof CASE_COLUMNS)[number];

export const CSV_SOURCE_PATH_SEPARATOR = "|";
export const MAXIMUM_DATASET_CASES = 1000;
export const MAXIMUM_CATEGORY_LENGTH = 80;
export const MAXIMUM_CASE_ID_LENGTH = 64;

interface CaseField {
	label: string;
	isRequired: boolean;
	description: string;
	/** Whether the case grid shows the field as a column. */
	isInCaseGrid: boolean;
	csvHint?: string;
	caseGridHint?: string;
}

export const CASE_FIELDS: Record<CaseColumn, CaseField> = {
	question: {
		label: "Question",
		isRequired: true,
		description: "What a user asks the knowledge base.",
		isInCaseGrid: true,
	},
	expected_answer: {
		label: "Expected answer",
		isRequired: true,
		description:
			"The answer a correct architecture gives. Answer scores compare with it.",
		isInCaseGrid: true,
	},
	category: {
		label: "Category",
		isRequired: false,
		description: "The query type the case tests. Results are grouped by it.",
		isInCaseGrid: true,
		csvHint: "Use a query type id, such as single_hop_fact or multi_hop.",
		caseGridHint: "Pick it from the list of query types.",
	},
	expected_source_paths: {
		label: "Source paths",
		isRequired: false,
		description:
			"Files of the knowledge base that hold the answer. Source recall uses them.",
		isInCaseGrid: true,
		csvHint: `Separate several paths with ${CSV_SOURCE_PATH_SEPARATOR}.`,
		caseGridHint: "Separate several paths with commas.",
	},
	case_id: {
		label: "Case id",
		isRequired: false,
		description: "Your own id for the case. Left empty, the server makes one.",
		isInCaseGrid: false,
	},
};

export const REQUIRED_CASE_COLUMNS = CASE_COLUMNS.filter(
	(column) => CASE_FIELDS[column].isRequired,
);
