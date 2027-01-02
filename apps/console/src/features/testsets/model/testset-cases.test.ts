/**
 * The sources of a case as the user types them in one cell.
 *
 * Catches:
 * - a page that is saved as a file path, so the source metrics look for a file named "page 4"
 * - an edit of another cell that loses the page
 * - a page that the user can not clear
 */
import { expect, test } from "vitest";
import { formatSources, parseSources } from "./testset-cases";

test.each([
	["a.pdf.md, b.md, page 4", ["a.pdf.md", "b.md"], 4],
	["a.pdf.md", ["a.pdf.md"], null],
	["reports/page 4.md", ["reports/page 4.md"], null],
])("%s reads back as typed", (typed, paths, page) => {
	const sources = parseSources(typed);
	expect(sources).toEqual({ expected_source_paths: paths, source_page: page });
	expect(formatSources(sources)).toBe(typed);
});
