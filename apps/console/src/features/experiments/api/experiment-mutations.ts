import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type { components } from "@/shared/api/schema.gen";
import type {
	ExperimentRequest,
	RescoreRequest,
} from "../model/experiment-types";
import { experimentKeys } from "./experiment-queries";

type ContenderRequestBody = components["schemas"]["ContenderRequest"];

export function useSubmitExperiment() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (request: ExperimentRequest) =>
			dataOf(
				await api.POST("/experiments", {
					body: {
						...request,
						contenders: request.contenders.map((contender) => ({
							...contender,
							// The generated type marks every defaulted parameter and enrichment setting as
							// required; the backend fills in the ones a contender leaves out, so only its
							// changed ones are sent.
							parameters:
								contender.parameters as ContenderRequestBody["parameters"],
							query_enrichment:
								contender.query_enrichment as ContenderRequestBody["query_enrichment"],
						})),
					},
				}),
			),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: experimentKeys.all }),
	});
}

export function useRescoreExperiment(experimentId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (body: RescoreRequest) =>
			dataOf(
				await api.POST("/experiments/{experiment_id}/rescore", {
					params: { path: { experiment_id: experimentId } },
					body,
				}),
			),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: experimentKeys.all }),
	});
}

export function useResumeExperiment(experimentId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async () =>
			dataOf(
				await api.POST("/experiments/{experiment_id}/resume", {
					params: { path: { experiment_id: experimentId } },
				}),
			),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: experimentKeys.all }),
	});
}

export function useCancelExperiment(experimentId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async () =>
			dataOf(
				await api.POST("/experiments/{experiment_id}/cancel", {
					params: { path: { experiment_id: experimentId } },
				}),
			),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: experimentKeys.all }),
	});
}

export function useRenameExperiment(experimentId: string) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (name: string) =>
			dataOf(
				await api.PATCH("/experiments/{experiment_id}", {
					params: { path: { experiment_id: experimentId } },
					body: { name },
				}),
			),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: experimentKeys.all }),
	});
}

export function useDeleteExperiment() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (experimentId: string) => {
			await api.DELETE("/experiments/{experiment_id}", {
				params: { path: { experiment_id: experimentId } },
			});
		},
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: experimentKeys.all }),
	});
}

export function useDeleteExperiments() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (experimentIds: string[]) =>
			dataOf(
				await api.POST("/experiments/batch-delete", {
					body: { experiment_ids: experimentIds },
				}),
			),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: experimentKeys.all }),
	});
}
