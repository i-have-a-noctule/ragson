import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type {
	DatasetCaseDraft,
	DatasetCasePatch,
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

const casePath = (datasetId: string, caseId: string) => ({
	params: { path: { dataset_id: datasetId, case_id: caseId } },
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

export function useDeleteDatasets() {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async (datasetIds: string[]) =>
			dataOf(
				await api.POST("/datasets/batch-delete", {
					body: { dataset_ids: datasetIds },
				}),
			),
		onSettled: invalidateDatasets,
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
			patch,
		}: {
			caseId: string;
			patch: DatasetCasePatch;
		}) =>
			dataOf(
				await api.PATCH("/datasets/{dataset_id}/cases/{case_id}", {
					...casePath(datasetId, caseId),
					body: patch,
				}),
			),
		onSuccess: invalidateDatasets,
	});
}

// The server has no batch endpoint for cases, and every case write rewrites the dataset, so the
// bulk mutations send one request after another and refetch once at the end.
export function useUpdateDatasetCases(datasetId: string) {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async ({
			caseIds,
			patch,
		}: {
			caseIds: readonly string[];
			patch: DatasetCasePatch;
		}) => {
			for (const caseId of caseIds)
				dataOf(
					await api.PATCH("/datasets/{dataset_id}/cases/{case_id}", {
						...casePath(datasetId, caseId),
						body: patch,
					}),
				);
		},
		onSettled: invalidateDatasets,
	});
}

export function useDeleteDatasetCases(datasetId: string) {
	const invalidateDatasets = useInvalidateDatasets();
	return useMutation({
		mutationFn: async (caseIds: readonly string[]) => {
			for (const caseId of caseIds)
				await api.DELETE(
					"/datasets/{dataset_id}/cases/{case_id}",
					casePath(datasetId, caseId),
				);
		},
		onSettled: invalidateDatasets,
	});
}
