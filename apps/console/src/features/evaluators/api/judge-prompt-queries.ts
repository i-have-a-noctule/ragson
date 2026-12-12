import {
	queryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type {
	JudgeCriterion,
	JudgePromptWrite,
} from "../model/evaluator-types";
import { evaluatorKeys } from "./evaluator-queries";

const judgePromptKey = [...evaluatorKeys.all, "judge"] as const;

export const judgePromptsQueryOptions = () =>
	queryOptions({
		queryKey: judgePromptKey,
		queryFn: async () => dataOf(await api.GET("/evaluators/judge")),
	});

export const useJudgePrompts = () => useQuery(judgePromptsQueryOptions());

function useInvalidateJudgePrompts() {
	const queryClient = useQueryClient();
	return () => queryClient.invalidateQueries({ queryKey: judgePromptKey });
}

const criterionPath = (criterion: JudgeCriterion) => ({
	params: { path: { criterion } },
});

export function useSaveJudgePrompt(criterion: JudgeCriterion) {
	const invalidateJudgePrompts = useInvalidateJudgePrompts();
	return useMutation({
		mutationFn: async (write: JudgePromptWrite) =>
			dataOf(
				await api.PUT("/evaluators/judge/{criterion}", {
					...criterionPath(criterion),
					body: write,
				}),
			),
		onSuccess: invalidateJudgePrompts,
	});
}

export function useRestoreJudgePrompt(criterion: JudgeCriterion) {
	const invalidateJudgePrompts = useInvalidateJudgePrompts();
	return useMutation({
		mutationFn: async () =>
			dataOf(
				await api.DELETE(
					"/evaluators/judge/{criterion}",
					criterionPath(criterion),
				),
			),
		onSuccess: invalidateJudgePrompts,
	});
}
