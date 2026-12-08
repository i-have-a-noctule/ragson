import { expect, test } from "vitest";

import {
	primaryKnowledgeBaseId,
	testsetCountsByKnowledgeBase,
} from "./testset-knowledge-bases";

test("the first knowledge base is the primary one", () => {
	expect(primaryKnowledgeBaseId(["a", "b"])).toBe("a");
	expect(primaryKnowledgeBaseId([])).toBeNull();
});

test("each knowledge base counts the testsets that name it once", () => {
	const counts = testsetCountsByKnowledgeBase([
		{ knowledge_base_ids: ["a", "b"] },
		{ knowledge_base_ids: ["a", "a"] },
		{ knowledge_base_ids: [] },
	]);

	expect([...counts]).toEqual([
		["a", 2],
		["b", 1],
	]);
});
