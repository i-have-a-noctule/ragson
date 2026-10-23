import { expect, test } from "vitest";

import {
	datasetsForKnowledgeBase,
	knowledgeBaseLabel,
	NO_KNOWLEDGE_BASE_LABEL,
	primaryKnowledgeBaseId,
} from "./dataset-knowledge-bases";
import type { DatasetSummary } from "./dataset-types";

test("labels one, several or no knowledge bases", () => {
	expect(knowledgeBaseLabel(["noctule_corp"])).toBe("noctule_corp");
	expect(knowledgeBaseLabel(["noctule_corp", "general_example"])).toBe(
		"noctule_corp +1",
	);
	expect(knowledgeBaseLabel([])).toBe(NO_KNOWLEDGE_BASE_LABEL);
});

test("the first knowledge base is the primary one", () => {
	expect(primaryKnowledgeBaseId(["a", "b"])).toBe("a");
	expect(primaryKnowledgeBaseId([])).toBeNull();
});

const summary = (
	datasetId: string,
	knowledgeBaseIds: string[],
): DatasetSummary => ({
	dataset_id: datasetId,
	name: datasetId,
	description: "",
	source: "user",
	knowledge_base_ids: knowledgeBaseIds,
	case_count: 0,
	created_at: "2026-10-22T00:00:00Z",
	updated_at: "2026-10-22T00:00:00Z",
});

test("lists the datasets assigned to one knowledge base", () => {
	const datasets = [
		summary("a", ["kb"]),
		summary("b", ["other", "kb"]),
		summary("c", []),
	];
	expect(
		datasetsForKnowledgeBase(datasets, "kb").map(
			(dataset) => dataset.dataset_id,
		),
	).toEqual(["a", "b"]);
});
