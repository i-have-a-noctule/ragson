import { expect, test } from "vitest";
import { hasTabularFile } from "./tabular-strategy";

test("finds a spreadsheet or CSV file whatever the case of its extension", () => {
	expect(hasTabularFile(["notes.md", "Budget.XLSX"])).toBe(true);
	expect(hasTabularFile(["travel.csv"])).toBe(true);
});

test("ignores prose files and names without an extension", () => {
	expect(hasTabularFile(["handbook.md", "deck.pptx", "csv"])).toBe(false);
	expect(hasTabularFile([])).toBe(false);
});
