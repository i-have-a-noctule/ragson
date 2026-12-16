import { useMutation, useQueryClient } from "@tanstack/react-query";
import { benchmarkKeys } from "@/features/benchmarks";

import { api, dataOf } from "@/shared/api/client";
import type {
	TestsetCaseDraft,
	TestsetCasePatch,
	TestsetDraft,
	TestsetGenerationRequest,
	TestsetPatch,
} from "../model/testset-types";
import { testsetUploadFormData } from "../model/testset-upload";
import { testsetKeys } from "./testset-queries";

function useInvalidateTestsets() {
	const queryClient = useQueryClient();
	return () => queryClient.invalidateQueries({ queryKey: testsetKeys.all });
}

const testsetPath = (testsetId: string) => ({
	params: { path: { testset_id: testsetId } },
});

const casePath = (testsetId: string, caseId: string) => ({
	params: { path: { testset_id: testsetId, case_id: caseId } },
});

export function useCreateTestset() {
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async (draft: TestsetDraft) =>
			dataOf(await api.POST("/testsets", { body: draft })),
		onSuccess: invalidateTestsets,
	});
}

interface ImportTestsetFileInput {
	file: File;
	knowledgeBaseId: string;
	name: string;
}

export function useImportTestsetFile() {
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async ({
			file,
			knowledgeBaseId,
			name,
		}: ImportTestsetFileInput) =>
			dataOf(
				await api.POST("/testsets/import-file", {
					// The generated schema types binary uploads as strings; the multipart body carries
					// the File object, which bodySerializer sends as it is.
					body: {
						file: file as unknown as string,
						knowledge_base_id: knowledgeBaseId,
						name,
					},
					bodySerializer: () =>
						testsetUploadFormData(file, knowledgeBaseId, name),
				}),
			),
		onSuccess: invalidateTestsets,
	});
}

export function useStartTestsetGeneration() {
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async (request: TestsetGenerationRequest) =>
			dataOf(await api.POST("/testsets/generations", { body: request })),
		onSuccess: invalidateTestsets,
	});
}

export function useCancelTestsetGeneration(generationId: string) {
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async () =>
			dataOf(
				await api.POST("/testsets/generations/{generation_id}/cancel", {
					params: { path: { generation_id: generationId } },
				}),
			),
		onSettled: invalidateTestsets,
	});
}

export function useExportTestset() {
	return useMutation({
		mutationFn: async (testsetId: string) =>
			dataOf(
				await api.GET("/testsets/{testset_id}/export", testsetPath(testsetId)),
			),
	});
}

export function useUpdateTestset(testsetId: string) {
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async (patch: TestsetPatch) =>
			dataOf(
				await api.PATCH("/testsets/{testset_id}", {
					...testsetPath(testsetId),
					body: patch,
				}),
			),
		onSuccess: invalidateTestsets,
	});
}

export function useDeleteTestset() {
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async (testsetId: string) => {
			await api.DELETE("/testsets/{testset_id}", testsetPath(testsetId));
		},
		onSuccess: invalidateTestsets,
	});
}

export function useDeleteTestsets() {
	const queryClient = useQueryClient();
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async (testsetIds: string[]) =>
			dataOf(
				await api.POST("/testsets/batch-delete", {
					body: { testset_ids: testsetIds },
				}),
			),
		onSettled: async () => {
			await invalidateTestsets();
			await queryClient.invalidateQueries({ queryKey: benchmarkKeys.all });
		},
	});
}

export function useAddTestsetCase(testsetId: string) {
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async (draft: TestsetCaseDraft) =>
			dataOf(
				await api.POST("/testsets/{testset_id}/cases", {
					...testsetPath(testsetId),
					body: draft,
				}),
			),
		onSuccess: invalidateTestsets,
	});
}

export function useUpdateTestsetCase(testsetId: string) {
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async ({
			caseId,
			patch,
		}: {
			caseId: string;
			patch: TestsetCasePatch;
		}) =>
			dataOf(
				await api.PATCH("/testsets/{testset_id}/cases/{case_id}", {
					...casePath(testsetId, caseId),
					body: patch,
				}),
			),
		onSuccess: invalidateTestsets,
	});
}

// The server has no batch endpoint for cases, and every case write rewrites the testset, so the
// bulk mutations send one request after another and refetch once at the end.
export function useUpdateTestsetCases(testsetId: string) {
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async ({
			caseIds,
			patch,
		}: {
			caseIds: readonly string[];
			patch: TestsetCasePatch;
		}) => {
			for (const caseId of caseIds)
				dataOf(
					await api.PATCH("/testsets/{testset_id}/cases/{case_id}", {
						...casePath(testsetId, caseId),
						body: patch,
					}),
				);
		},
		onSettled: invalidateTestsets,
	});
}

export function useDeleteTestsetCases(testsetId: string) {
	const invalidateTestsets = useInvalidateTestsets();
	return useMutation({
		mutationFn: async (caseIds: readonly string[]) => {
			for (const caseId of caseIds)
				await api.DELETE(
					"/testsets/{testset_id}/cases/{case_id}",
					casePath(testsetId, caseId),
				);
		},
		onSettled: invalidateTestsets,
	});
}
