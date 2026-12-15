import { useMutation, useQueryClient } from "@tanstack/react-query";
import { benchmarkKeys } from "@/features/benchmarks";
import type { ProviderSelection } from "@/features/providers";

import { api, dataOf } from "@/shared/api/client";
import { bundleFormData, relativePathOf } from "../model/bundle-selection";
import type { IndexOptions } from "../model/index-options";
import type { BundleComposerName } from "../model/knowledge-base-draft-types";
import { uploadFormData } from "../model/upload-limits";
import { knowledgeBaseKeys } from "./knowledge-base-queries";

// Root key of the testsets feature (features/testsets/api/testset-queries.ts). Testsets come after
// knowledge bases in the feature order, so this feature cannot import its key factory.
const TESTSETS_ROOT_KEY = ["testsets"] as const;

interface StartDraftInput {
	knowledgeBaseId: string;
	title: string | null;
	files: readonly File[];
	composer: BundleComposerName | null;
	languageModel: ProviderSelection | null;
	parser: Pick<IndexOptions, "parser" | "parser_model">;
}

export function useStartDraft() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async ({
			knowledgeBaseId,
			title,
			files,
			composer,
			languageModel,
			parser,
		}: StartDraftInput) =>
			dataOf(
				await api.POST("/knowledge-bases/{knowledge_base_id}/draft", {
					params: { path: { knowledge_base_id: knowledgeBaseId } },
					// The generated schema types binary uploads as strings; the multipart body carries
					// File objects, which bodySerializer sends as they are.
					body: {
						title,
						composer,
						files: files as unknown as string[],
					},
					bodySerializer: (body) =>
						uploadFormData(
							body.title ?? null,
							files,
							composer,
							languageModel,
							parser,
						),
				}),
			),
		onSuccess: (draft) =>
			queryClient.setQueryData(
				knowledgeBaseKeys.draft(draft.knowledge_base_id),
				draft,
			),
	});
}

interface StartImportInput {
	knowledgeBaseId: string;
	title: string;
	files: readonly File[];
}

export function useStartImport() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async ({ knowledgeBaseId, title, files }: StartImportInput) =>
			dataOf(
				await api.POST("/knowledge-bases/{knowledge_base_id}/draft/import", {
					params: { path: { knowledge_base_id: knowledgeBaseId } },
					// Same multipart cast as useStartDraft: File objects go out as they are.
					body: {
						title,
						files: files as unknown as string[],
						relative_paths: files.map(relativePathOf),
					},
					bodySerializer: () => bundleFormData(title, files),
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
			await queryClient.invalidateQueries({ queryKey: TESTSETS_ROOT_KEY });
		},
	});
}

export function useDeleteKnowledgeBases() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (knowledgeBaseIds: string[]) =>
			dataOf(
				await api.POST("/knowledge-bases/batch-delete", {
					body: { knowledge_base_ids: knowledgeBaseIds },
				}),
			),
		onSettled: async () => {
			await queryClient.invalidateQueries({ queryKey: knowledgeBaseKeys.all });
			await queryClient.invalidateQueries({ queryKey: TESTSETS_ROOT_KEY });
			await queryClient.invalidateQueries({ queryKey: benchmarkKeys.all });
		},
	});
}
