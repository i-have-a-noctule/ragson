import { expect, test } from "vitest";

import { explainerColumnsOf } from "./explainer-pipeline";
import type { StrategyParameterCatalog } from "./strategy-types";

const catalog: StrategyParameterCatalog = {
	strategy: "hybrid_bm25",
	label: "Hybrid BM25",
	short_label: "Hybrid",
	description: "",
	parameters: [],
	available: true,
	unavailable_reason: null,
	pipeline: [
		[
			{
				id: "vector",
				label: "Vector search",
				kind: "retrieval",
				model_call: null,
				parameter_names: [],
			},
			{
				id: "bm25",
				label: "BM25",
				kind: "retrieval",
				model_call: null,
				parameter_names: [],
			},
		],
		[
			{
				id: "answer",
				label: "Answer",
				kind: "model",
				model_call: { role: "once", does: "Writes the answer." },
				parameter_names: [],
			},
		],
	],
};

test("tells one step per column, with side-by-side stages in one title", () => {
	const [search, answer] = explainerColumnsOf(catalog);

	expect(search?.title).toBe("Vector search and BM25");
	expect(search?.body).toBe(
		"Finds candidate passages for the question. Finds candidate passages for the question.",
	);
	expect(answer?.body).toBe("Writes the answer.");
	expect(answer?.stages).toEqual([
		{ kind: "model", title: "Answer", callsModel: true, isAnswer: true },
	]);
});
