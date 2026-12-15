import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type {
	EntityGraphExtractor,
	EntityGraphSearch,
} from "../model/entity-graph";
import { ENTITY_GRAPH_PATH, entityGraphRequest } from "./entity-graph-queries";
import { knowledgeBaseKeys } from "./knowledge-base-queries";

export function useBuildEntityGraph(index: EntityGraphSearch) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (extractor: EntityGraphExtractor) =>
			dataOf(
				await api.POST(ENTITY_GRAPH_PATH, {
					params: entityGraphRequest(index),
					body: { extractor },
				}),
			),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: knowledgeBaseKeys.all }),
	});
}

export function useDeleteEntityGraph(index: EntityGraphSearch) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async () => {
			await api.DELETE(ENTITY_GRAPH_PATH, {
				params: entityGraphRequest(index),
			});
		},
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: knowledgeBaseKeys.all }),
	});
}
