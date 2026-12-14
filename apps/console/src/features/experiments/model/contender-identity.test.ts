import { expect, test } from "vitest";
import { EMPTY_STRATEGY_DIRECTORY } from "@/features/strategies";
import { contenderIdentitiesOf } from "./contender-identity";
import type { Contender } from "./experiment-types";

const contender = (
	overrides: Partial<Contender> & Pick<Contender, "contender_id">,
): Contender => ({
	strategy: "simple",
	index_id: "default",
	// The identity never reads the parameters.
	parameters: {} as Contender["parameters"],
	query_enrichment: {},
	provider_selections: {},
	...overrides,
});

const baseline = contender({
	contender_id: "baseline",
	index_id: "semantic-p95-buffer1-max2000-contextual",
	providers_used: [
		{
			role: "embedding",
			connection_id: "openai",
			provider_type: "openai",
			model: "text-embedding-3-small",
			via_fallback: false,
		},
	],
	vector_store: {
		connection_id: "lancedb",
		display_name: "LanceDB",
		kind: "vector_store",
		store_type: "lancedb",
	},
});
const older = contender({
	contender_id: "older",
	provider_selections: {
		embedding: { connection_id: "gemini", model: "gemini-embedding-001" },
	},
});

test("each contender keeps its name, its changed count and the facts of its second line", () => {
	const identities = contenderIdentitiesOf(
		{ contenders: [baseline, older], baseline_contender_id: "baseline" },
		[0, 3],
		[],
		EMPTY_STRATEGY_DIRECTORY,
	);

	expect(identities.get("baseline")).toEqual({
		name: "● simple",
		shortLabel: "simple",
		fullName: "simple · Semantic p95 · Contextual +2",
		isBaseline: true,
		changedCount: 0,
		embedding: { model: "text-embedding-3-small", providerType: "openai" },
		vectorStore: { name: "LanceDB", storeType: "lancedb" },
		indexId: "semantic-p95-buffer1-max2000-contextual",
		chunking: null,
	});
	expect(identities.get("older")).toEqual({
		name: "▲ simple",
		shortLabel: "simple",
		fullName: "simple · Default index",
		isBaseline: false,
		changedCount: 3,
		embedding: { model: "gemini-embedding-001", providerType: null },
		vectorStore: null,
		indexId: "default",
		chunking: null,
	});
});
