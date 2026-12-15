import { queryOptions } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import { FAST_POLL_INTERVAL_MS, POLL_INTERVAL_MS } from "@/shared/api/polling";
import type {
	EntityGraphSearch,
	EntityGraphStatus,
} from "../model/entity-graph";
import { knowledgeBaseKeys } from "./knowledge-base-queries";

export const ENTITY_GRAPH_PATH =
	"/knowledge-bases/{knowledge_base_id}/indexes/{index_id}/entity-graph";

export const entityGraphRequest = (index: EntityGraphSearch) => ({
	path: {
		knowledge_base_id: index.knowledgeBaseId,
		index_id: index.indexId,
	},
	query: {
		embedding_model: index.embeddingModel,
		vector_store_connection_id: index.vectorStoreConnectionId,
	},
});

/** An agent saves its batches outside this screen, so an unfinished graph is read again. */
function pollIntervalOf(status: EntityGraphStatus | undefined) {
	switch (status) {
		case "building":
			return FAST_POLL_INTERVAL_MS;
		case "not_built":
		case "extracting":
		case "out_of_date":
			return POLL_INTERVAL_MS;
		default:
			return false;
	}
}

export const entityGraphQueryOptions = (index: EntityGraphSearch) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.entityGraph(index),
		queryFn: async () =>
			dataOf(
				await api.GET(ENTITY_GRAPH_PATH, { params: entityGraphRequest(index) }),
			),
		refetchInterval: (query) => pollIntervalOf(query.state.data?.status),
	});
