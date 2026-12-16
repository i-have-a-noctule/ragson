import { describe, expect, test } from "vitest";
import {
	formatLabels,
	groupByRoute,
	handledAs,
	hasSpreadsheet,
	NOT_BUILT_YET,
	outcomeAgentAccess,
	outcomeSummary,
	routeOfFile,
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
	test("names where a built file is kept", () => {
		expect(
			outcomeSummary(outcome({ asset_path: "finance/sales.xlsx" }), true),
		).toBe("Kept as uploaded in finance/sales.xlsx.");
	});

	test("a duplicate, a failure and a skipped file say why", () => {
		expect(outcomeSummary(outcome({ duplicate_of: "first.md" }), true)).toBe(
			"Same content as first.md, so it is left out.",
		);
		expect(
			outcomeSummary(outcome({ status: "failed", error: "Broken." }), true),
		).toBe("Broken. Kept as uploaded, with no text preview.");
		expect(
			outcomeSummary(
				outcome({ status: "skipped", limitation_message: "No OCR." }),
				true,
			),
		).toBe("No OCR. Kept as uploaded, with no text preview.");
	});
});

describe("outcomeAgentAccess", () => {
	test("a converted file is read as its route says", () => {
		expect(
			outcomeAgentAccess(outcome({ file_name: "a.csv" }), "tables"),
		).toContain("SQL");
	});

	test("a file that was not converted has nothing to read", () => {
		expect(outcomeAgentAccess(outcome({ status: "skipped" }), "images")).toBe(
			"Nothing to read.",
		);
	});
});

test("names how each route was handled", () => {
	expect(handledAs("documents", "agentic")).toBe(
		"Kept as uploaded, organised by Agentic",
	);
	expect(handledAs("documents", null)).toBe("Kept as uploaded");
	expect(handledAs("tables", null)).toBe(
		"Kept as uploaded, read by each index",
	);
	expect(handledAs("images", "agentic")).toBe(
		"Kept as uploaded, read only by a parser with OCR",
	);
});

test("a spreadsheet among the files gives the index a table strategy to choose", () => {
	expect(hasSpreadsheet(["a.csv", "b.md"], ROUTES)).toBe(true);
	expect(hasSpreadsheet(["b.md"], ROUTES)).toBe(false);
});

test("before the bundle is built a converted file waits", () => {
	expect(outcomeSummary(outcome({ file_name: "a.csv" }), false)).toBe(
		NOT_BUILT_YET,
	);
});
