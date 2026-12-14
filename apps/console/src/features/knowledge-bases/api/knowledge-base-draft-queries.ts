import { queryOptions, useQuery } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import {
	FAST_POLL_INTERVAL_MS,
	POLL_INTERVAL_MS,
	pollUntilTerminal,
} from "@/shared/api/polling";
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
		refetchInterval: (query) =>
			pollUntilTerminal(query.state.data?.status, FAST_POLL_INTERVAL_MS),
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

export const organisersQueryOptions = () =>
	queryOptions({
		queryKey: knowledgeBaseKeys.organisers(),
		queryFn: async () => dataOf(await api.GET("/knowledge-bases/organisers")),
	});

// The routes are server configuration, so they stay fresh for the whole session.
const fileHandlingQueryOptions = () =>
	queryOptions({
		queryKey: knowledgeBaseKeys.fileHandling(),
		queryFn: async () =>
			dataOf(await api.GET("/knowledge-bases/file-handling")),
		staleTime: Number.POSITIVE_INFINITY,
	});

export const useFileHandling = () => useQuery(fileHandlingQueryOptions());

// A published draft is forgotten by the server, so after publishing the page keeps reading the
// cached draft instead of refetching a 404.
export function useKnowledgeBaseDraft(
	knowledgeBaseId: string | null,
	{ isLive }: { isLive: boolean } = { isLive: true },
) {
	return useQuery({
		...draftQueryOptions(knowledgeBaseId ?? ""),
		enabled: knowledgeBaseId !== null && isLive,
	});
}

export function useDraftOrganisers({
	isWaitingForModel,
}: {
	isWaitingForModel: boolean;
}) {
	return useQuery({
		...organisersQueryOptions(),
		refetchInterval: isWaitingForModel ? POLL_INTERVAL_MS : false,
	});
}

export function useDraftFile(knowledgeBaseId: string, filePath: string | null) {
	return useQuery({
		...draftFileQueryOptions(knowledgeBaseId, filePath ?? ""),
		enabled: filePath !== null,
	});
}
