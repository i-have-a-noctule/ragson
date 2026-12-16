import { expect, test } from "vitest";

import { readinessNote, testsetStats } from "./testset-stats";

const knowledgeBases = [
	{ id: "policies", ingested: true },
	{ id: "tickets", ingested: false },
	{ id: "empty", ingested: true },
];

test("counts testsets, cases, sources, coverage and testsets ready to run", () => {
	expect(
		testsetStats(
			[
				{
					case_count: 120,
					source: "generated",
					knowledge_base_ids: ["policies"],
				},
				{ case_count: 48, source: "user", knowledge_base_ids: ["tickets"] },
				{ case_count: 5, source: "seed", knowledge_base_ids: ["policies"] },
				{ case_count: 2, source: "user", knowledge_base_ids: ["deleted"] },
			],
			knowledgeBases,
		),
	).toEqual({
		total: 4,
		cases: 175,
		bySource: { generated: 1, user: 2, benchmark: 0, seed: 1 },
		knowledgeBases: 3,
		coveredKnowledgeBases: 2,
		readyToRun: 2,
		notReady: 1,
		needAttention: 1,
	});
});

test("returns zeros for no testsets", () => {
	expect(testsetStats([], [])).toEqual({
		total: 0,
		cases: 0,
		bySource: { generated: 0, user: 0, benchmark: 0, seed: 0 },
		knowledgeBases: 0,
		coveredKnowledgeBases: 0,
		readyToRun: 0,
		notReady: 0,
		needAttention: 0,
	});
});

test("names the waiting and the broken testsets apart", () => {
	expect(readinessNote({ notReady: 2, needAttention: 1 })).toBe(
		"2 not ready · 1 needs attention",
	);
	expect(readinessNote({ notReady: 0, needAttention: 3 })).toBe(
		"3 need attention",
	);
	expect(readinessNote({ notReady: 0, needAttention: 0 })).toBe(
		"Every test set can run",
	);
});
