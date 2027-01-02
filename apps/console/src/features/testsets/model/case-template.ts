import { CASE_COLUMNS, type CaseColumn } from "./case-fields";

export const CASE_TEMPLATE_FILE_NAME = "testset-template.csv";

const CSV_LINE_BREAK = "\r\n";
const NEEDS_QUOTES = /[",\r\n]/;

// Three rows that show a required-only case, a case with every column, and a case the
// knowledge base should refuse.
const EXAMPLE_CASES: Partial<Record<CaseColumn, string>>[] = [
	{
		question: "How many vacation days does a new employee get?",
		expected_answer: "New employees get 20 vacation days a year.",
	},
	{
		question: "Who approves remote work, and how long does approval take?",
		expected_answer:
			"The team manager approves remote work within 5 working days.",
		category: "multi_hop",
		expected_source_paths: "policies/remote-work.pdf.md|teams/managers.md",
		source_page: "2",
		case_id: "remote-work-approval",
	},
	{
		question: "Where do visitors park?",
		expected_answer: "The knowledge base does not cover visitor parking.",
		category: "unanswerable",
	},
];

export const csvCell = (text: string) =>
	NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text;

/** A data URL, so a plain link downloads the template without any script. */
export const caseTemplateHref = () =>
	`data:text/csv;charset=utf-8,${encodeURIComponent(caseTemplateCsv())}`;

export function caseTemplateCsv(): string {
	const rows = [
		CASE_COLUMNS.join(","),
		...EXAMPLE_CASES.map((example) =>
			CASE_COLUMNS.map((column) => csvCell(example[column] ?? "")).join(","),
		),
	];
	return rows.join(CSV_LINE_BREAK) + CSV_LINE_BREAK;
}
