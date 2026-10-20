import { expect, test } from "vitest";

import { draftStepOf, stageStateOf } from "./draft-steps";

test.each([
	["pending", "processing"],
	["validating", "processing"],
	["ready", "review"],
	["publishing", "review"],
	["failed", "failed"],
	["published", "published"],
] as const)("%s maps to the %s step", (status, step) => {
	expect(draftStepOf(status)).toBe(step);
});

test("stages before the current one are done and later ones pending", () => {
	expect(stageStateOf("converting", "composing")).toBe("done");
	expect(stageStateOf("composing", "composing")).toBe("running");
	expect(stageStateOf("validating", "composing")).toBe("pending");
	expect(stageStateOf("validating", "ready")).toBe("done");
});
