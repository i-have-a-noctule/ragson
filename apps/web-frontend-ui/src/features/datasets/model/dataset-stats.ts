import type { DatasetSummary } from "./dataset-types";

export interface DatasetStats {
	total: number;
	cases: number;
	generated: number;
}

export function datasetStats(
	datasets: readonly Pick<DatasetSummary, "case_count" | "source">[],
): DatasetStats {
	return datasets.reduce<DatasetStats>(
		(stats, dataset) => ({
			total: stats.total + 1,
			cases: stats.cases + dataset.case_count,
			generated: stats.generated + (dataset.source === "generated" ? 1 : 0),
		}),
		{ total: 0, cases: 0, generated: 0 },
	);
}
