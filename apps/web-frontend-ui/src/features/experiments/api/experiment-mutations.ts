import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type { components } from "@/shared/api/schema.gen";
import type { ExperimentRequest } from "../model/experiment-types";
import { experimentKeys } from "./experiment-queries";

type ExperimentRequestBody = components["schemas"]["ExperimentRequest"];

export function useSubmitExperiment() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (request: ExperimentRequest) =>
			dataOf(
				await api.POST("/experiments", {
					body: {
						...request,
						// The generated type marks every defaulted parameter as required; the backend fills in
						// the ones a request leaves out, so only the changed ones are sent.
						parameters:
							request.parameters as ExperimentRequestBody["parameters"],
					},
				}),
			),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: experimentKeys.all }),
	});
}
