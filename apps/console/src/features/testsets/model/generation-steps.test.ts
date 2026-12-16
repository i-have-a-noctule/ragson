import { expect, test } from "vitest";
import { generationCaption, targetCaseCount } from "./generation-steps";
import type { TestsetGeneration } from "./testset-types";

test("captions each generation step", () => {
	expect(generationCaption({ step: "reading", done: 1, total: 1 })).toBe(
		"Reading the knowledge base",
	);
	expect(generationCaption({ step: "planning", done: 0, total: 1 })).toBe(
		"Planning the test mix",
	);
	expect(generationCaption({ step: "writing", done: 12, total: 30 })).toBe(
		"Writing cases · 12 / 30",
	);
	expect(generationCaption({ step: "saving", done: 0, total: 1 })).toBe(
		"Saving the test set",
	);
	expect(generationCaption(null)).toBe("Starting");
});

const generation: TestsetGeneration = {
	generation_id: "g",
	knowledge_base_id: "small_kb",
	knowledge_base_name: "Small knowledge base",
	depth: "balanced",
	case_count: 30,
	status: "running",
	language_model: { connection_id: "c", model: "m" },
	cases_kept: 0,
	cases_dropped: 0,
	usage: {
		prompt_tokens: 0,
		completion_tokens: 0,
		cached_prompt_tokens: 0,
		calls: 0,
	},
	started_at: "2026-10-22T00:00:00Z",
};

test("the target case count follows the plan once it exists", () => {
	expect(targetCaseCount(generation)).toBe(30);
	expect(
		targetCaseCount({
			...generation,
			plan: {
				summary: "",
				quotas: [
					{
						query_type: "single_hop_fact",
						count: 10,
						rationale: "",
						focus_concept_paths: [],
					},
					{
						query_type: "unanswerable",
						count: 2,
						rationale: "",
						focus_concept_paths: [],
					},
				],
			},
		}),
	).toBe(12);
});
