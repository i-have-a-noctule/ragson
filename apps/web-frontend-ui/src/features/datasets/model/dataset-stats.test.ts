import { expect, test } from "vitest";

import { datasetStats } from "./dataset-stats";

test("sums cases and counts generated datasets", () => {
	expect(
		datasetStats([
			{ case_count: 120, source: "generated" },
			{ case_count: 48, source: "user" },
			{ case_count: 5, source: "seed" },
		]),
	).toEqual({ total: 3, cases: 173, generated: 1 });
});

test("returns zeros for no datasets", () => {
	expect(datasetStats([])).toEqual({ total: 0, cases: 0, generated: 0 });
});
