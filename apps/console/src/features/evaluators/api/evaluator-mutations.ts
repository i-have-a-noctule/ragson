import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type {
	EvaluatorTrialRequest,
	EvaluatorWrite,
} from "../model/evaluator-types";
import { evaluatorKeys } from "./evaluator-queries";

function useInvalidateEvaluators() {
	const queryClient = useQueryClient();
	return () => queryClient.invalidateQueries({ queryKey: evaluatorKeys.all });
}

export function useCreateEvaluator() {
	const invalidateEvaluators = useInvalidateEvaluators();
	return useMutation({
		mutationFn: async (write: EvaluatorWrite) =>
			dataOf(await api.POST("/evaluators", { body: write })),
		onSuccess: invalidateEvaluators,
	});
}

export function useUpdateEvaluator(evaluatorId: string) {
	const invalidateEvaluators = useInvalidateEvaluators();
	return useMutation({
		mutationFn: async (write: EvaluatorWrite) =>
			dataOf(
				await api.PUT("/evaluators/{evaluator_id}", {
					params: { path: { evaluator_id: evaluatorId } },
					body: write,
				}),
			),
		onSuccess: invalidateEvaluators,
	});
}

export function useDeleteEvaluators() {
	const invalidateEvaluators = useInvalidateEvaluators();
	return useMutation({
		mutationFn: async (evaluatorIds: string[]) =>
			dataOf(
				await api.POST("/evaluators/batch-delete", {
					body: { evaluator_ids: evaluatorIds },
				}),
			),
		onSettled: invalidateEvaluators,
	});
}

/** A trial makes paid decision calls and changes nothing, so it invalidates no query. */
export function useEvaluatorTrial() {
	return useMutation({
		mutationFn: async (request: EvaluatorTrialRequest) =>
			dataOf(await api.POST("/evaluators/trial", { body: request })),
	});
}
