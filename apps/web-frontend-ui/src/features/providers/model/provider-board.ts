import { compareProviderPopularity } from "./provider-popularity";
import { ROLE_LABELS } from "./provider-roles";
import type {
	ConnectionState,
	ProviderConnectionView,
	ProviderTypeView,
} from "./provider-types";

const HEALTH_ORDER: ConnectionState[] = [
	"ok",
	"degraded",
	"failing",
	"unsupported",
	"locked",
	"unverified",
];

export interface HealthCount {
	state: ConnectionState;
	count: number;
}

export function connectionHealth(
	connections: readonly ProviderConnectionView[],
): HealthCount[] {
	return HEALTH_ORDER.map((state) => ({
		state,
		count: connections.filter((connection) => connection.status.state === state)
			.length,
	})).filter((health) => health.count > 0);
}

export function connectionNote(connection: ProviderConnectionView): string {
	if (connection.default_for_roles.length === 0)
		return connection.provider_display_name;
	return `Default for ${connection.default_for_roles
		.map((role) => ROLE_LABELS[role])
		.join(", ")}`;
}

export function unconnectedProviderTypes(
	providerTypes: readonly ProviderTypeView[],
	connections: readonly ProviderConnectionView[],
): ProviderTypeView[] {
	const connectedTypes = new Set(
		connections.map((connection) => connection.provider_type),
	);
	return providerTypes
		.filter(
			(providerType) =>
				!connectedTypes.has(providerType.provider_type) &&
				providerType.provider_type !== "local",
		)
		.sort((first, second) =>
			compareProviderPopularity(first.provider_type, second.provider_type),
		);
}
