import { ExternalLinkIcon, InfoIcon } from "@/shared/ui/icons";
import type { Subscription } from "../model/provider-types";

/** What the provider says that its plan is for, when the plan has a narrow use. */
export function SubscriptionRule({
	subscription,
}: {
	subscription: Subscription;
}) {
	if (!subscription.usage_rule) return null;
	return (
		<p className="chunk-context-note">
			<InfoIcon size={14} aria-hidden="true" />
			<span>
				{subscription.usage_rule}
				{subscription.usage_rule_url && (
					<>
						{" "}
						<a
							href={subscription.usage_rule_url}
							target="_blank"
							rel="noreferrer"
						>
							Read the rule
							<ExternalLinkIcon size={12} aria-hidden="true" />
						</a>
					</>
				)}
			</span>
		</p>
	);
}
