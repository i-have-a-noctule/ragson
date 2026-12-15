import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { knowledgeBaseKeys } from "@/features/knowledge-bases";
import { testsetKeys } from "@/features/testsets";
import { api, dataOf } from "@/shared/api/client";
import type { BenchmarkName } from "../model/benchmark-types";
import { benchmarkKeys } from "./benchmark-queries";

export function useInstallBenchmark() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (benchmarkId: BenchmarkName) =>
			dataOf(
				await api.POST("/benchmarks/{benchmark_id}/install", {
					params: { path: { benchmark_id: benchmarkId } },
				}),
			),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: benchmarkKeys.all }),
	});
}

/** The install ends on the server, after the request, so the lists that gain its records load again then. */
export function useRefreshAfterInstall(isInstalled: boolean) {
	const queryClient = useQueryClient();
	useEffect(() => {
		if (!isInstalled) return;
		void queryClient.invalidateQueries({ queryKey: knowledgeBaseKeys.all });
		void queryClient.invalidateQueries({ queryKey: testsetKeys.all });
	}, [isInstalled, queryClient]);
}
