import { expect, test } from "vitest";

import { contendersSummary } from "./contender-summary";

const label = (strategy: string) => `Label of ${strategy}`;

test("lists the contender names in order", () => {
	expect(
		contendersSummary(
			{
				contender_names: ["Hybrid BM25 · top_k 4", "Hybrid BM25 · top_k 8"],
				strategies: ["hybrid_bm25"],
			},
			label,
		),
	).toBe("Hybrid BM25 · top_k 4, Hybrid BM25 · top_k 8");
});

test("falls back to the architecture labels for an older experiment", () => {
	expect(
		contendersSummary(
			{ contender_names: [], strategies: ["simple", "hybrid_bm25"] },
			label,
		),
	).toBe("Label of simple, Label of hybrid_bm25");
});
