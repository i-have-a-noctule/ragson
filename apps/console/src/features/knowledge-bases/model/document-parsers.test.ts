import { expect, test } from "vitest";
import { pathsWithoutTextOf } from "./document-parsers";
import type { DraftTreeEntry } from "./knowledge-base-draft-types";

const asset = (
	path: string,
	format: DraftTreeEntry["format"],
	parsed = true,
): DraftTreeEntry => ({
	path,
	title: path,
	kind: "asset",
	format,
	parsed,
	characters: 10,
});

const FILES = [
	asset("guide.md", "markdown"),
	asset("notes.txt", "text"),
	asset("contract.pdf", "pdf"),
	asset("scan.pdf", "pdf", false),
	asset("plan.png", "image", false),
	asset("rates.xlsx", "xlsx"),
];

test("lists the uploads that the text layer found no text in", () => {
	expect([...pathsWithoutTextOf(FILES)]).toEqual(["scan.pdf", "plan.png"]);
});
