import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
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

// The install ends on the server after the request and adds a knowledge base and a test set,
// whose features import this one, so every loaded list reloads instead of naming their keys.
export function useRefreshAfterInstall(isInstalled: boolean) {
	const queryClient = useQueryClient();
	useEffect(() => {
		if (!isInstalled) return;
		void queryClient.invalidateQueries();
	}, [isInstalled, queryClient]);
}
