import { type Subscription, subscriptionOf } from "@/features/providers";
import type { Experiment } from "./experiment-types";

export interface StoppedPlan {
	subscription: Subscription;
	connectionId: string;
}

/** The plan that stopped the experiment: the one that the reason names, else its first plan. */
export function stoppedPlanOf(
	experiment: Pick<Experiment, "providers_used" | "stopped_reason">,
	providerTypes: Parameters<typeof subscriptionOf>[0],
): StoppedPlan | null {
	const plans = (experiment.providers_used ?? []).flatMap((provider) => {
		const subscription = subscriptionOf(providerTypes, provider);
		return subscription
			? [{ subscription, connectionId: provider.connection_id }]
			: [];
	});
	return (
		plans.find(({ subscription }) =>
			experiment.stopped_reason?.includes(subscription.name),
		) ??
		plans[0] ??
		null
	);
}
