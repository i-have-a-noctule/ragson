// Catches:
// - a stage that runs on a plan, such as routing or a decision rerank, with no warning before the job
// - a warning for a model whose stage is off
import { describe, expect, it } from "vitest";
import { type ContenderDraft, newContender } from "./contender-draft";
import { modelSelectionsOf } from "./model-selections";

const shared = {
	language: { connection_id: "api", model: "answer" },
	enrichment: { connection_id: "api", model: "enrich" },
	embedding: { connection_id: "api", model: "embed" },
	routing: { connection_id: "plan", model: "route" },
	rerankDecision: { connection_id: "plan", model: "rerank" },
};
const modelsOf = (contender: ContenderDraft) =>
	modelSelectionsOf(contender, shared).flatMap((selection) =>
		selection ? [selection.model] : [],
	);

describe("modelSelectionsOf", () => {
	it("names the model of each stage that runs", () => {
		const contender: ContenderDraft = {
			...newContender([], "hybrid_bm25_rerank", undefined),
			enrichment: { routing: {}, rewriting: {} },
			parameters: { reranker: "decision" },
		};

		expect(modelsOf(contender)).toEqual([
			"answer",
			"embed",
			"enrich",
			"route",
			"rerank",
		]);
	});

	it("leaves out the stages that are off", () => {
		expect(modelsOf(newContender([], "simple", undefined))).toEqual([
			"answer",
			"embed",
		]);
	});
});
