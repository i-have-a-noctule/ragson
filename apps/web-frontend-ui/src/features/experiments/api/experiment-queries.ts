import { queryOptions, useQuery } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import { pollUntilTerminal } from "@/shared/api/polling";

export const experimentKeys = {
	all: ["experiments"] as const,
	list: () => [...experimentKeys.all, "list"] as const,
	executionDefaults: () =>
		[...experimentKeys.all, "execution-defaults"] as const,
	detail: (experimentId: string) =>
		[...experimentKeys.all, "detail", experimentId] as const,
	comparison: (experimentId: string, baselineExperimentId: string) =>
		[
			...experimentKeys.all,
			"comparison",
			experimentId,
			baselineExperimentId,
		] as const,
};

export const experimentsQueryOptions = () =>
	queryOptions({
		queryKey: experimentKeys.list(),
		queryFn: async () => dataOf(await api.GET("/experiments")),
	});

export const executionDefaultsQueryOptions = () =>
	queryOptions({
		queryKey: experimentKeys.executionDefaults(),
		queryFn: async () =>
			dataOf(await api.GET("/experiments/execution-defaults")),
		staleTime: Number.POSITIVE_INFINITY,
	});

export const experimentQueryOptions = (experimentId: string) =>
	queryOptions({
		queryKey: experimentKeys.detail(experimentId),
		queryFn: async () =>
			dataOf(
				await api.GET("/experiments/{experiment_id}", {
					params: { path: { experiment_id: experimentId } },
				}),
			),
		refetchInterval: (query) => pollUntilTerminal(query.state.data?.status),
	});

export const experimentComparisonQueryOptions = (
	experimentId: string,
	baselineExperimentId: string,
) =>
	queryOptions({
		queryKey: experimentKeys.comparison(experimentId, baselineExperimentId),
		queryFn: async () =>
			dataOf(
				await api.GET("/experiments/{experiment_id}/comparison", {
					params: {
						path: { experiment_id: experimentId },
						query: { baseline_experiment_id: baselineExperimentId },
					},
				}),
			),
	});

export function useExperiments() {
	return useQuery(experimentsQueryOptions());
}
