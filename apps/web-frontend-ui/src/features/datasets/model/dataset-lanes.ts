import type { DatasetSummary } from "./dataset-types";

export interface DatasetLane {
	knowledgeBaseId: string | null;
	datasets: DatasetSummary[];
	caseCount: number;
}

const laneOf = (
	knowledgeBaseId: string | null,
	datasets: DatasetSummary[],
): DatasetLane => ({
	knowledgeBaseId,
	datasets,
	caseCount: datasets.reduce((total, dataset) => total + dataset.case_count, 0),
});

// One lane per knowledge base, in the given order, even when it has no dataset yet. A dataset
// linked to several knowledge bases shows in each; one linked to none listed gets a last lane.
export function datasetLanes(
	knowledgeBaseIds: readonly string[],
	datasets: readonly DatasetSummary[],
): DatasetLane[] {
	const lanes = knowledgeBaseIds.map((knowledgeBaseId) =>
		laneOf(
			knowledgeBaseId,
			datasets.filter((dataset) =>
				dataset.knowledge_base_ids.includes(knowledgeBaseId),
			),
		),
	);
	const unlisted = datasets.filter(
		(dataset) =>
			!dataset.knowledge_base_ids.some((knowledgeBaseId) =>
				knowledgeBaseIds.includes(knowledgeBaseId),
			),
	);
	return unlisted.length > 0 ? [...lanes, laneOf(null, unlisted)] : lanes;
}
