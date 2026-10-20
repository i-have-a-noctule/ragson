import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type { components } from "@/shared/api/schema.gen";
import type { BatchSubmissionRecord } from "../model/playground-runs";
import type { BatchRequest } from "../model/playground-types";
import { playgroundKeys } from "./batch-queries";

type BatchRequestBody = components["schemas"]["BatchRequest"];

export function useSubmitBatch() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async ({
			batch,
		}: {
			batch: BatchRequest;
			indexDescriptions: Record<string, string>;
		}) =>
			dataOf(
				await api.POST("/rag/batch", {
					body: {
						...batch,
						// The generated type marks every defaulted parameter as required; the backend fills in
						// the ones a request leaves out, so only the changed ones are sent.
						parameters: batch.parameters as BatchRequestBody["parameters"],
					},
				}),
			),
		onSuccess: (submission, { batch, indexDescriptions }) => {
			const record: BatchSubmissionRecord = {
				batch,
				indexDescriptions,
				submittedAt: Date.now(),
			};
			queryClient.setQueryData(
				playgroundKeys.submission(submission.job_id),
				record,
			);
		},
	});
}
