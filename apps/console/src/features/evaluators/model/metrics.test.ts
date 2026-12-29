import { expect, test } from "vitest";
import type { EvaluatorEntry } from "./evaluator-types";
import { metricOfEvaluator, metricsInOrder } from "./metrics";

const WRITTEN: EvaluatorEntry = {
	evaluator_id: "evl_1",
	source: "saved",
	name: "Polite tone",
	description: "",
	instruction: "Is {{ answer }} polite?",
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

test("a prompt belongs to the pipeline step whose texts it reads", () => {
	const stageOf = (instruction: string) =>
		metricOfEvaluator({ ...WRITTEN, instruction }).stage;

	expect(stageOf("Is {{answer}} polite?")).toBe("answer");
	expect(stageOf("Is it polite?")).toBe("answer");
	expect(stageOf("Is {{answer}} in {{passages}}?")).toBe("grounding");
	expect(stageOf("Do {{passages}} answer {{question}}?")).toBe("retrieval");
});

test("the answer comes first, and in a step the judge, then your own metrics", () => {
	const retrieval = metricOfEvaluator({
		...WRITTEN,
		evaluator_id: "evl_2",
		instruction: "{{passages}}",
	});
	const judge = {
		...metricOfEvaluator(READY_MADE),
		id: "correctness_probability",
		scorer: "judge" as const,
	};

	expect(
		metricsInOrder([
			retrieval,
			metricOfEvaluator(READY_MADE),
			metricOfEvaluator(WRITTEN),
			judge,
		]).map(({ id }) => id),
	).toEqual(["correctness_probability", "evl_1", "concise", "evl_2"]);
});

test("a rule reads as a plain sentence, without the marks of its variables", () => {
	expect(
		metricOfEvaluator({
			...WRITTEN,
			instruction: "Is {{answer}} in {{passages}}?",
			fail_criterion: "`answer` is not in `passages`.",
		}).badMeaning,
	).toBe("answer is not in passages.");
});

test("a metric that an experiment must pick says so", () => {
	expect(metricOfEvaluator(READY_MADE).runs).toBe("when_picked");
});
