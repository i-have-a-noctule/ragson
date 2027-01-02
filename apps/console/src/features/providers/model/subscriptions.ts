import type {
	ProviderConnectionView,
	ProviderSelection,
	ProviderTypeView,
	Subscription,
} from "./provider-types";

export const subscriptionOf = (
	providerTypes: readonly Pick<
		ProviderTypeView,
		"provider_type" | "subscription"
	>[],
	connection: { provider_type: string } | undefined,
): Subscription | null =>
	providerTypes.find(
		(providerType) => providerType.provider_type === connection?.provider_type,
	)?.subscription ?? null;

/** Each subscription that pays for one of the selections, named once. */
export function subscriptionsOf(
	providerTypes: Parameters<typeof subscriptionOf>[0],
	connections: readonly Pick<
		ProviderConnectionView,
		"connection_id" | "provider_type"
	>[],
	selections: readonly (ProviderSelection | null | undefined)[],
): Subscription[] {
	const subscriptionsByName = new Map<string, Subscription>();
	for (const selection of selections) {
		const subscription = subscriptionOf(
			providerTypes,
			connections.find(
				(connection) => connection.connection_id === selection?.connection_id,
			),
		);
		if (subscription) subscriptionsByName.set(subscription.name, subscription);
	}
	return [...subscriptionsByName.values()];
}
