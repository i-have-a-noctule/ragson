import { queryOptions } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";

export const strategyKeys = {
	all: ["strategies"] as const,
	parameters: () => [...strategyKeys.all, "parameters"] as const,
};

export const parameterCatalogQueryOptions = () =>
	queryOptions({
		queryKey: strategyKeys.parameters(),
		queryFn: async () => dataOf(await api.GET("/rag/strategies/parameters")),
	});
