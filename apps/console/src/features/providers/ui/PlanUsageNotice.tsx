import { Alert } from "@/shared/ui/Alert";
import { Button } from "@/shared/ui/button";
import { ExternalLinkIcon } from "@/shared/ui/icons";
import { useProviders } from "../api/provider-queries";
import { CHATGPT_USAGE_URL, isPlanSelection } from "../model/chatgpt-plan";
import type { ProviderSelection } from "../model/provider-types";

type Selections = readonly (ProviderSelection | null | undefined)[];

export function useUsesPlan(selections: Selections): boolean {
	const providers = useProviders();
	return (
		providers.status === "ready" &&
		selections.some((selection) =>
			isPlanSelection(providers.connections, selection),
		)
	);
}

/** Before a large job: names the plan that it uses, when one of its models runs on a ChatGPT subscription. */
export function PlanUsageNotice({ selections }: { selections: Selections }) {
	const usesPlan = useUsesPlan(selections);
	if (!usesPlan) return null;
	return (
		<Alert tone="notice">
			<span>
				Uses your ChatGPT subscription. Large jobs can reach its limit.
			</span>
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
