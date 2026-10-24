import { expect, test } from "vitest";

import { datasetLanes } from "./dataset-lanes";
import type { DatasetSummary } from "./dataset-types";

const summary = (
	datasetId: string,
	knowledgeBaseIds: string[],
	caseCount: number,
): DatasetSummary => ({
	dataset_id: datasetId,
	name: datasetId,
	description: "",
	knowledge_base_ids: knowledgeBaseIds,
	case_count: caseCount,
	source: "user",
	created_at: "2026-10-23T00:00:00Z",
	updated_at: "2026-10-23T00:00:00Z",
});

test("keeps one lane per knowledge base, empty ones included", () => {
	const lanes = datasetLanes(
		["noctule", "general", "testing"],
		[
			summary("seed", ["noctule"], 27),
			summary("mixed", ["noctule"], 30),
			summary("smoke", ["general"], 15),
		],
	);
	expect(
		lanes.map((lane) => [
			lane.knowledgeBaseId,
			lane.datasets.map((dataset) => dataset.dataset_id),
			lane.caseCount,
		]),
	).toEqual([
		["noctule", ["seed", "mixed"], 57],
		["general", ["smoke"], 15],
		["testing", [], 0],
	]);
});

test("shows a dataset in every listed knowledge base it is linked to", () => {
	const lanes = datasetLanes(
		["noctule", "general"],
		[summary("shared", ["noctule", "general"], 4)],
	);
	expect(lanes.map((lane) => lane.datasets.length)).toEqual([1, 1]);
});

test("puts datasets without a listed knowledge base in a last lane", () => {
	const lanes = datasetLanes(
		["noctule"],
		[summary("orphan", [], 3), summary("moved", ["deleted"], 2)],
	);
	expect(lanes.at(-1)).toMatchObject({ knowledgeBaseId: null, caseCount: 5 });
	expect(datasetLanes(["noctule"], [])).toHaveLength(1);
});
