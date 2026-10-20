import { queryOptions, useQueries } from "@tanstack/react-query";
import { isAwaitingBackgroundTest } from "@/features/providers";
import { messageOf } from "@/shared/api/api-error";
import { api, dataOf } from "@/shared/api/client";
import { POLL_INTERVAL_MS, pollUntilTerminal } from "@/shared/api/polling";
import type {
	DatabaseCopyStatus,
	InfrastructureCatalogResponse,
	InfrastructureConnectionView,
	InfrastructureDefaultsView,
} from "../model/infrastructure-types";

export const infrastructureKeys = {
	all: ["infrastructure"] as const,
	catalog: () => [...infrastructureKeys.all, "types"] as const,
	connections: () => [...infrastructureKeys.all, "connections"] as const,
	defaults: () => [...infrastructureKeys.all, "defaults"] as const,
	databaseCopy: () => [...infrastructureKeys.all, "database-copy"] as const,
};

export const infrastructureCatalogQueryOptions = () =>
	queryOptions({
		queryKey: infrastructureKeys.catalog(),
		queryFn: async () => dataOf(await api.GET("/infrastructure/types")),
	});

export const infrastructureConnectionsQueryOptions = () =>
	queryOptions({
		queryKey: infrastructureKeys.connections(),
		queryFn: async () => dataOf(await api.GET("/infrastructure/connections")),
		refetchInterval: (query) => {
			const now = Date.now();
			const isAwaitingTest = query.state.data?.some((connection) =>
				isAwaitingBackgroundTest(connection, now),
			);
			return isAwaitingTest ? POLL_INTERVAL_MS : false;
		},
	});

export const infrastructureDefaultsQueryOptions = () =>
	queryOptions({
		queryKey: infrastructureKeys.defaults(),
		queryFn: async () => dataOf(await api.GET("/infrastructure/defaults")),
	});

export const databaseCopyQueryOptions = () =>
	queryOptions({
		queryKey: infrastructureKeys.databaseCopy(),
		queryFn: async (): Promise<DatabaseCopyStatus | null> => {
			const { data } = await api.GET("/infrastructure/database-copy");
			return data ?? null;
		},
		refetchInterval: (query) => pollUntilTerminal(query.state.data?.state),
	});

export type InfrastructureState =
	| { status: "loading" }
	| {
			status: "ready";
			catalog: InfrastructureCatalogResponse;
			connections: InfrastructureConnectionView[];
			defaults: InfrastructureDefaultsView;
			databaseCopy: DatabaseCopyStatus | null;
	  }
	| { status: "failed"; message: string };

export function useInfrastructure(): InfrastructureState & {
	retry: () => void;
} {
	const queries = useQueries({
		queries: [
			infrastructureCatalogQueryOptions(),
			infrastructureConnectionsQueryOptions(),
			infrastructureDefaultsQueryOptions(),
			databaseCopyQueryOptions(),
		],
	});
	const [catalog, connections, defaults, databaseCopy] = queries;
	const retry = () => {
		for (const query of queries) void query.refetch();
	};
	if (
		catalog.data &&
		connections.data &&
		defaults.data &&
		databaseCopy.isSuccess
	) {
		return {
			status: "ready",
			catalog: catalog.data,
			connections: connections.data,
			defaults: defaults.data,
			databaseCopy: databaseCopy.data,
			retry,
		};
	}
	const failedQuery = queries.find((query) => query.isError);
	if (failedQuery) {
		return {
			status: "failed",
			message: messageOf(failedQuery.error, "Could not load infrastructure."),
			retry,
		};
	}
	return { status: "loading", retry };
}
