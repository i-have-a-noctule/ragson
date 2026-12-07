import { describe, expect, test } from "vitest";
import {
	formatLabels,
	groupByRoute,
	handledAs,
	NOT_BUILT_YET,
	outcomeAgentAccess,
	outcomeSummary,
	routeOfFile,
	tableHandlingOf,
} from "./file-routes";
import type { DraftFileOutcome, FileRoute } from "./knowledge-base-draft-types";

const ROUTES: FileRoute[] = [
	{ name: "documents", extensions: ["docx", "md", "pdf"] },
	{ name: "tables", extensions: ["csv", "xlsx"] },
	{ name: "images", extensions: ["png"] },
];

const outcome = (overrides: Partial<DraftFileOutcome>): DraftFileOutcome => ({
	file_name: "handbook.md",
	format: "markdown",
	size_bytes: 10,
	sha256: "abc",
	status: "converted",
	concepts: 0,
	tables: [],
	is_new: true,
	...overrides,
});

describe("routeOfFile", () => {
	test("routes a file by its extension, whatever its case", () => {
		expect(routeOfFile("Budget.XLSX", ROUTES)).toBe("tables");
		expect(routeOfFile("handbook.md", ROUTES)).toBe("documents");
		expect(routeOfFile("diagram.png", ROUTES)).toBe("images");
	});

	test("an unknown extension or no extension is not supported", () => {
		expect(routeOfFile("orders.mdb", ROUTES)).toBe("unsupported");
		expect(routeOfFile("csv", ROUTES)).toBe("unsupported");
	});
});

test("groups files in route order and leaves out empty routes", () => {
	const groups = groupByRoute(
		["orders.mdb", "travel.csv", "handbook.md", "policy.pdf"],
		(name) => name,
		ROUTES,
	);
	expect(groups).toEqual([
		{ route: "documents", items: ["handbook.md", "policy.pdf"] },
		{ route: "tables", items: ["travel.csv"] },
		{ route: "unsupported", items: ["orders.mdb"] },
	]);
});

test("lists each format once, upper case, in the order it first appears", () => {
	expect(formatLabels(["a.pdf", "b.docx", "c.PDF", "README"])).toEqual([
		"PDF",
		"DOCX",
	]);
});

describe("outcomeSummary", () => {
	test("names the tables a file became", () => {
		expect(
			outcomeSummary(
				outcome({
					file_name: "sales.xlsx",
					tables: ["sales__january", "sales__june"],
				}),
				true,
			),
		).toBe("2 tables: sales__january, sales__june");
	});

	test("counts the concepts that cite a document", () => {
		expect(outcomeSummary(outcome({ concepts: 1 }), true)).toBe("1 concept");
	});

	test("explains a spreadsheet kept as text", () => {
		expect(
			outcomeSummary(
				outcome({
					table_note: "Kept as text.",
					concepts: 2,
					file_name: "a.csv",
				}),
				true,
			),
		).toBe("Kept as text. 2 concepts");
	});

	test("a duplicate, a failure and a skipped file say why", () => {
		expect(outcomeSummary(outcome({ duplicate_of: "first.md" }), true)).toBe(
			"Same content as first.md, so it is left out.",
		);
		expect(
			outcomeSummary(outcome({ status: "failed", error: "Broken." }), true),
		).toBe("Broken.");
		expect(
			outcomeSummary(
				outcome({ status: "skipped", limitation_message: "No OCR." }),
				true,
			),
		).toBe("No OCR.");
	});
});

describe("outcomeAgentAccess", () => {
	test("tables with profiles are read with SQL", () => {
		expect(
			outcomeAgentAccess(
				outcome({ file_name: "a.csv", tables: ["a"] }),
				"tables",
				"table_profiles",
				true,
			),
		).toContain("SQL");
	});

	test("a spreadsheet without a table is read like a document", () => {
		expect(
			outcomeAgentAccess(
				outcome({ file_name: "a.csv" }),
				"tables",
				"table_profiles",
				true,
			),
		).toBe(
			outcomeAgentAccess(outcome({}), "documents", "table_profiles", true),
		);
	});

	test("a file that was not converted has nothing to read", () => {
		expect(
			outcomeAgentAccess(
				outcome({ status: "skipped" }),
				"images",
				"table_profiles",
				true,
			),
		).toBe("Nothing to read.");
	});
});

test("names the strategy each route was built with", () => {
	expect(handledAs("documents", "agentic", null)).toBe("Organised by Agentic");
	expect(handledAs("documents", null, null)).toBe("Organised into concepts");
	expect(handledAs("tables", null, "table_profiles")).toBe(
		"Table profiles + SQL",
	);
	expect(handledAs("images", "agentic", "rows_as_text")).toBe("Not read");
});

test("table handling is known only when some file is a table", () => {
	expect(tableHandlingOf(["a.csv", "b.md"], ROUTES, "rows_as_text")).toBe(
		"rows_as_text",
	);
	expect(tableHandlingOf(["b.md"], ROUTES, "table_profiles")).toBeNull();
	expect(tableHandlingOf(["a.csv"], ROUTES, null)).toBeNull();
});

test("before the bundle is built a converted file waits, and keeps its route's reader", () => {
	const table = outcome({ file_name: "a.csv" });
	expect(outcomeSummary(table, false)).toBe(NOT_BUILT_YET);
	expect(
		outcomeAgentAccess(table, "tables", "table_profiles", false),
	).toContain("SQL");
	expect(
		outcomeSummary(
			outcome({ status: "skipped", limitation_message: "No OCR." }),
			false,
		),
	).toBe("No OCR.");
});
