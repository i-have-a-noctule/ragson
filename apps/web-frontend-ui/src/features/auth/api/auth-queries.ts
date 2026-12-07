import { queryOptions } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";

const SESSION_STALE_TIME_MS = 60_000;

export const authKeys = {
	all: ["auth"] as const,
	session: () => [...authKeys.all, "session"] as const,
};

export const authQueries = {
	session: () =>
		queryOptions({
			queryKey: authKeys.session(),
			queryFn: async () => dataOf(await api.GET("/auth/session")),
			staleTime: SESSION_STALE_TIME_MS,
		}),
};
