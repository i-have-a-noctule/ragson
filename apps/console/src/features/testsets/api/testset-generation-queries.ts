import { queryOptions } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import {
	FAST_POLL_INTERVAL_MS,
	isTerminal,
	POLL_INTERVAL_MS,
	pollUntilTerminal,
} from "@/shared/api/polling";
import { testsetKeys } from "./testset-queries";

export const testsetGenerationQueryOptions = (generationId: string) =>
	queryOptions({
		queryKey: testsetKeys.generation(generationId),
		queryFn: async () =>
			dataOf(
				await api.GET("/testsets/generations/{generation_id}", {
					params: { path: { generation_id: generationId } },
				}),
			),
		refetchInterval: (query) =>
			pollUntilTerminal(query.state.data?.status, FAST_POLL_INTERVAL_MS),
		// A 404 means the server forgot the job (a restart or eviction); retrying cannot help.
		retry: false,
	});

/** Every generation the server tracks, polled while one of them still runs. */
export const testsetGenerationsQueryOptions = () =>
	queryOptions({
		queryKey: testsetKeys.generations(),
		queryFn: async () => dataOf(await api.GET("/testsets/generations")),
		refetchInterval: (query) =>
			query.state.data?.some((generation) => !isTerminal(generation.status))
				? POLL_INTERVAL_MS
				: false,
	});
