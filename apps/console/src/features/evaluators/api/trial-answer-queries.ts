import { queryOptions } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import { evaluatorKeys } from "./evaluator-queries";

/** The answer picker of a trial reads saved experiments under the evaluators key, so this feature never imports experiments. */
const trialAnswerKeys = {
	experiments: () => [...evaluatorKeys.all, "trial-experiments"] as const,
	experiment: (experimentId: string) =>
		[...evaluatorKeys.all, "trial-experiment", experimentId] as const,
};

export const trialExperimentsQueryOptions = () =>
	queryOptions({
		queryKey: trialAnswerKeys.experiments(),
		queryFn: async () => dataOf(await api.GET("/experiments")),
	});

export const trialExperimentQueryOptions = (experimentId: string) =>
	queryOptions({
		queryKey: trialAnswerKeys.experiment(experimentId),
		queryFn: async () =>
			dataOf(
				await api.GET("/experiments/{experiment_id}", {
					params: { path: { experiment_id: experimentId } },
				}),
			),
	});
