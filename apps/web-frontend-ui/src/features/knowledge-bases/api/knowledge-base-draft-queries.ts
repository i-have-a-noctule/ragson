import { queryOptions, useQuery } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import { pollUntilTerminal } from "@/shared/api/polling";
import { knowledgeBaseKeys } from "./knowledge-base-queries";

export const draftQueryOptions = (knowledgeBaseId: string) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.draft(knowledgeBaseId),
		queryFn: async () =>
			dataOf(
				await api.GET("/knowledge-bases/{knowledge_base_id}/draft", {
					params: { path: { knowledge_base_id: knowledgeBaseId } },
				}),
			),
		refetchInterval: (query) => pollUntilTerminal(query.state.data?.status),
		// A 404 means there is no draft yet, so the page shows the upload step.
		retry: false,
	});

const draftFileQueryOptions = (knowledgeBaseId: string, filePath: string) =>
	queryOptions({
		queryKey: knowledgeBaseKeys.draftFile(knowledgeBaseId, filePath),
		queryFn: async () =>
			dataOf(
				await api.GET(
					"/knowledge-bases/{knowledge_base_id}/draft/files/{file_path}",
					{
						params: {
							path: { knowledge_base_id: knowledgeBaseId, file_path: filePath },
						},
					},
				),
			),
		retry: false,
	});

export function useKnowledgeBaseDraft(knowledgeBaseId: string | null) {
	return useQuery({
		...draftQueryOptions(knowledgeBaseId ?? ""),
		enabled: knowledgeBaseId !== null,
	});
}

export function useDraftFile(knowledgeBaseId: string, filePath: string | null) {
	return useQuery({
		...draftFileQueryOptions(knowledgeBaseId, filePath ?? ""),
		enabled: filePath !== null,
	});
}
