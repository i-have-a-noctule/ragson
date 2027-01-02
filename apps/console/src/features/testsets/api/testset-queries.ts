import { queryOptions, useQuery } from "@tanstack/react-query";

import type { ProviderSelection } from "@/features/providers";
import { api, dataOf } from "@/shared/api/client";

export const testsetKeys = {
	all: ["testsets"] as const,
	list: (knowledgeBaseId: string | null) =>
		[...testsetKeys.all, "list", knowledgeBaseId] as const,
	detail: (testsetId: string) =>
		[...testsetKeys.all, "detail", testsetId] as const,
	generation: (generationId: string) =>
		[...testsetKeys.all, "generation", generationId] as const,
	generations: () => [...testsetKeys.all, "generations"] as const,
	generationImages: (
		knowledgeBaseId: string | null,
		languageModel: ProviderSelection | null,
	) =>
		[
			...testsetKeys.all,
			"generation-images",
			knowledgeBaseId,
			languageModel?.connection_id,
			languageModel?.model,
		] as const,
};

export const testsetsQueryOptions = (knowledgeBaseId: string | null = null) =>
	queryOptions({
		queryKey: testsetKeys.list(knowledgeBaseId),
		queryFn: async () =>
			dataOf(
				await api.GET("/testsets", {
					params: {
						query: knowledgeBaseId
							? { knowledge_base_id: knowledgeBaseId }
							: {},
					},
				}),
			),
	});

export const testsetQueryOptions = (testsetId: string) =>
	queryOptions({
		queryKey: testsetKeys.detail(testsetId),
		queryFn: async () =>
			dataOf(
				await api.GET("/testsets/{testset_id}", {
					params: { path: { testset_id: testsetId } },
				}),
			),
	});

export function useTestsets(knowledgeBaseId: string | null = null) {
	return useQuery(testsetsQueryOptions(knowledgeBaseId));
}

/** What a generation would do with the images; the default model when none is picked. */
export function useGenerationImages(
	knowledgeBaseId: string | null,
	languageModel: ProviderSelection | null,
) {
	const hasModel = languageModel === null || Boolean(languageModel.model);
	return useQuery({
		queryKey: testsetKeys.generationImages(knowledgeBaseId, languageModel),
		enabled: Boolean(knowledgeBaseId) && hasModel,
		queryFn: async () =>
			dataOf(
				await api.GET("/testsets/generations/images", {
					params: {
						query: {
							knowledge_base_id: knowledgeBaseId ?? "",
							connection_id: languageModel?.connection_id,
							model: languageModel?.model,
						},
					},
				}),
			),
	});
}

export function useTestsetGenerationModel(testsetId: string | null) {
	const testset = useQuery({
		...testsetQueryOptions(testsetId ?? ""),
		enabled: testsetId !== null,
	});
	return testset.data?.generation?.model ?? null;
}
