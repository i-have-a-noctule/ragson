import { useQuery } from "@tanstack/react-query";

import { experimentsQueryOptions } from "@/features/experiments";
import {
	knowledgeBasesQueryOptions,
	useReadyIndexCounts,
} from "@/features/knowledge-bases";
import { mcpStatusQueryOptions } from "@/features/mcp";
import {
	providerConnectionsQueryOptions,
	roleDefaultsQueryOptions,
} from "@/features/providers";
import { testsetsQueryOptions } from "@/features/testsets";
import {
	isUserKnowledgeBase,
	type OnboardingStep,
	onboardingStepsOf,
} from "./onboarding-steps";

export interface OnboardingProgress {
	steps: OnboardingStep[];
	doneCount: number;
}

/**
 * The setup steps of a new install, from the sections' own queries, so the rail shares their
 * cache. Null until every list has loaded.
 */
export function useOnboarding(): OnboardingProgress | null {
	const roleDefaults = useQuery(roleDefaultsQueryOptions());
	const connections = useQuery(providerConnectionsQueryOptions());
	const mcpStatus = useQuery(mcpStatusQueryOptions());
	const knowledgeBases = useQuery(knowledgeBasesQueryOptions());
	const testsets = useQuery(testsetsQueryOptions());
	const experiments = useQuery(experimentsQueryOptions());
	const userKnowledgeBaseIds = (knowledgeBases.data ?? [])
		.filter(isUserKnowledgeBase)
		.map((knowledgeBase) => knowledgeBase.id);
	const readyIndexCounts = useReadyIndexCounts(userKnowledgeBaseIds);

	const isEveryListLoaded =
		roleDefaults.data &&
		connections.data &&
		mcpStatus.data &&
		knowledgeBases.data &&
		testsets.data &&
		experiments.data;
	if (!isEveryListLoaded) return null;
	const steps = onboardingStepsOf({
		roleDefaults: roleDefaults.data,
		connections: connections.data,
		mcpStatus: mcpStatus.data,
		knowledgeBases: knowledgeBases.data,
		readyIndexCounts,
		testsets: testsets.data,
		experiments: experiments.data,
	});
	return {
		steps,
		doneCount: steps.filter((step) => step.state === "done").length,
	};
}
