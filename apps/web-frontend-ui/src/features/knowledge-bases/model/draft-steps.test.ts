import { describe, expect, test } from "vitest";

import {
	draftStepOf,
	ignoredFilesNote,
	processingStagesFor,
	processingStageViews,
	stageStateOf,
} from "./draft-steps";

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

test("an import only unpacks and validates", () => {
	expect(
		processingStagesFor("import_bundle").map((stage) => stage.status),
	).toEqual(["validating"]);
	expect(processingStagesFor("create")).toHaveLength(3);
});

test("the ignored files note counts in the right number", () => {
	expect(ignoredFilesNote(["a.png"])).toBe(
		"Left out 1 file with a hidden or unsafe path: a.png.",
	);
	expect(ignoredFilesNote(["a.png", "b.pdf"])).toBe(
		"Left out 2 files with a hidden or unsafe path: a.png, b.pdf.",
	);
});

describe("processingStageViews", () => {
	test("the stages follow the draft", () => {
		expect(
			processingStageViews({ mode: "create", status: "composing" }).map(
				(stage) => [stage.label, stage.state],
			),
		).toEqual([
			["Convert to Markdown", "done"],
			["Organise into folders", "running"],
			["Validate the OKF bundle", "pending"],
		]);
	});

	test("an import only unpacks and validates", () => {
		expect(
			processingStageViews({ mode: "import_bundle", status: "ready" }).map(
				(stage) => stage.state,
			),
		).toEqual(["done"]);
	});
});
