import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api, dataOf } from "@/shared/api/client";
import type {
	CreateInfrastructureConnectionRequest,
	InfrastructureKind,
	UpdateInfrastructureConnectionRequest,
} from "../model/infrastructure-types";
import { infrastructureKeys } from "./infrastructure-queries";

function useInvalidateInfrastructure() {
	const queryClient = useQueryClient();
	return () =>
		queryClient.invalidateQueries({ queryKey: infrastructureKeys.all });
}

export function useCreateInfrastructureConnection() {
	const invalidateInfrastructure = useInvalidateInfrastructure();
	return useMutation({
		mutationFn: async (connection: CreateInfrastructureConnectionRequest) =>
			dataOf(
				await api.POST("/infrastructure/connections", { body: connection }),
			),
		onSuccess: invalidateInfrastructure,
	});
}

export function useUpdateInfrastructureConnection() {
	const invalidateInfrastructure = useInvalidateInfrastructure();
	return useMutation({
		mutationFn: async ({
			connectionId,
			changes,
		}: {
			connectionId: string;
			changes: UpdateInfrastructureConnectionRequest;
		}) =>
			dataOf(
				await api.PATCH("/infrastructure/connections/{connection_id}", {
					params: { path: { connection_id: connectionId } },
					body: changes,
				}),
			),
		onSuccess: invalidateInfrastructure,
	});
}

export function useDeleteInfrastructureConnection() {
	const invalidateInfrastructure = useInvalidateInfrastructure();
	return useMutation({
		mutationFn: async (connectionId: string) => {
			await api.DELETE("/infrastructure/connections/{connection_id}", {
				params: { path: { connection_id: connectionId } },
			});
		},
		onSuccess: invalidateInfrastructure,
	});
}

export function useDeleteInfrastructureConnections() {
	const invalidateInfrastructure = useInvalidateInfrastructure();
	return useMutation({
		mutationFn: async (connectionIds: string[]) =>
			dataOf(
				await api.POST("/infrastructure/connections/batch-delete", {
					body: { connection_ids: connectionIds },
				}),
			),
		onSettled: invalidateInfrastructure,
	});
}

export function useTestInfrastructureConnection() {
	const invalidateInfrastructure = useInvalidateInfrastructure();
	return useMutation({
		mutationFn: async (connectionId: string) =>
			dataOf(
				await api.POST("/infrastructure/connections/{connection_id}/test", {
					params: { path: { connection_id: connectionId } },
				}),
			),
		onSuccess: invalidateInfrastructure,
	});
}

export function useUpdateInfrastructureDefaults() {
	const queryClient = useQueryClient();
	const refetchEveryScreen = () => queryClient.invalidateQueries();
	return useMutation({
		mutationFn: async ({
			active,
			copyDatabaseData = false,
		}: {
			active: Partial<Record<InfrastructureKind, string | null>>;
			copyDatabaseData?: boolean;
		}) =>
			dataOf(
				await api.PUT("/infrastructure/defaults", {
					body: { active, copy_database_data: copyDatabaseData },
				}),
			),
		onSuccess: refetchEveryScreen,
	});
}
