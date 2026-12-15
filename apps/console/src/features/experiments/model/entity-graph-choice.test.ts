import { describe, expect, it } from "vitest";
import type { ContenderDraft } from "./contender-draft";
import { addedContender, newContender, withDefaults } from "./contender-draft";
import { entityGraphProblem } from "./entity-graph-choice";

describe("entityGraphProblem", () => {
	it("blocks every state of the graph but ready", () => {
		expect(
			entityGraphProblem("entity_graph", { entityGraphStatus: "ready" }),
		).toBeNull();
		for (const status of [
			"not_built",
			"extracting",
			"building",
			"out_of_date",
			"failed",
		] as const)
			expect(
				entityGraphProblem("entity_graph", { entityGraphStatus: status }),
			).not.toBeNull();
		expect(entityGraphProblem("entity_graph", null)).not.toBeNull();
	});

	it("never blocks another architecture", () => {
		expect(
			entityGraphProblem("simple", { entityGraphStatus: "not_built" }),
		).toBeNull();
	});
});

describe("the index of an entity graph contender", () => {
	const onGraphIndex: ContenderDraft = {
		...newContender([], "entity_graph", undefined),
		indexId: "semantic-p95",
		embeddingModel: { connection_id: "c", model: "m" },
		parameters: { damping: 0.7 },
	};

	it("stays when a contender is added after it", () => {
		const added = addedContender([onGraphIndex], onGraphIndex, undefined);

		expect(added.indexId).toBe("semantic-p95");
		expect(added.embeddingModel?.model).toBe("m");
		expect(added.parameters).toEqual({});
		expect(added.contenderId).not.toBe(onGraphIndex.contenderId);
	});

	it("stays when the settings go back to their defaults", () => {
		expect(withDefaults(onGraphIndex).indexId).toBe("semantic-p95");
		expect(withDefaults(onGraphIndex).parameters).toEqual({});
		expect(withDefaults({ ...onGraphIndex, strategy: "simple" }).indexId).toBe(
			"default",
		);
	});
});
