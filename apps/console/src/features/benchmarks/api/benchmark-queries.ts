import { queryOptions } from "@tanstack/react-query";
import { api, dataOf } from "@/shared/api/client";
import { FAST_POLL_INTERVAL_MS } from "@/shared/api/polling";
import { isAnyInstalling } from "../model/install-steps";

export const benchmarkKeys = {
	all: ["benchmarks"] as const,
	list: () => [...benchmarkKeys.all, "list"] as const,
};

export const benchmarksQueryOptions = () =>
	queryOptions({
		queryKey: benchmarkKeys.list(),
		queryFn: async () => dataOf(await api.GET("/benchmarks")),
		refetchInterval: (query) =>
			isAnyInstalling(query.state.data) ? FAST_POLL_INTERVAL_MS : false,
	});
