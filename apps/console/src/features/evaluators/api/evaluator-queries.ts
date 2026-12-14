import { queryOptions, useQuery } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";

export const evaluatorKeys = {
	all: ["evaluators"] as const,
	list: () => [...evaluatorKeys.all, "list"] as const,
	detail: (evaluatorId: string) =>
		[...evaluatorKeys.all, "detail", evaluatorId] as const,
};

export const evaluatorsQueryOptions = () =>
	queryOptions({
		queryKey: evaluatorKeys.list(),
		queryFn: async () => dataOf(await api.GET("/evaluators")),
	});

export const evaluatorQueryOptions = (evaluatorId: string) =>
	queryOptions({
		queryKey: evaluatorKeys.detail(evaluatorId),
		queryFn: async () =>
			dataOf(
				await api.GET("/evaluators/{evaluator_id}", {
					params: { path: { evaluator_id: evaluatorId } },
				}),
			),
	});

export function useEvaluators() {
	return useQuery(evaluatorsQueryOptions());
}
