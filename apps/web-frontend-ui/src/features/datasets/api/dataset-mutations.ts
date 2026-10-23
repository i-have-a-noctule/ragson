import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type {
	DatasetCaseDraft,
	DatasetDraft,
	DatasetGenerationRequest,
	DatasetPatch,
} from "../model/dataset-types";
import { datasetUploadFormData } from "../model/dataset-upload";
import { datasetKeys } from "./dataset-queries";

function useInvalidateDatasets() {
	const queryClient = useQueryClient();
	return () => queryClient.invalidateQueries({ queryKey: datasetKeys.all });
}

const datasetPath = (datasetId: string) => ({
	params: { path: { dataset_id: datasetId } },
});

export function useCreateDataset() {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async (draft: DatasetDraft) =>
			dataOf(await api.POST("/datasets", { body: draft })),
		onSuccess: invalidateDatasets,
	});
}

interface ImportDatasetFileInput {
	file: File;
	knowledgeBaseId: string;
	name: string;
}

export function useImportDatasetFile() {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async ({
			file,
			knowledgeBaseId,
			name,
		}: ImportDatasetFileInput) =>
			dataOf(
				await api.POST("/datasets/import-file", {
					// The generated schema types binary uploads as strings; the multipart body carries
					// the File object, which bodySerializer sends as it is.
					body: {
						file: file as unknown as string,
						knowledge_base_id: knowledgeBaseId,
						name,
					},
					bodySerializer: () =>
						datasetUploadFormData(file, knowledgeBaseId, name),
				}),
			),
		onSuccess: invalidateDatasets,
	});
}

export function useStartDatasetGeneration() {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async (request: DatasetGenerationRequest) =>
			dataOf(await api.POST("/datasets/generations", { body: request })),
		onSuccess: invalidateDatasets,
	});
}

export function useExportDataset() {
	return useMutation({
		mutationFn: async (datasetId: string) =>
			dataOf(
				await api.GET("/datasets/{dataset_id}/export", datasetPath(datasetId)),
			),
	});
}

export function useUpdateDataset(datasetId: string) {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async (patch: DatasetPatch) =>
			dataOf(
				await api.PATCH("/datasets/{dataset_id}", {
					...datasetPath(datasetId),
					body: patch,
				}),
			),
		onSuccess: invalidateDatasets,
	});
}

export function useDeleteDataset() {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async (datasetId: string) => {
			await api.DELETE("/datasets/{dataset_id}", datasetPath(datasetId));
		},
		onSuccess: invalidateDatasets,
	});
}

export function useAssignDatasetKnowledgeBases() {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async ({
			datasetId,
			knowledgeBaseIds,
		}: {
			datasetId: string;
			knowledgeBaseIds: string[];
		}) =>
			dataOf(
				await api.PUT("/datasets/{dataset_id}/knowledge-bases", {
					...datasetPath(datasetId),
					body: { knowledge_base_ids: knowledgeBaseIds },
				}),
			),
		onSuccess: invalidateDatasets,
	});
}

export function useAddDatasetCase(datasetId: string) {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async (draft: DatasetCaseDraft) =>
			dataOf(
				await api.POST("/datasets/{dataset_id}/cases", {
					...datasetPath(datasetId),
					body: draft,
				}),
			),
		onSuccess: invalidateDatasets,
	});
}

export function useUpdateDatasetCase(datasetId: string) {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async ({
			caseId,
			draft,
		}: {
			caseId: string;
			draft: DatasetCaseDraft;
		}) =>
			dataOf(
				await api.PATCH("/datasets/{dataset_id}/cases/{case_id}", {
					params: { path: { dataset_id: datasetId, case_id: caseId } },
					body: draft,
				}),
			),
		onSuccess: invalidateDatasets,
	});
}

export function useDeleteDatasetCase(datasetId: string) {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async (caseId: string) => {
			await api.DELETE("/datasets/{dataset_id}/cases/{case_id}", {
				params: { path: { dataset_id: datasetId, case_id: caseId } },
			});
		},
		onSuccess: invalidateDatasets,
	});
}
