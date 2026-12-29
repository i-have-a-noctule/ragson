import { expect, test } from "vitest";
import type { EvaluatorEntry } from "./evaluator-types";
import { chosenMetricOf, metricGroupsOf, metricOfEvaluator } from "./metrics";
import { SAMPLE_ANSWERS, SAMPLE_QUESTION } from "./sample-answers";

const WRITTEN: EvaluatorEntry = {
	evaluator_id: "evl_1",
	source: "saved",
	name: "Polite tone",
	description: "",
	instruction: "{{question}} {{ answer }} {{not_known}}",
	pass_criterion: "Polite.",
	fail_criterion: "Rude.",
	version: "1",
	updated_at: null,
};
const READY_MADE: EvaluatorEntry = {
	...WRITTEN,
	evaluator_id: "concise",
	source: "built_in",
	name: "Concise",
	description: "The answer is short.",
};

test("an evaluator is a metric that reads its placeholders and shows no score", () => {
	const metric = metricOfEvaluator(WRITTEN);

	expect(metric).toMatchObject({
		id: "evl_1",
		label: "Polite tone",
		question: "Polite.",
		scorer: "written_by_you",
		better: "higher",
		badMeaning: "Rude.",
		goodMeaning: "Polite.",
	});
	expect(metric.examples.weak).toEqual({
		inputs: [
			{ label: "The question", text: SAMPLE_QUESTION },
			{ label: "The answer", text: SAMPLE_ANSWERS.weak.answer },
		],
		score: null,
	});
});

test("the metrics are grouped by who gives the score, and an empty group stays", () => {
	const groups = metricGroupsOf([metricOfEvaluator(READY_MADE)]);

	expect(
		groups.map((group) => [group.label, group.metrics.map(({ id }) => id)]),
	).toEqual([
		["AI judge", []],
		["Your own words", []],
		["Ready-made", ["concise"]],
		["Formula", []],
		["Small AI model", []],
	]);
});

test("a metric that is gone gives its place to the first one", () => {
	const metrics = [READY_MADE, WRITTEN].map(metricOfEvaluator);

	expect(chosenMetricOf(metrics, "evl_1")?.label).toBe("Polite tone");
	expect(chosenMetricOf(metrics, "evl_gone")?.label).toBe("Concise");
	expect(chosenMetricOf([], "evl_1")).toBeUndefined();
});
