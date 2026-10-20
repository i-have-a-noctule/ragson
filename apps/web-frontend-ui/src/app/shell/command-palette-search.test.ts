import { expect, test } from "vitest";

import { matchesQuery } from "./command-palette-search";

test("matches case-insensitively and ignores surrounding spaces", () => {
	expect(matchesQuery("Hybrid BM25", "  bm25 ")).toBe(true);
	expect(matchesQuery("Hybrid BM25", "graph")).toBe(false);
	expect(matchesQuery("Anything", "")).toBe(true);
});
