import type { TestsetSummary } from "./testset-types";

export interface TestsetStats {
	total: number;
	cases: number;
	generated: number;
}

export function testsetStats(
	testsets: readonly Pick<TestsetSummary, "case_count" | "source">[],
): TestsetStats {
	return testsets.reduce<TestsetStats>(
		(stats, testset) => ({
			total: stats.total + 1,
			cases: stats.cases + testset.case_count,
			generated: stats.generated + (testset.source === "generated" ? 1 : 0),
		}),
		{ total: 0, cases: 0, generated: 0 },
	);
}
