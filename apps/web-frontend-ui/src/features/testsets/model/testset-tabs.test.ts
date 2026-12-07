import { expect, test } from "vitest";

import {
	countOfSource,
	testsetsOfTab,
	testsetsSearchSchema,
	knowledgeBaseLinkOf,
	knowledgeBasesWithoutTestset,
} from "./testset-tabs";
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
	summary("seed", "seed", ["noctule"]),
	summary("smoke", "generated", ["general"]),
	summary("by-hand", "user", ["noctule", "general"]),
];

test("lists every testset on the All tab and one source on the others", () => {
	expect(testsetsOfTab(testsets, "all")).toHaveLength(3);
	expect(
		testsetsOfTab(testsets, "generated").map((testset) => testset.testset_id),
	).toEqual(["smoke"]);
	expect(countOfSource(testsets, "user")).toBe(1);
});

test("shows the first knowledge base and counts the other links", () => {
	expect(knowledgeBaseLinkOf(testsets[2], ["noctule", "general"])).toEqual({
		knowledgeBaseId: "noctule",
		isListed: true,
		otherCount: 1,
	});
});

test("flags a knowledge base that is gone from this server, or none at all", () => {
	expect(
		knowledgeBaseLinkOf({ knowledge_base_ids: ["deleted"] }, ["noctule"]),
	).toEqual({ knowledgeBaseId: "deleted", isListed: false, otherCount: 0 });
	expect(knowledgeBaseLinkOf({ knowledge_base_ids: [] }, ["noctule"])).toEqual({
		knowledgeBaseId: null,
		isListed: false,
		otherCount: 0,
	});
});

test("finds the knowledge bases that no testset asks about", () => {
	expect(
		knowledgeBasesWithoutTestset(["noctule", "general", "testing"], testsets),
	).toEqual(["testing"]);
});

test("drops an unknown source from the link instead of failing", () => {
	expect(testsetsSearchSchema.parse({ source: "imported" })).toEqual({
		source: undefined,
	});
});
