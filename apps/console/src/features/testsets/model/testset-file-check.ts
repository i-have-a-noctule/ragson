import { z } from "zod";
import {
	CASE_COLUMNS,
	CASE_FIELDS,
	type CaseColumn,
	CSV_SOURCE_PATH_SEPARATOR,
	MAXIMUM_CASE_ID_LENGTH,
	MAXIMUM_CATEGORY_LENGTH,
	MAXIMUM_TESTSET_CASES,
	REQUIRED_CASE_COLUMNS,
} from "./case-fields";
import { QUERY_TYPES } from "./query-types";

export interface FileIssue {
	/** The file's row (CSV: the header is row 1) or case number (JSON); null for the whole file. */
	row: number | null;
	message: string;
}

export interface TestsetFileCheck {
	caseCount: number;
	errors: FileIssue[];
	warnings: FileIssue[];
}

type CaseCells = Partial<Record<CaseColumn, string>>;

// The server sniffs these delimiters too (CSV_DELIMITERS in uploaded_files.py).
const CSV_DELIMITERS = [",", ";", "\t"] as const;
const BYTE_ORDER_MARK = "﻿";
const FIRST_CSV_DATA_ROW = 2;
const COMMA_SEPARATED_PATHS = /,/;
const PAGE_NUMBER = /^[1-9]\d*$/;

const jsonCaseSchema = z.object({
	question: z.string(),
	expected_answer: z.string(),
	category: z.string().nullish(),
	expected_source_paths: z.array(z.string()).optional(),
	source_page: z.number().nullish(),
	case_id: z.string().nullish(),
});

const jsonFileSchema = z.object({ cases: z.array(jsonCaseSchema) });

const isCaseColumn = (column: string): column is CaseColumn =>
	CASE_COLUMNS.some((known) => known === column);

const isKnownCategory = (category: string) =>
	Object.hasOwn(QUERY_TYPES, category);

function headerDelimiter(text: string): string {
	const headerLine = text.split(/\r?\n/, 1)[0] ?? "";
	const counts = CSV_DELIMITERS.map(
		(delimiter) => headerLine.split(delimiter).length - 1,
	);
	const best = counts.indexOf(Math.max(...counts));
	return counts[best] > 0 ? CSV_DELIMITERS[best] : ",";
}

/** Splits CSV text into rows of cells: quoted cells may hold delimiters, quotes ("") and line breaks. */
export function parseCsv(text: string): string[][] {
	const source = text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text;
	const delimiter = headerDelimiter(source);
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = "";
	let isQuoted = false;
	for (let position = 0; position < source.length; position += 1) {
		const character = source[position];
		if (isQuoted) {
			if (character === '"' && source[position + 1] === '"') {
				cell += '"';
				position += 1;
			} else if (character === '"') {
				isQuoted = false;
			} else {
				cell += character;
			}
		} else if (character === '"') {
			isQuoted = true;
		} else if (character === delimiter) {
			row.push(cell);
			cell = "";
		} else if (character === "\n" || character === "\r") {
			if (character === "\r" && source[position + 1] === "\n") position += 1;
			row.push(cell);
			rows.push(row);
			row = [];
			cell = "";
		} else {
			cell += character;
		}
	}
	if (cell || row.length) rows.push([...row, cell]);
	return rows;
}

function caseIssues(
	cells: CaseCells,
	row: number,
	seenCaseIds: Set<string>,
): Pick<TestsetFileCheck, "errors" | "warnings"> {
	const errors: FileIssue[] = [];
	const warnings: FileIssue[] = [];
	for (const column of REQUIRED_CASE_COLUMNS)
		if (!cells[column]?.trim())
			errors.push({
				row,
				message: `${CASE_FIELDS[column].label} is empty.`,
			});
	const category = cells.category?.trim();
	if (category && category.length > MAXIMUM_CATEGORY_LENGTH)
		errors.push({
			row,
			message: `Category is longer than ${MAXIMUM_CATEGORY_LENGTH} characters.`,
		});
	else if (category && !isKnownCategory(category))
		warnings.push({
			row,
			message: `Category "${category}" is not a known query type. It is kept as written.`,
		});
	const caseId = cells.case_id?.trim();
	if (caseId && caseId.length > MAXIMUM_CASE_ID_LENGTH)
		errors.push({
			row,
			message: `Case id is longer than ${MAXIMUM_CASE_ID_LENGTH} characters.`,
		});
	else if (caseId && seenCaseIds.has(caseId))
		errors.push({ row, message: `Case id "${caseId}" is used twice.` });
	if (caseId) seenCaseIds.add(caseId);
	const sourcePage = cells.source_page?.trim();
	if (sourcePage && !PAGE_NUMBER.test(sourcePage))
		errors.push({
			row,
			message: `Source page "${sourcePage}" is not a whole number from 1.`,
		});
	const paths = cells.expected_source_paths ?? "";
	if (
		COMMA_SEPARATED_PATHS.test(paths) &&
		!paths.includes(CSV_SOURCE_PATH_SEPARATOR)
	)
		warnings.push({
			row,
			message: `Source paths are separated by ${CSV_SOURCE_PATH_SEPARATOR}, so this cell reads as one path.`,
		});
	return { errors, warnings };
}

function checkCases(
	cases: { cells: CaseCells; row: number }[],
	fileIssues: Pick<TestsetFileCheck, "errors" | "warnings">,
): TestsetFileCheck {
	const errors = [...fileIssues.errors];
	const warnings = [...fileIssues.warnings];
	const seenCaseIds = new Set<string>();
	for (const { cells, row } of cases) {
		const issues = caseIssues(cells, row, seenCaseIds);
		errors.push(...issues.errors);
		warnings.push(...issues.warnings);
	}
	if (cases.length === 0)
		errors.push({ row: null, message: "The file has no cases." });
	if (cases.length > MAXIMUM_TESTSET_CASES)
		errors.push({
			row: null,
			message: `The file has ${cases.length} cases. A test set holds at most ${MAXIMUM_TESTSET_CASES}.`,
		});
	return { caseCount: cases.length, errors, warnings };
}

function checkCsv(text: string): TestsetFileCheck {
	const [header = [], ...dataRows] = parseCsv(text);
	const columns = header.map((column) => column.trim().toLowerCase());
	const missing = REQUIRED_CASE_COLUMNS.filter(
		(column) => !columns.includes(column),
	);
	if (missing.length)
		return {
			caseCount: 0,
			errors: missing.map((column) => ({
				row: 1,
				message: `Missing column: ${column}.`,
			})),
			warnings: [],
		};
	const unknown = columns.filter((column) => column && !isCaseColumn(column));
	const cases = dataRows
		.map((cells, index) => ({
			row: index + FIRST_CSV_DATA_ROW,
			cells: Object.fromEntries(
				columns.flatMap((column, position) =>
					isCaseColumn(column) ? [[column, cells[position] ?? ""]] : [],
				),
			),
		}))
		.filter(({ cells }) =>
			Object.values(cells).some((cell) => cell.trim() !== ""),
		);
	return checkCases(cases, {
		errors: [],
		warnings: unknown.map((column) => ({
			row: 1,
			message: `Column "${column}" is not used. Known columns: ${CASE_COLUMNS.join(", ")}.`,
		})),
	});
}

function checkJson(text: string): TestsetFileCheck {
	let content: unknown;
	try {
		content = JSON.parse(text);
	} catch {
		return {
			caseCount: 0,
			errors: [{ row: null, message: "The file is not valid JSON." }],
			warnings: [],
		};
	}
	const parsed = jsonFileSchema.safeParse(content);
	if (!parsed.success)
		return {
			caseCount: 0,
			errors: [
				{
					row: null,
					message:
						'The JSON needs a "cases" list, each with a question and an expected_answer. Use a file from Export JSON.',
				},
			],
			warnings: [],
		};
	return checkCases(
		parsed.data.cases.map((testsetCase, index) => ({
			row: index + 1,
			cells: {
				question: testsetCase.question,
				expected_answer: testsetCase.expected_answer,
				category: testsetCase.category ?? "",
				expected_source_paths: (testsetCase.expected_source_paths ?? []).join(
					CSV_SOURCE_PATH_SEPARATOR,
				),
				source_page: testsetCase.source_page?.toString() ?? "",
				case_id: testsetCase.case_id ?? "",
			},
		})),
		{ errors: [], warnings: [] },
	);
}

/** The problems the server would reject, as errors, and the surprises it would accept, as warnings. */
export function checkTestsetFile(
	fileName: string,
	text: string,
): TestsetFileCheck {
	const extension = fileName.toLowerCase().split(".").pop();
	if (extension === "csv") return checkCsv(text);
	if (extension === "json") return checkJson(text);
	return {
		caseCount: 0,
		errors: [{ row: null, message: "Upload a .csv or .json file." }],
		warnings: [],
	};
}
