import { queryOptions } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import { strategyKeys } from "./strategy-queries";

export const enrichmentCatalogQueryOptions = () =>
	queryOptions({
		queryKey: [...strategyKeys.all, "query-enrichment"] as const,
		queryFn: async () => dataOf(await api.GET("/rag/query-enrichment")),
	});
