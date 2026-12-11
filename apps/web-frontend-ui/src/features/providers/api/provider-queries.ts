import { queryOptions, useQueries, useQuery } from "@tanstack/react-query";

import { messageOf } from "@/shared/api/api-error";
import { api, dataOf } from "@/shared/api/client";
import { FAST_POLL_INTERVAL_MS, POLL_INTERVAL_MS } from "@/shared/api/polling";
import {
	isAwaitingBackgroundTest,
	LOCAL_CONNECTION_ID,
} from "../model/provider-roles";
import type {
	ConnectionModelOption,
	ProviderCapability,
	ProviderCatalogResponse,
	ProviderConnectionView,
	RoleDefaultsView,
} from "../model/provider-types";

export const providerKeys = {
	all: ["providers"] as const,
	catalog: () => [...providerKeys.all, "types"] as const,
	connections: () => [...providerKeys.all, "connections"] as const,
	defaults: () => [...providerKeys.all, "defaults"] as const,
	callSettings: () => [...providerKeys.all, "call-settings"] as const,
	defaultTemperatures: () =>
		[...providerKeys.all, "default-temperatures"] as const,
	localModels: () => [...providerKeys.all, "local-models"] as const,
	localModelInspection: (modelId: string, capability: ProviderCapability) =>
		[...providerKeys.localModels(), "inspect", modelId, capability] as const,
	connectionModels: (
		connectionId: string,
		capability: ProviderCapability,
		live: boolean,
	) => [...providerKeys.all, "models", connectionId, capability, live] as const,
};

export const providerCatalogQueryOptions = () =>
	queryOptions({
		queryKey: providerKeys.catalog(),
		queryFn: async () => dataOf(await api.GET("/providers/types")),
	});

export const providerConnectionsQueryOptions = () =>
	queryOptions({
		queryKey: providerKeys.connections(),
		queryFn: async () => dataOf(await api.GET("/providers/connections")),
		refetchInterval: (query) => {
			const now = Date.now();
			const isAwaitingTest = query.state.data?.some((connection) =>
				isAwaitingBackgroundTest(connection, now),
			);
			return isAwaitingTest ? POLL_INTERVAL_MS : false;
		},
	});

export const roleDefaultsQueryOptions = () =>
	queryOptions({
		queryKey: providerKeys.defaults(),
		queryFn: async () => dataOf(await api.GET("/providers/defaults")),
	});

export const modelCallSettingsQueryOptions = () =>
	queryOptions({
		queryKey: providerKeys.callSettings(),
		queryFn: async () => dataOf(await api.GET("/providers/call-settings")),
	});

export const defaultTemperaturesQueryOptions = () =>
	queryOptions({
		queryKey: providerKeys.defaultTemperatures(),
		queryFn: async () =>
			dataOf(await api.GET("/providers/default-temperatures")),
	});

export const localModelsQueryOptions = () =>
	queryOptions({
		queryKey: providerKeys.localModels(),
		queryFn: async () => dataOf(await api.GET("/providers/local-models")),
		refetchInterval: (query) =>
			query.state.data?.some((model) => model.state === "downloading")
				? FAST_POLL_INTERVAL_MS
				: false,
	});

export const localModelInspectionQueryOptions = (
	modelId: string,
	capability: ProviderCapability,
) =>
	queryOptions({
		queryKey: providerKeys.localModelInspection(modelId, capability),
		queryFn: async () =>
			dataOf(
				await api.POST("/providers/local-models/inspect", {
					body: { model_id: modelId, capability },
				}),
			),
		retry: false,
	});

export const connectionModelsQueryOptions = (
	connectionId: string,
	capability: ProviderCapability,
	live: boolean,
) =>
	queryOptions({
		queryKey: providerKeys.connectionModels(connectionId, capability, live),
		queryFn: async () =>
			dataOf(
				await api.GET("/providers/connections/{connection_id}/models", {
					params: {
						path: { connection_id: connectionId },
						query: { capability, live },
					},
				}),
			),
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
	});

export type ProvidersState =
	| { status: "loading" }
	| {
			status: "ready";
			catalog: ProviderCatalogResponse;
			connections: ProviderConnectionView[];
			defaults: RoleDefaultsView;
	  }
	| { status: "failed"; message: string };

export function useProviders(): ProvidersState & { retry: () => void } {
	const [catalog, connections, defaults] = useQueries({
		queries: [
			providerCatalogQueryOptions(),
			providerConnectionsQueryOptions(),
			roleDefaultsQueryOptions(),
		],
	});
	const retry = () => {
		void catalog.refetch();
		void connections.refetch();
		void defaults.refetch();
	};
	if (catalog.data && connections.data && defaults.data) {
		return {
			status: "ready",
			catalog: catalog.data,
			connections: connections.data,
			defaults: defaults.data,
			retry,
		};
	}
	const failedQuery = [catalog, connections, defaults].find(
		(query) => query.isError,
	);
	if (failedQuery) {
		return {
			status: "failed",
			message: messageOf(failedQuery.error, "Could not load providers."),
			retry,
		};
	}
	return { status: "loading", retry };
}

export function useProviderConnections() {
	return useQuery(providerConnectionsQueryOptions());
}

const SEARCHABLE_CAPABILITIES: ProviderCapability[] = [
	"llm",
	"embedding",
	"decision",
];

export type ConnectionCatalogsState =
	| { status: "idle" }
	| { status: "loading" }
	| {
			status: "ready";
			options: ConnectionModelOption[];
			unreachableConnections: string[];
	  };

export function useConnectionCatalogs(
	connections: ProviderConnectionView[],
	isSearching: boolean,
): ConnectionCatalogsState {
	const requests = connections
		.filter((connection) => connection.connection_id !== LOCAL_CONNECTION_ID)
		.flatMap((connection) =>
			SEARCHABLE_CAPABILITIES.filter((capability) =>
				connection.enabled_capabilities.includes(capability),
			).map((capability) => ({ connection, capability })),
		);
	const results = useQueries({
		queries: requests.map(({ connection, capability }) => ({
			...connectionModelsQueryOptions(
				connection.connection_id,
				capability,
				false,
			),
			enabled: isSearching,
		})),
	});
	if (!isSearching) return { status: "idle" };
	if (results.some((result) => result.isPending)) return { status: "loading" };
	const options: ConnectionModelOption[] = [];
	const unreachableConnections = new Set<string>();
	results.forEach((result, requestIndex) => {
		const { connection } = requests[requestIndex];
		if (!result.data) {
			unreachableConnections.add(connection.display_name);
			return;
		}
		options.push(
			...result.data.map((option) => ({
				connectionId: connection.connection_id,
				option,
			})),
		);
	});
	return {
		status: "ready",
		options,
		unreachableConnections: [...unreachableConnections],
	};
}
