import { queryOptions, useQuery } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";

export const promptKeys = {
	all: ["prompts"] as const,
	list: () => [...promptKeys.all, "list"] as const,
	detail: (promptId: string) =>
		[...promptKeys.all, "detail", promptId] as const,
};

export const promptsQueryOptions = () =>
	queryOptions({
		queryKey: promptKeys.list(),
		queryFn: async () => dataOf(await api.GET("/prompts")),
	});

export const promptQueryOptions = (promptId: string) =>
	queryOptions({
		queryKey: promptKeys.detail(promptId),
		queryFn: async () =>
			dataOf(
				await api.GET("/prompts/{prompt_id}", {
					params: { path: { prompt_id: promptId } },
				}),
			),
	});

export function usePrompts() {
	return useQuery(promptsQueryOptions());
}
