import { useMutation, useQueryClient } from "@tanstack/react-query";

import { strategyKeys } from "@/features/strategies";
import { api, dataOf } from "@/shared/api/client";
import type {
	CreateProviderConnectionRequest,
	DefaultTemperatures,
	DraftConnectionTestRequest,
	ProviderCapability,
	ProviderRole,
	ProviderSelection,
	UpdateProviderConnectionRequest,
} from "../model/provider-types";
import { providerKeys } from "./provider-queries";

function useInvalidateProviders() {
	const queryClient = useQueryClient();
	return () => queryClient.invalidateQueries({ queryKey: providerKeys.all });
}

export function useCreateProviderConnection() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async (connection: CreateProviderConnectionRequest) =>
			dataOf(await api.POST("/providers/connections", { body: connection })),
		onSuccess: invalidateProviders,
	});
}

/** Leaves the console: OpenAI opens in this tab and returns to the screen that started it. */
export function useStartChatGPTSignIn() {
	return useMutation({
		mutationFn: async (connectionId: string | null) =>
			dataOf(
				await api.POST("/providers/chatgpt-plan/sign-in", {
					body: { connection_id: connectionId },
				}),
			),
		onSuccess: ({ authorize_url }) => window.location.assign(authorize_url),
	});
}

export function useUpdateProviderConnection() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async ({
			connectionId,
			changes,
		}: {
			connectionId: string;
			changes: UpdateProviderConnectionRequest;
		}) =>
			dataOf(
				await api.PATCH("/providers/connections/{connection_id}", {
					params: { path: { connection_id: connectionId } },
					body: changes,
				}),
			),
		onSuccess: invalidateProviders,
	});
}

export function useDeleteProviderConnection() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async (connectionId: string) => {
			await api.DELETE("/providers/connections/{connection_id}", {
				params: { path: { connection_id: connectionId } },
			});
		},
		onSuccess: invalidateProviders,
	});
}

export function useDeleteProviderConnections() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async (connectionIds: string[]) =>
			dataOf(
				await api.POST("/providers/connections/batch-delete", {
					body: { connection_ids: connectionIds },
				}),
			),
		onSettled: invalidateProviders,
	});
}

/** Tests several connections one after another; the API has one test per connection. */
export function useTestProviderConnections() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async (connectionIds: string[]) => {
			for (const connectionId of connectionIds) {
				await api.POST("/providers/connections/{connection_id}/test", {
					params: { path: { connection_id: connectionId } },
					body: { models: {} },
				});
			}
		},
		onSettled: invalidateProviders,
	});
}

export function useTestProviderConnection() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async ({
			connectionId,
			models = {},
		}: {
			connectionId: string;
			/** Only these capabilities are tested; with none, every one that has a model is. */
			models?: Partial<Record<ProviderCapability, string>>;
		}) =>
			dataOf(
				await api.POST("/providers/connections/{connection_id}/test", {
					params: { path: { connection_id: connectionId } },
					body: { models },
				}),
			),
		onSuccess: invalidateProviders,
	});
}

/** Tests the values of a connection form. The server stores the result when nothing was edited. */
export function useTestDraftProviderConnection() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async (request: DraftConnectionTestRequest) =>
			dataOf(
				await api.POST("/providers/connections/draft-test", { body: request }),
			),
		onSuccess: invalidateProviders,
	});
}

export function useUpdateRoleDefault() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async ({
			role,
			selection,
		}: {
			role: ProviderRole;
			selection: ProviderSelection | null;
		}) =>
			dataOf(
				await api.PUT("/providers/defaults", {
					body: { defaults: { [role]: selection } },
				}),
			),
		onSuccess: invalidateProviders,
	});
}

export function useUpdateModelCallSettings() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async (attemptsPerCall: number) =>
			dataOf(
				await api.PUT("/providers/call-settings", {
					body: { attempts_per_call: attemptsPerCall },
				}),
			),
		onSuccess: invalidateProviders,
	});
}

export function useUpdateDefaultTemperatures() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (temperatures: DefaultTemperatures) =>
			dataOf(
				await api.PUT("/providers/default-temperatures", {
					body: temperatures,
				}),
			),
		onSuccess: () =>
			Promise.all([
				queryClient.invalidateQueries({ queryKey: providerKeys.all }),
				queryClient.invalidateQueries({ queryKey: strategyKeys.all }),
			]),
	});
}

export function useDownloadLocalModel() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async ({
			modelId,
			capability,
			acceptRemoteCode,
		}: {
			modelId: string;
			capability: ProviderCapability;
			acceptRemoteCode: boolean;
		}) =>
			dataOf(
				await api.POST("/providers/local-models/download", {
					body: {
						model_id: modelId,
						capability,
						accept_remote_code: acceptRemoteCode,
					},
				}),
			),
		onSuccess: invalidateProviders,
	});
}

export function useDeleteLocalModel() {
	const invalidateProviders = useInvalidateProviders();
	return useMutation({
		mutationFn: async (modelId: string) => {
			await api.DELETE("/providers/local-models", {
				params: { query: { model_id: modelId } },
			});
		},
		onSuccess: invalidateProviders,
	});
}
