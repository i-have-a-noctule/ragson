import { expect, test } from "vitest";
import { comparisonPair } from "./experiment-comparison-pair";

const older = { experiment_id: "older", created_at: "2026-11-01T10:00:00Z" };
const newer = { experiment_id: "newer", created_at: "2026-12-04T09:00:00Z" };

test("compares the newer experiment with the older one as the baseline", () => {
	expect(comparisonPair([newer, older])).toEqual({
		experimentId: "newer",
		baselineExperimentId: "older",
	});
	expect(comparisonPair([older, newer])).toEqual({
		experimentId: "newer",
		baselineExperimentId: "older",
	});
});

test("has no pair unless exactly two experiments are selected", () => {
	expect(comparisonPair([older])).toBe(null);
	expect(comparisonPair([older, newer, older])).toBe(null);
});
