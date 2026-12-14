import { queryOptions } from "@tanstack/react-query";
import { api, dataOf } from "@/shared/api/client";
import { BackendUnreachableError } from "@/shared/api/errors";
import { pollUntilTerminal } from "@/shared/api/polling";
import { isRagBackendHealth } from "../model/backend-health";

const NOT_RAG_BACKEND_MESSAGE =
	"The service behind RAG_API_URL is not rag-backend.";

export const healthKeys = {
	all: ["health"] as const,
};

export const healthQueryOptions = () =>
	queryOptions({
		queryKey: healthKeys.all,
		queryFn: async () => {
			const health = dataOf(await api.GET("/health"));
			if (!isRagBackendHealth(health)) {
				throw new BackendUnreachableError(NOT_RAG_BACKEND_MESSAGE);
			}
			return health;
		},
		retry: false,
		refetchInterval: (query) =>
			pollUntilTerminal(query.state.data?.knowledge_bases),
	});
