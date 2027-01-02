// Mirrors apps/server/src/ragson_server/infrastructure/testsets/uploaded_files.py and
// app_database/schemas.py: keep the columns, the separator and the limits in sync.
export const CASE_COLUMNS = [
	"question",
	"expected_answer",
	"category",
	"expected_source_paths",
	"source_page",
	"case_id",
] as const;

export type CaseColumn = (typeof CASE_COLUMNS)[number];

export const CSV_SOURCE_PATH_SEPARATOR = "|";
export const MAXIMUM_TESTSET_CASES = 3000;
export const MAXIMUM_CATEGORY_LENGTH = 80;
export const MAXIMUM_CASE_ID_LENGTH = 64;

interface CaseField {
	label: string;
	isRequired: boolean;
	description: string;
	csvHint?: string;
}

export const CASE_FIELDS: Record<CaseColumn, CaseField> = {
	question: {
		label: "Question",
		isRequired: true,
		description: "What a user asks the knowledge base.",
	},
	expected_answer: {
		label: "Expected answer",
		isRequired: true,
		description:
			"The answer a correct architecture gives. Answer scores compare with it.",
	},
	category: {
		label: "Category",
		isRequired: false,
		description: "The query type the case tests. Results are grouped by it.",
		csvHint: "Use a query type id, such as single_hop_fact or multi_hop.",
	},
	expected_source_paths: {
		label: "Source paths",
		isRequired: false,
		description:
			"Files of the knowledge base that hold the answer. Source recall uses them.",
		csvHint: `Separate several paths with ${CSV_SOURCE_PATH_SEPARATOR}.`,
	},
	source_page: {
		label: "Source page",
		isRequired: false,
		description:
			"The page of the first source path that holds the answer. Scores do not use it.",
		csvHint: "A whole number from 1.",
	},
	case_id: {
		label: "Case id",
		isRequired: false,
		description: "Your own id for the case. Left empty, the server makes one.",
	},
};

export const REQUIRED_CASE_COLUMNS = CASE_COLUMNS.filter(
	(column) => CASE_FIELDS[column].isRequired,
);
