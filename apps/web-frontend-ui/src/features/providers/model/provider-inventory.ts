import { z } from "zod";

import type {
	ConnectionSource,
	ProviderConnectionView,
} from "./provider-types";

export const PROVIDER_VIEWS = ["overview", "models"] as const;
export type ProviderView = (typeof PROVIDER_VIEWS)[number];

export const providersSearchSchema = z.object({
	connection: z.string().optional(),
	view: z.enum(PROVIDER_VIEWS).optional().catch(undefined),
});

export type ProvidersSearch = z.infer<typeof providersSearchSchema>;

export const ALL_MODELS_ITEM_ID = "all-models";

export const SOURCE_LABELS: Record<ConnectionSource, string> = {
	environment: "From environment",
	user: "Added here",
	builtin: "Built in",
};

const SOURCE_ORDER: ConnectionSource[] = ["environment", "user", "builtin"];

export interface ConnectionSourceGroup {
	source: ConnectionSource;
	connections: ProviderConnectionView[];
}

export function connectionsBySource(
	connections: ProviderConnectionView[],
): ConnectionSourceGroup[] {
	return SOURCE_ORDER.map((source) => ({
		source,
		connections: connections.filter(
			(connection) => connection.source === source,
		),
	})).filter((group) => group.connections.length > 0);
}

export const findConnection = (
	connections: ProviderConnectionView[],
	connectionId: string | undefined,
) =>
	connections.find((connection) => connection.connection_id === connectionId) ??
	null;

export function describeRoleCount(connection: ProviderConnectionView) {
	const roleCount = connection.default_for_roles.length;
	if (roleCount === 0) return undefined;
	return roleCount === 1 ? "1 role" : `${roleCount} roles`;
}
