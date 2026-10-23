import { queryOptions, useQuery } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";

export const datasetKeys = {
	all: ["datasets"] as const,
	list: (knowledgeBaseId: string | null) =>
		[...datasetKeys.all, "list", knowledgeBaseId] as const,
	detail: (datasetId: string) =>
		[...datasetKeys.all, "detail", datasetId] as const,
	generation: (generationId: string) =>
		[...datasetKeys.all, "generation", generationId] as const,
};

export const datasetsQueryOptions = (knowledgeBaseId: string | null = null) =>
	queryOptions({
		queryKey: datasetKeys.list(knowledgeBaseId),
		queryFn: async () =>
			dataOf(
				await api.GET("/datasets", {
					params: {
						query: knowledgeBaseId
							? { knowledge_base_id: knowledgeBaseId }
							: {},
					},
				}),
			),
	});

export const datasetQueryOptions = (datasetId: string) =>
	queryOptions({
		queryKey: datasetKeys.detail(datasetId),
		queryFn: async () =>
			dataOf(
				await api.GET("/datasets/{dataset_id}", {
					params: { path: { dataset_id: datasetId } },
				}),
			),
	});

export function useDatasets(knowledgeBaseId: string | null = null) {
	return useQuery(datasetsQueryOptions(knowledgeBaseId));
}

export function useDatasetGenerationModel(datasetId: string | null) {
	const dataset = useQuery({
		...datasetQueryOptions(datasetId ?? ""),
		enabled: datasetId !== null,
	});
	return dataset.data?.generation?.model ?? null;
}
