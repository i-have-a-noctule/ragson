import { expect, test } from "vitest";
import {
	EMPTY_STRATEGY_DIRECTORY,
	type StrategyParameterCatalog,
} from "@/features/strategies";
import { contenderLabel, contenderNamesOf } from "./contender-labels";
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
		"Hybrid BM25 · semantic",
	);
	expect(contenderLabel(contender(null), EMPTY_STRATEGY_DIRECTORY)).toBe(
		"hybrid_bm25 · semantic",
	);
});

test("two contenders with one label get a counter", () => {
	const names = contenderNamesOf(
		[
			{ ...contender(null), contender_id: "a" },
			{ ...contender(null), contender_id: "b" },
			{ ...contender("Fast"), contender_id: "c" },
		],
		directory,
	);
	expect([...names.values()]).toEqual([
		"Hybrid BM25 · semantic",
		"Hybrid BM25 · semantic (2)",
		"Fast",
	]);
});
