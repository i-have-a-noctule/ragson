import { expect, test } from "vitest";

import {
	experimentsOnKnowledgeBase,
	experimentsSearchSchema,
	knowledgeBaseFilterOptions,
} from "./experiment-filters";
import type { ExperimentSummary } from "./experiment-types";

const experiment = (
	experimentId: string,
	knowledgeBaseId: string | null,
): ExperimentSummary => ({
	experiment_id: experimentId,
	name: experimentId,
	testset_id: "testset",
	testset_name: "Testset",
	knowledge_base_id: knowledgeBaseId,
	strategies: ["simple"],
	contender_names: [],
	status: "completed",
	created_at: "2026-12-01T10:00:00Z",
	finished_at: null,
});

const saved = [
	experiment("first", "manuals"),
	experiment("second", "tickets"),
	experiment("third", "manuals"),
	experiment("legacy", null),
];

test("offers each knowledge base once, named and counted, in name order", () => {
	const names: Record<string, string> = { manuals: "Operations manuals" };
	expect(knowledgeBaseFilterOptions(saved, (id) => names[id])).toEqual([
		{
			knowledgeBaseId: "manuals",
			label: "Operations manuals",
			experimentCount: 2,
		},
		{ knowledgeBaseId: "tickets", label: "tickets", experimentCount: 1 },
	]);
});

test("keeps only the experiments of the chosen knowledge base", () => {
	expect(
		experimentsOnKnowledgeBase(saved, "manuals").map(
			(item) => item.experiment_id,
		),
	).toEqual(["first", "third"]);
	expect(experimentsOnKnowledgeBase(saved, undefined)).toHaveLength(4);
});

test("drops an empty knowledge base search value", () => {
	expect(experimentsSearchSchema.parse({ knowledgeBase: "" })).toEqual({});
	expect(experimentsSearchSchema.parse({ knowledgeBase: "manuals" })).toEqual({
		knowledgeBase: "manuals",
	});
});
