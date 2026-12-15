import { expect, test } from "vitest";
import {
	contextStageMeta,
	PIPELINE_STAGES,
	stageStateOf,
} from "./index-build-steps";

test("sets the split on step 1 and the rest of the pipeline on step 2", () => {
	expect(PIPELINE_STAGES.map((stage) => stage.step)).toEqual([1, 2, 2, 2]);
});

test("marks the stages of the current step, the done ones and the ones to come", () => {
	expect(stageStateOf(1, 1)).toBe("current");
	expect(stageStateOf(1, 2)).toBe("done");
	expect(stageStateOf(2, 1)).toBe("upcoming");
});

test("says the paid calls of the context choice in a few words", () => {
	const counted = (calls: number | null) =>
		({ status: "counted", calls }) as const;
	expect(contextStageMeta("none", counted(40))).toBe("No extra calls");
	expect(contextStageMeta("late", counted(40))).toBe("No extra calls");
	expect(contextStageMeta("contextual", { status: "counting" })).toBe(
		"Counting the calls",
	);
	expect(contextStageMeta("contextual", counted(1240))).toBe(
		"Up to 1,240 model calls",
	);
	expect(contextStageMeta("contextual", counted(null))).toBe(
		"One model call per chunk",
	);
	expect(contextStageMeta("contextual", counted(0))).toBe("No model calls");
});
