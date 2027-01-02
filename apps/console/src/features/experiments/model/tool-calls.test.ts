/**
 * A tool call of the audit, in words.
 *
 * Catches:
 * - a cut result that shows as a complete table
 * - a cell with a pipe that moves the next cells one column
 * - a failed query with no reason
 * - a tool of a newer server that breaks the audit
 */
import { expect, test } from "vitest";
import type { AuditStage } from "./experiment-types";
import { toolCallViewOf } from "./tool-calls";

const SQL = "SELECT region, amount FROM sales";

const callOf = (
	tool: string,
	toolArguments: Record<string, string>,
	resultText?: string,
	toolError: string | null = null,
): AuditStage => ({
	kind: "tool_call",
	step: `agent.tool:${tool}`,
	input_queries: [],
	search_queries: [],
	root_folders: [],
	facts: [],
	dropped: [],
	cited_chunk_ids: [],
	tool_arguments: toolArguments,
	tool_error: toolError,
	passages:
		resultText === undefined
			? []
			: [
					{
						chunk_id: "sales",
						concept_path: "sales",
						rank: 1,
						input_ranks: [],
						kept: true,
						text: `${SQL}\n\n${resultText}`,
					},
				],
});
const queryOf = (resultText?: string, error?: string) =>
	toolCallViewOf(
		callOf("query_table", { table_id: "sales", sql: SQL }, resultText, error),
	);

test("a query shows its table, its SQL and its rows", () => {
	expect(
		queryOf(
			"| region | amount |\n| --- | --- |\n| north \\| west | 10 |\n(only the first 1 rows are shown)",
		),
	).toEqual({
		title: "Queried the table sales",
		request: { label: "SQL", text: SQL },
		result: {
			kind: "rows",
			columns: ["region", "amount"],
			rows: [["north | west", "10"]],
			note: "(only the first 1 rows are shown)",
		},
		error: null,
	});
});

test("a result that the audit cut stays text", () => {
	const saved = `| region |\n| --- |\n${"| north |\n".repeat(60)}`.slice(
		0,
		400 - SQL.length - 2,
	);
	expect(queryOf(saved)?.result).toMatchObject({ kind: "text", isCut: true });
});

test("a failed query says why", () => {
	expect(queryOf(undefined, "no such column: price")).toMatchObject({
		result: null,
		error: "no such column: price",
	});
});

test("an unknown tool has no words", () => {
	expect(toolCallViewOf(callOf("draw", { path: "a.md" }))).toBeNull();
});
