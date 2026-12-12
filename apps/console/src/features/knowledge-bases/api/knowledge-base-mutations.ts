import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { ProviderSelection } from "@/features/providers";
import { api, dataOf } from "@/shared/api/client";
import type {
	IndexBuildRequest,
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

function embeddingQuery(embedding: ProviderSelection | null) {
	return embedding
		? {
				embedding_connection_id: embedding.connection_id,
				embedding_model: embedding.model,
			}
		: {};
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
		mutationFn: async ({
			knowledgeBaseId,
			indexId,
			embedding,
			vectorStoreConnectionId,
		}: {
			knowledgeBaseId: string;
			indexId: string;
			embedding: ProviderSelection | null;
			vectorStoreConnectionId: string;
		}) => {
			await api.POST(
				"/knowledge-bases/{knowledge_base_id}/indexes/{index_id}/default",
				{
					params: {
						path: { knowledge_base_id: knowledgeBaseId, index_id: indexId },
						query: {
							...embeddingQuery(embedding),
							vector_store_connection_id: vectorStoreConnectionId,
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
