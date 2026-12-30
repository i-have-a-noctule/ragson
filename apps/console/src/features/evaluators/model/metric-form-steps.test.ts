/**
 * The steps of the form that writes a metric.
 *
 * Catches:
 * - a Save that fails on a step that the user can not see
 * - a step that blocks itself, so the form never ends
 * - an example that the form offers and then refuses
 */
import { expect, test } from "vitest";
import { readEvaluatorForm } from "./evaluator-form";
import { placeholdersOf } from "./evaluator-placeholders";
import {
	PROMPT_STARTERS,
	stepBlocker,
	stepWithError,
	WRITTEN_METRIC_STEPS,
} from "./metric-form-steps";
import { stageOfVariables } from "./metric-stages";

test("a step waits for the steps before it, and never for itself", () => {
	const errors = { instruction: "Write it.", name: "Name it." };

	expect(stepBlocker(WRITTEN_METRIC_STEPS, "prompt", errors)).toBeNull();
	expect(stepBlocker(WRITTEN_METRIC_STEPS, "test", errors)).toBe("Write it.");
	expect(
		stepBlocker(WRITTEN_METRIC_STEPS, "name", { name: "Name it." }),
	).toBeNull();
});

test("save opens the first step that has a problem", () => {
	expect(
		stepWithError(WRITTEN_METRIC_STEPS, { name: "a", fail_criterion: "b" }),
	).toBe("rules");
	expect(stepWithError(WRITTEN_METRIC_STEPS, {})).toBeUndefined();
});

test("each example is a valid metric of the step that it names", () => {
	for (const { stage, values } of PROMPT_STARTERS) {
		expect(
			readEvaluatorForm(values, ["question", "answer", "passages"]).ok,
		).toBe(true);
		expect(stageOfVariables(placeholdersOf(values.instruction))).toBe(stage);
	}
});
