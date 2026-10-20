import { queryOptions, useQuery } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";

export const historyKeys = {
	all: ["history"] as const,
	list: () => [...historyKeys.all, "list"] as const,
	detail: (executionId: string) =>
		[...historyKeys.all, "detail", executionId] as const,
};

export const executionsQueryOptions = () =>
	queryOptions({
		queryKey: historyKeys.list(),
		queryFn: async () => dataOf(await api.GET("/history")),
	});

export const executionQueryOptions = (executionId: string) =>
	queryOptions({
		queryKey: historyKeys.detail(executionId),
		queryFn: async () =>
			dataOf(
				await api.GET("/history/{execution_id}", {
					params: { path: { execution_id: executionId } },
				}),
			),
		staleTime: Number.POSITIVE_INFINITY,
	});

export function useExecutions(isEnabled = true) {
	return useQuery({ ...executionsQueryOptions(), enabled: isEnabled });
}
