import { expect, test } from "vitest";

import { contendersSummary } from "./contender-summary";

const label = (strategy: string) => `Label of ${strategy}`;

test("gives each contender its marker and lists the full names in order", () => {
	expect(
		contendersSummary(
			{
				contender_names: ["Hybrid BM25 · top_k 4", "Hybrid BM25 · top_k 8"],
				strategies: ["hybrid_bm25"],
			},
			label,
		),
	).toEqual({
		markers: ["●", "▲"],
		text: "● Hybrid BM25 · top_k 4, ▲ Hybrid BM25 · top_k 8",
	});
});

test("falls back to the architecture labels for an older experiment", () => {
	expect(
		contendersSummary(
			{ contender_names: [], strategies: ["simple", "hybrid_bm25"] },
			label,
		).text,
	).toBe("● Label of simple, ▲ Label of hybrid_bm25");
});
