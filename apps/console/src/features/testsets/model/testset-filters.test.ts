import { expect, test } from "vitest";

import {
	countOfSource,
	countOfStatus,
	filteredTestsets,
	knowledgeBaseFilterOptions,
	knowledgeBaseLinkOf,
	testsetsSearchSchema,
} from "./testset-filters";
import type { TestsetSummary } from "./testset-types";

const summary = (
	testsetId: string,
	source: TestsetSummary["source"],
	knowledgeBaseIds: string[],
): TestsetSummary => ({
	testset_id: testsetId,
	name: testsetId,
	description: "",
	knowledge_base_ids: knowledgeBaseIds,
	case_count: 3,
	source,
	created_at: "2026-10-23T00:00:00Z",
	updated_at: "2026-10-23T00:00:00Z",
});

const testsets = [
	summary("seed", "seed", ["northwind"]),
	summary("smoke", "generated", ["general"]),
	summary("by-hand", "user", ["northwind", "general"]),
	summary("orphan", "user", []),
];

const idsOf = (shown: TestsetSummary[]) =>
	shown.map((testset) => testset.testset_id);

test("without filters every testset shows", () => {
	expect(
		filteredTestsets(testsets, {
			source: undefined,
			knowledgeBaseId: undefined,
		}),
	).toHaveLength(4);
	expect(countOfSource(testsets, "user")).toBe(2);
});

test("filters by source, by knowledge base, and by both", () => {
	expect(
		idsOf(
			filteredTestsets(testsets, {
				source: "user",
				knowledgeBaseId: undefined,
			}),
		),
	).toEqual(["by-hand", "orphan"]);
	expect(
		idsOf(
			filteredTestsets(testsets, {
				source: undefined,
				knowledgeBaseId: "northwind",
			}),
		),
	).toEqual(["seed", "by-hand"]);
	expect(
		idsOf(
			filteredTestsets(testsets, {
				source: "seed",
				knowledgeBaseId: "general",
			}),
		),
	).toEqual([]);
});

test("filters by status from the readiness of each knowledge base", () => {
	const readiness = [
		{ id: "northwind", ingested: true },
		{ id: "general", ingested: false },
	];
	expect(
		idsOf(
			filteredTestsets(
				testsets,
				{ source: undefined, knowledgeBaseId: undefined, status: "ready" },
				readiness,
			),
		),
	).toEqual(["seed", "by-hand"]);
	expect(countOfStatus(testsets, "not_ready", readiness)).toBe(1);
	expect(countOfStatus(testsets, "attention", readiness)).toBe(1);
	expect(
		idsOf(
			filteredTestsets(
				testsets,
				{ source: undefined, knowledgeBaseId: undefined, status: "not_ready" },
				readiness,
			),
		),
	).toEqual(["smoke"]);
});

test("lists each asked knowledge base once, by name, with its testset count", () => {
	expect(
		knowledgeBaseFilterOptions(testsets, (knowledgeBaseId) =>
			knowledgeBaseId === "northwind" ? "Northwind corp" : undefined,
		),
	).toEqual([
		{ knowledgeBaseId: "general", label: "general", testsetCount: 1 },
		{ knowledgeBaseId: "northwind", label: "Northwind corp", testsetCount: 2 },
	]);
});

test("flags a knowledge base that is gone from this server, or none at all", () => {
	expect(knowledgeBaseLinkOf(testsets[2], ["northwind", "general"])).toEqual({
		knowledgeBaseId: "northwind",
		isListed: true,
	});
	expect(
		knowledgeBaseLinkOf({ knowledge_base_ids: ["deleted"] }, ["northwind"]),
	).toEqual({ knowledgeBaseId: "deleted", isListed: false });
	expect(
		knowledgeBaseLinkOf({ knowledge_base_ids: [] }, ["northwind"]),
	).toEqual({
		knowledgeBaseId: null,
		isListed: false,
	});
});

test("drops an unknown source or an empty knowledge base from the link", () => {
	expect(
		testsetsSearchSchema.parse({ source: "imported", knowledgeBase: "" }),
	).toEqual({ source: undefined, knowledgeBase: undefined });
});
