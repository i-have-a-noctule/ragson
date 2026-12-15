import { describe, expect, it } from "vitest";
import {
	describeExtractionCalls,
	describeExtractors,
	entityGraphAction,
	entityGraphBuildProblem,
	entityGraphSearchOf,
} from "./entity-graph";
import { entityGraphPrompt } from "./entity-graph-prompt";

const halfExtracted = { chunks_total: 10, chunks_extracted: 4 };
const extracted = { chunks_total: 10, chunks_extracted: 10 };
const ready = { hasGraphStore: true, extractionModel: "gpt-5-mini" };

describe("entityGraphAction", () => {
	it("offers one action for each state that is not ready", () => {
		expect(entityGraphAction({ status: "not_built" })).toBe("add");
		expect(entityGraphAction({ status: "extracting" })).toBe("continue");
		expect(entityGraphAction({ status: "out_of_date" })).toBe("update");
		expect(entityGraphAction({ status: "building" })).toBeNull();
		expect(entityGraphAction({ status: "ready" })).toBeNull();
	});
});

describe("entityGraphBuildProblem", () => {
	it("waits until the agent has the facts of every chunk", () => {
		expect(entityGraphBuildProblem("agent", halfExtracted, ready)).toBe(
			"6 chunks have no facts yet",
		);
		expect(entityGraphBuildProblem("agent", extracted, ready)).toBeNull();
	});

	it("needs a model only for the chunks that have no facts", () => {
		const noModel = { ...ready, extractionModel: null };
		expect(entityGraphBuildProblem("model", halfExtracted, noModel)).toContain(
			"Models",
		);
		expect(entityGraphBuildProblem("model", extracted, noModel)).toBeNull();
	});

	it("needs a graph store for both ways", () => {
		const noStore = { ...ready, hasGraphStore: false };
		for (const extractor of ["agent", "model"] as const)
			expect(entityGraphBuildProblem(extractor, extracted, noStore)).toContain(
				"graph store",
			);
	});
});

it("names who found the facts", () => {
	expect(describeExtractors(["agent", "gpt-5-mini"])).toBe(
		"your coding agent and gpt-5-mini",
	);
});

it("names the size of the paid work", () => {
	expect(describeExtractionCalls({ model_calls: 1860 })).toMatch(
		/^Up to 1,860 paid model calls/,
	);
	expect(describeExtractionCalls({ model_calls: 0 })).toMatch(/^No paid/);
});

it("gives the agent the four values that name an index", () => {
	const prompt = entityGraphPrompt(
		entityGraphSearchOf({
			knowledge_base_id: "docs",
			index_id: "default",
			embedding_model: "openai/small",
			vector_store_connection_id: "env:qdrant",
		}),
	);

	for (const value of [
		"build-entity-graph",
		"docs",
		"default",
		"openai/small",
		"env:qdrant",
	])
		expect(prompt).toContain(value);
});
