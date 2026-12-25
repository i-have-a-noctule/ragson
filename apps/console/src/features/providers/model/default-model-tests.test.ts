import { expect, test } from "vitest";
import { chosenDefaults } from "./connection-setup";
import {
	checkOfModel,
	failedChoices,
	modelsByCapability,
	untestedChoices,
} from "./default-model-tests";
import type { ConnectionCheck } from "./provider-types";

const check = (
	check_name: string,
	model: string,
	succeeded: boolean,
): ConnectionCheck => ({
	check_name,
	model,
	succeeded,
	latency_ms: null,
	error: succeeded ? null : "unknown model",
	failure_cause: null,
	answer: null,
});

const CHOICES = chosenDefaults("cohere", {
	llm: "command-a-plus",
	embedding: "embed-v4.0",
	rerank: "rerank-v4.0-fast",
});
const CHECKS = [
	check("llm", "command-a-plus", true),
	check("embedding", "embed-v4.0", false),
	check("rerank", "rerank-v3.5", true),
];

test("a choice is tested only by a check of the same model", () => {
	expect(untestedChoices(CHOICES, CHECKS).map(({ role }) => role)).toEqual([
		"rerank",
	]);
	expect(checkOfModel("llm", " command-a-plus ", CHECKS)?.succeeded).toBe(true);
	expect(checkOfModel("llm", undefined, CHECKS)).toBeUndefined();
});

test("a choice failed when the check of its model failed", () => {
	expect(failedChoices(CHOICES, CHECKS).map(({ role }) => role)).toEqual([
		"embedding",
	]);
	expect(failedChoices(CHOICES, [])).toEqual([]);
});

test("a test request names one model for each capability", () => {
	expect(modelsByCapability(CHOICES)).toEqual({
		llm: "command-a-plus",
		embedding: "embed-v4.0",
		rerank: "rerank-v4.0-fast",
	});
});
