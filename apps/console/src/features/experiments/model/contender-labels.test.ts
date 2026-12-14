import { expect, test } from "vitest";
import {
	EMPTY_STRATEGY_DIRECTORY,
	type StrategyParameterCatalog,
} from "@/features/strategies";
import {
	contenderLabel,
	contenderNamesOf,
	contenderShortLabel,
} from "./contender-labels";
import type { Contender } from "./experiment-types";

const contender = (name: string | null): Contender => ({
	contender_id: "a",
	name,
	strategy: "hybrid_bm25",
	index_id: "semantic",
	parameters: {} as Contender["parameters"],
	query_enrichment: {},
	provider_selections: {},
	providers_used: [],
});

const hybridCatalog: StrategyParameterCatalog = {
	strategy: "hybrid_bm25",
	label: "Hybrid BM25",
	short_label: "Hybrid",
	description: "",
	pipeline: [],
	parameters: [],
	available: true,
	unavailable_reason: null,
};
const directory = new Map([["hybrid_bm25" as const, hybridCatalog]]);

test("a contender without a saved name shows its architecture and index", () => {
	expect(contenderLabel(contender("Hybrid BM25 · Top k 8"), directory)).toBe(
		"Hybrid BM25 · Top k 8",
	);
	expect(contenderLabel(contender(null), directory)).toBe(
		"Hybrid BM25 · Semantic",
	);
	expect(contenderLabel(contender(null), EMPTY_STRATEGY_DIRECTORY)).toBe(
		"hybrid_bm25 · Semantic",
	);
});

test("each contender shows its marker and its short label", () => {
	const names = contenderNamesOf(
		[
			{ ...contender(null), contender_id: "a" },
			{ ...contender(null), contender_id: "b" },
			{ ...contender("Fast"), contender_id: "c" },
		],
		directory,
	);
	expect([...names.values()]).toEqual([
		"● Hybrid BM25",
		"▲ Hybrid BM25",
		"■ Fast",
	]);
});

test("a long saved name gives way to the architecture and its query techniques", () => {
	const long = {
		...contender("Hybrid BM25 · index semantic-p95-buffer1-max2000-contextual"),
		query_enrichment: { rewriting: { keep_original_query: true } },
	};
	expect(contenderShortLabel(long, directory)).toBe("Hybrid BM25 + Rewrite");
	expect(
		contenderShortLabel(contender("Simple + Lance + Cohere"), directory),
	).toBe("Simple + Lance + Cohere");
});
