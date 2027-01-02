import type { AuditStage } from "./experiment-types";

export interface ToolCallView {
	/** For example "Queried the table sales_2024". */
	title: string;
	/** The query or the pattern that the model wrote. */
	request: { label: string; text: string } | null;
	/** What a table query returned: its rows, or its text when the audit saved only a part. */
	result: ToolCallResult | null;
	error: string | null;
}

export type ToolCallResult =
	| { kind: "rows"; columns: string[]; rows: string[][]; note: string | null }
	| { kind: "text"; text: string; isCut: boolean };

interface ToolWords {
	/** The argument that names what the call read. */
	argument: string;
	titleOf: (subject: string) => string;
	requestLabel?: string;
}

const SQL_TOOL = "query_table";
const SQL_ARGUMENT = "sql";
const MAXIMUM_SUBJECT_CHARACTERS = 60;
// Mirrors AUDIT_TEXT_CHARACTERS of the SDK (ragson_sdk/strategies/schemas.py).
const SAVED_TEXT_CHARACTERS = 400;
const TOOL_STEP_SEPARATOR = ":";
const TEXT_SEPARATOR = "\n\n";
const TABLE_ROW_START = "|";
const UNESCAPED_CELL_BORDER = /(?<!\\)\|/;
const HEADER_LINES = 2;

const TOOL_WORDS: Record<string, ToolWords> = {
	grep: {
		argument: "pattern",
		titleOf: (pattern) => `Searched the files for ${pattern}`,
		requestLabel: "Pattern",
	},
	glob: {
		argument: "pattern",
		titleOf: (pattern) => `Listed the files that match ${pattern}`,
	},
	read_file: { argument: "path", titleOf: (path) => `Read the file ${path}` },
	read_document: {
		argument: "file_name",
		titleOf: (name) => `Read the document ${name}`,
	},
	read_concept: {
		argument: "path",
		titleOf: (path) => `Read the file ${path}`,
	},
	follow_links: {
		argument: "path",
		titleOf: (path) => `Followed the links of ${path}`,
	},
	[SQL_TOOL]: {
		argument: "table_id",
		titleOf: (table) => `Queried the table ${table}`,
	},
	search: {
		argument: "query",
		titleOf: (query) => `Searched for ${query}`,
		requestLabel: "Search words",
	},
};

/** The tool of a step such as "agent.tool:grep". */
export const toolNameOf = (stage: AuditStage): string =>
	stage.step.split(TOOL_STEP_SEPARATOR).at(-1) ?? "";

/** One tool call in words; null for a stage that is no tool call, or a tool this console does not know. */
export function toolCallViewOf(stage: AuditStage): ToolCallView | null {
	if (stage.kind !== "tool_call") return null;
	const toolName = toolNameOf(stage);
	const words = TOOL_WORDS[toolName];
	const subject = words && argumentOf(stage, words.argument);
	if (!words || !subject) return null;
	const sql = toolName === SQL_TOOL ? argumentOf(stage, SQL_ARGUMENT) : null;
	return {
		title: words.titleOf(shortened(subject)),
		request: requestOf(words, subject, sql),
		result: sql ? queryResultOf(stage, sql) : null,
		error: stage.tool_error ?? null,
	};
}

function requestOf(
	{ requestLabel }: ToolWords,
	subject: string,
	sql: string | null,
): ToolCallView["request"] {
	if (sql) return { label: "SQL", text: sql };
	return requestLabel ? { label: requestLabel, text: subject } : null;
}

function argumentOf(stage: AuditStage, name: string): string | null {
	const value = stage.tool_arguments?.[name];
	return typeof value === "string" && value !== "" ? value : null;
}

const shortened = (text: string) =>
	text.length > MAXIMUM_SUBJECT_CHARACTERS
		? `${text.slice(0, MAXIMUM_SUBJECT_CHARACTERS)}…`
		: text;

/** The passage of a table query holds its SQL, then its rows as a Markdown table. */
function queryResultOf(stage: AuditStage, sql: string): ToolCallResult | null {
	const savedText = stage.passages[0]?.text;
	if (savedText === undefined) return null;
	const isCut = savedText.length >= SAVED_TEXT_CHARACTERS;
	const text = savedText.slice(sql.length + TEXT_SEPARATOR.length);
	return (
		(isCut ? null : rowsOf(text)) ?? { kind: "text", text: text.trim(), isCut }
	);
}

/** Null when a line does not fit the columns, such as a cell that holds a line break. */
function rowsOf(text: string): ToolCallResult | null {
	const lines = text.split("\n");
	const tableLines = lines.filter((line) => line.startsWith(TABLE_ROW_START));
	const notes = lines.filter((line) => !line.startsWith(TABLE_ROW_START));
	const [columns, ...rows] = tableLines.map(cellsOf);
	const isTable =
		columns !== undefined &&
		tableLines.length >= HEADER_LINES &&
		notes.length <= 1 &&
		rows.every((row) => row.length === columns.length);
	return isTable
		? {
				kind: "rows",
				columns,
				rows: rows.slice(HEADER_LINES - 1),
				note: notes[0] ?? null,
			}
		: null;
}

const cellsOf = (line: string) =>
	line
		.split(UNESCAPED_CELL_BORDER)
		.slice(1, -1)
		.map((cell) => cell.trim().replaceAll("\\|", "|"));
