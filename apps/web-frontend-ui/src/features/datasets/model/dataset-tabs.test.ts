import { expect, test } from "vitest";

import {
	countOfSource,
	datasetsOfTab,
	datasetsSearchSchema,
	knowledgeBaseLinkOf,
	knowledgeBasesWithoutDataset,
} from "./dataset-tabs";
import type { DatasetSummary } from "./dataset-types";

const summary = (
	datasetId: string,
	source: DatasetSummary["source"],
	knowledgeBaseIds: string[],
): DatasetSummary => ({
	dataset_id: datasetId,
	name: datasetId,
	description: "",
	knowledge_base_ids: knowledgeBaseIds,
	case_count: 3,
	source,
	created_at: "2026-10-23T00:00:00Z",
	updated_at: "2026-10-23T00:00:00Z",
});

const datasets = [
	summary("seed", "seed", ["noctule"]),
	summary("smoke", "generated", ["general"]),
	summary("by-hand", "user", ["noctule", "general"]),
];

test("lists every dataset on the All tab and one source on the others", () => {
	expect(datasetsOfTab(datasets, "all")).toHaveLength(3);
	expect(
		datasetsOfTab(datasets, "generated").map((dataset) => dataset.dataset_id),
	).toEqual(["smoke"]);
	expect(countOfSource(datasets, "user")).toBe(1);
});

test("shows the first knowledge base and counts the other links", () => {
	expect(knowledgeBaseLinkOf(datasets[2], ["noctule", "general"])).toEqual({
		knowledgeBaseId: "noctule",
		isListed: true,
		otherCount: 1,
	});
});

test("flags a knowledge base that is gone from this server, or none at all", () => {
	expect(
		knowledgeBaseLinkOf({ knowledge_base_ids: ["deleted"] }, ["noctule"]),
	).toEqual({ knowledgeBaseId: "deleted", isListed: false, otherCount: 0 });
	expect(knowledgeBaseLinkOf({ knowledge_base_ids: [] }, ["noctule"])).toEqual({
		knowledgeBaseId: null,
		isListed: false,
		otherCount: 0,
	});
});

test("finds the knowledge bases that no dataset asks about", () => {
	expect(
		knowledgeBasesWithoutDataset(["noctule", "general", "testing"], datasets),
	).toEqual(["testing"]);
});

test("drops an unknown source from the link instead of failing", () => {
	expect(datasetsSearchSchema.parse({ source: "imported" })).toEqual({
		source: undefined,
	});
});
