import { expect, test } from "vitest";
import {
	customMetricLabel,
	customScoreboardGroup,
	isCustomMetric,
} from "./custom-metrics";

const CONCISE = {
	source: "built_in" as const,
	evaluator_id: "concise",
	name: "Concise",
	description: "Says what the question asks.",
	instruction: "{{answer}}",
	pass_criterion: "Short.",
	fail_criterion: "Long.",
	version: "0123456789ab",
};

test("a custom key is named by its evaluator, or by its raw id", () => {
	expect(isCustomMetric("custom:concise")).toBe(true);
	expect(isCustomMetric("correctness_probability")).toBe(false);
	expect(customMetricLabel("custom:concise", [CONCISE])).toBe("Concise");
	expect(customMetricLabel("custom:evl_gone", [CONCISE])).toBe("evl_gone");
});

test("the group of your metrics has one percent column per evaluator", () => {
	const group = customScoreboardGroup([CONCISE], ["custom:evl_gone"]);

	expect(group?.columns.map((column) => [column.label, column.format])).toEqual(
		[
			["Concise", "percent"],
			["evl_gone", "percent"],
		],
	);
	expect(customScoreboardGroup([], ["latency_ms"])).toBeNull();
});
