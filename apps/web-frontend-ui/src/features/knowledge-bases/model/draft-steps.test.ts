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
		"Left out 1 file that is not a Markdown concept: a.png.",
	);
	expect(ignoredFilesNote(["a.png", "b.pdf"])).toBe(
		"Left out 2 files that are not Markdown concepts: a.png, b.pdf.",
	);
});

describe("processingStageViews", () => {
	const statesOf = (
		status: Parameters<typeof processingStageViews>[0]["status"],
		progressStep: string | null,
	) =>
		processingStageViews({
			mode: "create",
			status,
			progressStep,
			profilesTables: true,
		}).map((stage) => [stage.key, stage.state]);

	test("without tables to profile the stages stay as they are", () => {
		expect(
			processingStageViews({
				mode: "create",
				status: "composing",
				progressStep: "segmenting",
				profilesTables: false,
			}).map((stage) => stage.label),
		).toEqual([
			"Convert to Markdown",
			"Organise into concepts",
			"Validate the OKF bundle",
		]);
	});

	test("tables are profiled before the documents are organised", () => {
		expect(statesOf("composing", "profiling_tables")).toEqual([
			["converting", "done"],
			["profiling_tables", "running"],
			["composing", "pending"],
			["validating", "pending"],
		]);
		expect(statesOf("composing", "segmenting")).toEqual([
			["converting", "done"],
			["profiling_tables", "done"],
			["composing", "running"],
			["validating", "pending"],
		]);
	});

	test("profiling counts as running until the first composing update", () => {
		expect(statesOf("composing", "converting")[1]).toEqual([
			"profiling_tables",
			"running",
		]);
	});

	test("both halves follow the draft before and after composing", () => {
		expect(statesOf("converting", "converting").slice(1, 3)).toEqual([
			["profiling_tables", "pending"],
			["composing", "pending"],
		]);
		expect(statesOf("ready", null).slice(1, 3)).toEqual([
			["profiling_tables", "done"],
			["composing", "done"],
		]);
	});
});
