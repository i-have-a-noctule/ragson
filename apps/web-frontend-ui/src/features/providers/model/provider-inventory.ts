import { z } from "zod";
import { compareProviderPopularity } from "./provider-popularity";
import type {
	ConnectionSource,
	ProviderConnectionView,
	ProviderType,
	ProviderTypeView,
} from "./provider-types";
import { CONNECTIONS_TAB, PROVIDER_TABS, type ProviderTab } from "./role-tabs";

export const PROVIDER_VIEWS = ["overview", "models"] as const;
export type ProviderView = (typeof PROVIDER_VIEWS)[number];

export const providersSearchSchema = z.object({
	tab: z.enum(PROVIDER_TABS).optional().catch(undefined),
	connection: z.string().optional(),
	view: z.enum(PROVIDER_VIEWS).optional().catch(undefined),
});

export type ProvidersSearch = z.infer<typeof providersSearchSchema>;

export const ALL_MODELS_ITEM_ID = "all-models";
const AVAILABLE_ITEM_PREFIX = "available:";

const LOCAL_PROVIDER_TYPE: ProviderType = "local";

export const SOURCE_LABELS: Record<ConnectionSource, string> = {
	environment: "From environment",
	user: "Added here",
	builtin: "Built in",
};

export type InventorySelection =
	| { kind: "catalog" }
	| { kind: "connection"; connectionId: string }
	| { kind: "available"; providerType: string };

export const availableItemId = (providerType: ProviderType) =>
	`${AVAILABLE_ITEM_PREFIX}${providerType}`;

export function inventorySelectionOf(itemId: string): InventorySelection {
	if (itemId === ALL_MODELS_ITEM_ID) return { kind: "catalog" };
	if (itemId.startsWith(AVAILABLE_ITEM_PREFIX))
		return {
			kind: "available",
			providerType: itemId.slice(AVAILABLE_ITEM_PREFIX.length),
		};
	return { kind: "connection", connectionId: itemId };
}

const isInUse = (connection: ProviderConnectionView) =>
	connection.default_for_roles.length > 0;

export function connectedInventoryOrder(
	connections: readonly ProviderConnectionView[],
): ProviderConnectionView[] {
	return [...connections].sort(
		(first, second) =>
			Number(isInUse(second)) - Number(isInUse(first)) ||
			compareProviderPopularity(first.provider_type, second.provider_type) ||
			first.display_name.localeCompare(second.display_name),
	);
}

export function availableProviderTypes(
	providerTypes: readonly ProviderTypeView[],
	connections: readonly ProviderConnectionView[],
): ProviderTypeView[] {
	const connectedProviderTypes = new Set(
		connections.map((connection) => connection.provider_type),
	);
	return providerTypes
		.filter(
			(providerType) =>
				providerType.provider_type !== LOCAL_PROVIDER_TYPE &&
				!connectedProviderTypes.has(providerType.provider_type),
		)
		.sort((first, second) =>
			compareProviderPopularity(first.provider_type, second.provider_type),
		);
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
	return roleCount === 1 ? "In use · 1 role" : `In use · ${roleCount} roles`;
}

export function activeProviderTab(search: ProvidersSearch): ProviderTab {
	if (search.tab) return search.tab;
	return search.connection ? CONNECTIONS_TAB : "llm";
}
