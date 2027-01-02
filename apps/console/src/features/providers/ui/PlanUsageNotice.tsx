import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ExternalLinkIcon } from "@/shared/ui/icons";
import { useProviders } from "../api/provider-queries";
import type { ProviderSelection, Subscription } from "../model/provider-types";
import { subscriptionsOf } from "../model/subscriptions";

type Selections = readonly (ProviderSelection | null | undefined)[];

export function useSubscriptions(selections: Selections): Subscription[] {
	const providers = useProviders();
	if (providers.status !== "ready") return [];
	return subscriptionsOf(
		providers.catalog.types,
		providers.connections,
		selections,
	);
}

/** Before a large job: names each subscription that one of its models runs on. */
export function PlanUsageNotice({ selections }: { selections: Selections }) {
	return useSubscriptions(selections).map((subscription) => (
		<Alert key={subscription.name} tone="notice">
			<span>
				{`Uses your ${subscription.name}. Large jobs can reach its limit.`}
				{subscription.overage_note && ` ${subscription.overage_note}`}
			</span>
			<ManageUsageLink subscription={subscription} />
		</Alert>
	));
}

export function ManageUsageLink({
	subscription,
}: {
	subscription: Subscription;
}) {
	return (
		<Button asChild variant="text">
			<a href={subscription.usage_url} target="_blank" rel="noreferrer">
				Manage usage
				<ExternalLinkIcon size={14} aria-hidden="true" />
			</a>
		</Button>
	);
}
