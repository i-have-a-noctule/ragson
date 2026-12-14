import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type {
	IndexBuildRequest,
	IndexInfo,
	IndexReference,
	KnowledgeBaseDetails,
} from "../model/knowledge-base-types";
import { knowledgeBaseKeys } from "./knowledge-base-queries";

function useInvalidateKnowledgeBases() {
	const queryClient = useQueryClient();
	return () =>
		queryClient.invalidateQueries({ queryKey: knowledgeBaseKeys.all });
}

export function useBuildIndex() {
	const invalidateKnowledgeBases = useInvalidateKnowledgeBases();
	return useMutation({
		mutationFn: async ({
			knowledgeBaseId,
			build,
		}: {
			knowledgeBaseId: string;
			build: IndexBuildRequest;
		}) =>
			dataOf(
				await api.POST("/knowledge-bases/{knowledge_base_id}/indexes", {
					params: { path: { knowledge_base_id: knowledgeBaseId } },
					body: build,
				}),
			),
		onSettled: invalidateKnowledgeBases,
	});
}

export function useUpdateKnowledgeBaseDetails() {
	const invalidateKnowledgeBases = useInvalidateKnowledgeBases();
	return useMutation({
		mutationFn: async ({
			knowledgeBaseId,
			details,
		}: {
			knowledgeBaseId: string;
			details: KnowledgeBaseDetails;
		}) =>
			dataOf(
				await api.PATCH("/knowledge-bases/{knowledge_base_id}", {
					params: { path: { knowledge_base_id: knowledgeBaseId } },
					body: details,
				}),
			),
		onSettled: invalidateKnowledgeBases,
	});
}

export function useMakeDefaultIndex() {
	const invalidateKnowledgeBases = useInvalidateKnowledgeBases();
	return useMutation({
		mutationFn: async (index: IndexInfo) => {
			await api.POST(
				"/knowledge-bases/{knowledge_base_id}/indexes/{index_id}/default",
				{
					params: {
						path: {
							knowledge_base_id: index.knowledge_base_id,
							index_id: index.index_id,
						},
						query: {
							embedding_model: index.embedding_model,
							vector_store_connection_id: index.vector_store_connection_id,
						},
					},
				},
			);
		},
		onSettled: invalidateKnowledgeBases,
	});
}

export function useDeleteIndexes() {
	const invalidateKnowledgeBases = useInvalidateKnowledgeBases();
	return useMutation({
		mutationFn: async ({
			knowledgeBaseId,
			indexes,
		}: {
			knowledgeBaseId: string;
			indexes: IndexReference[];
		}) =>
			dataOf(
				await api.POST(
					"/knowledge-bases/{knowledge_base_id}/indexes/batch-delete",
					{
						params: { path: { knowledge_base_id: knowledgeBaseId } },
						body: { indexes },
					},
				),
			),
		onSettled: invalidateKnowledgeBases,
	});
}
