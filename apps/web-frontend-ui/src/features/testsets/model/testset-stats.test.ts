import { expect, test } from "vitest";

import { testsetStats } from "./testset-stats";

test("sums cases and counts generated testsets", () => {
	expect(
		testsetStats([
			{ case_count: 120, source: "generated" },
			{ case_count: 48, source: "user" },
			{ case_count: 5, source: "seed" },
		]),
	).toEqual({ total: 3, cases: 173, generated: 1 });
});

test("returns zeros for no testsets", () => {
	expect(testsetStats([])).toEqual({ total: 0, cases: 0, generated: 0 });
});
