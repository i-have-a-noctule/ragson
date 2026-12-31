import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ExternalLinkIcon } from "@/shared/ui/icons";
import { useProviders } from "../api/provider-queries";
import { CHATGPT_USAGE_URL, isPlanSelection } from "../model/chatgpt-plan";
import type { ProviderSelection } from "../model/provider-types";

/** Before a large job: names the plan that it uses, when one of its models runs on a ChatGPT plan. */
export function PlanUsageNotice({
	selections,
}: {
	selections: readonly (ProviderSelection | null | undefined)[];
}) {
	const providers = useProviders();
	const usesPlan =
		providers.status === "ready" &&
		selections.some((selection) =>
			isPlanSelection(providers.connections, selection),
		);
	if (!usesPlan) return null;
	return (
		<Alert tone="notice">
			<span>Uses your ChatGPT plan. Large jobs can reach its limit.</span>
			<ManageUsageLink />
		</Alert>
	);
}

export function ManageUsageLink() {
	return (
		<Button asChild variant="text">
			<a href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer">
				Manage usage
				<ExternalLinkIcon size={14} aria-hidden="true" />
			</a>
		</Button>
	);
}
