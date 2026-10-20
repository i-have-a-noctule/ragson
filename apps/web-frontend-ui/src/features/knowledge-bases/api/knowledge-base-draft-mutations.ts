import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import { uploadFormData } from "../model/upload-limits";
import { knowledgeBaseKeys } from "./knowledge-base-queries";

// Root key of the datasets feature (features/datasets/api/dataset-queries.ts). Datasets come after
// knowledge bases in the feature order, so this feature cannot import its key factory.
const DATASETS_ROOT_KEY = ["datasets"] as const;

interface StartDraftInput {
	knowledgeBaseId: string;
	title: string | null;
	files: readonly File[];
}

export function useStartDraft() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async ({ knowledgeBaseId, title, files }: StartDraftInput) =>
			dataOf(
				await api.POST("/knowledge-bases/{knowledge_base_id}/draft", {
					params: { path: { knowledge_base_id: knowledgeBaseId } },
					// The generated schema types binary uploads as strings; the multipart body carries
					// File objects, which bodySerializer sends as they are.
					body: { title, files: files as unknown as string[] },
					bodySerializer: (body) => uploadFormData(body.title ?? null, files),
				}),
			),
		onSuccess: (draft) =>
			queryClient.setQueryData(
				knowledgeBaseKeys.draft(draft.knowledge_base_id),
				draft,
			),
	});
}

export function usePublishDraft() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (knowledgeBaseId: string) =>
			dataOf(
				await api.POST("/knowledge-bases/{knowledge_base_id}/draft/publish", {
					params: { path: { knowledge_base_id: knowledgeBaseId } },
				}),
			),
		// The server forgets a published draft, so only the list changes; refetching the draft would
		// just return 404.
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: knowledgeBaseKeys.list() }),
	});
}

export function useDiscardDraft() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (knowledgeBaseId: string) => {
			await api.DELETE("/knowledge-bases/{knowledge_base_id}/draft", {
				params: { path: { knowledge_base_id: knowledgeBaseId } },
			});
		},
		onSuccess: (_, knowledgeBaseId) =>
			queryClient.removeQueries({
				queryKey: knowledgeBaseKeys.draft(knowledgeBaseId),
			}),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: knowledgeBaseKeys.list() }),
	});
}

export function useDeleteKnowledgeBase() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (knowledgeBaseId: string) => {
			await api.DELETE("/knowledge-bases/{knowledge_base_id}", {
				params: { path: { knowledge_base_id: knowledgeBaseId } },
			});
		},
		onSettled: async () => {
			await queryClient.invalidateQueries({ queryKey: knowledgeBaseKeys.all });
			await queryClient.invalidateQueries({ queryKey: DATASETS_ROOT_KEY });
		},
	});
}
