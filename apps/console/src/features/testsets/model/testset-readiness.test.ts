import { expect, test } from "vitest";

import { testsetAttentionOf, testsetStatusOf } from "./testset-readiness";

const knowledgeBases = [
	{ id: "indexed", ingested: true },
	{ id: "not-indexed", ingested: false },
];

test("a testset with cases on an indexed knowledge base can run", () => {
	expect(
		testsetAttentionOf(
			{ case_count: 3, knowledge_base_ids: ["indexed"] },
			knowledgeBases,
		),
	).toBeNull();
});

test("names the first reason a testset can not run", () => {
	expect(
		testsetAttentionOf(
			{ case_count: 3, knowledge_base_ids: [] },
			knowledgeBases,
		),
	).toBe("no-knowledge-base");
	expect(
		testsetAttentionOf(
			{ case_count: 3, knowledge_base_ids: ["deleted"] },
			knowledgeBases,
		),
	).toBe("knowledge-base-missing");
	expect(
		testsetAttentionOf(
			{ case_count: 0, knowledge_base_ids: ["not-indexed"] },
			knowledgeBases,
		),
	).toBe("no-index");
	expect(
		testsetAttentionOf(
			{ case_count: 0, knowledge_base_ids: ["indexed"] },
			knowledgeBases,
		),
	).toBe("no-cases");
});

test("reads only the first linked knowledge base", () => {
	expect(
		testsetAttentionOf(
			{ case_count: 1, knowledge_base_ids: ["indexed", "deleted"] },
			knowledgeBases,
		),
	).toBeNull();
});

test("a testset is ready, waits for a step, or needs attention", () => {
	expect(
		testsetStatusOf(
			{ case_count: 3, knowledge_base_ids: ["indexed"] },
			knowledgeBases,
		),
	).toBe("ready");
	expect(
		testsetStatusOf(
			{ case_count: 3, knowledge_base_ids: ["not-indexed"] },
			knowledgeBases,
		),
	).toBe("not_ready");
	expect(
		testsetStatusOf(
			{ case_count: 0, knowledge_base_ids: ["indexed"] },
			knowledgeBases,
		),
	).toBe("not_ready");
	expect(
		testsetStatusOf(
			{ case_count: 3, knowledge_base_ids: ["deleted"] },
			knowledgeBases,
		),
	).toBe("attention");
	expect(
		testsetStatusOf({ case_count: 3, knowledge_base_ids: [] }, knowledgeBases),
	).toBe("attention");
});
