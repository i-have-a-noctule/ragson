import { useQuery } from "@tanstack/react-query";
import { evaluatorsQueryOptions } from "@/features/evaluators";
import { experimentsQueryOptions } from "@/features/experiments";
import { infrastructureConnectionsQueryOptions } from "@/features/infrastructure";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";
import { mcpStatusQueryOptions, mcpSummaryOf } from "@/features/mcp";
import { providerConnectionsQueryOptions } from "@/features/providers";
import { parameterCatalogQueryOptions } from "@/features/strategies";
import { testsetsQueryOptions } from "@/features/testsets";
import {
	architecturesSignal,
	connectionsHealth,
	connectionsSignal,
	evalsSignal,
	experimentsSignal,
	knowledgeBasesSignal,
	mcpHealth,
	mcpSignal,
	type SectionSignal,
	testsetsSignal,
} from "./console-signals";
import type { SectionPath } from "./sections";

export interface RunningExperiment {
	experimentId: string;
	name: string;
}

/**
 * Live state for the sidebar status lines, the running-now block and the top bar LEDs. The
 * queries are the sections' own list queries, so the shell shares their cache and polling.
 */
export function useConsoleSignals() {
	const experiments = useQuery(experimentsQueryOptions());
	const knowledgeBases = useQuery(knowledgeBasesQueryOptions());
	const testsets = useQuery(testsetsQueryOptions());
	const providers = useQuery(providerConnectionsQueryOptions());
	const stores = useQuery(infrastructureConnectionsQueryOptions());
	const architectures = useQuery(parameterCatalogQueryOptions());
	const mcp = useQuery(mcpStatusQueryOptions());
	const evaluators = useQuery(evaluatorsQueryOptions());

	const experimentStatuses = experiments.data?.map((item) => item.status);
	const providerStates = providers.data?.map((item) => item.status.state);
	const storeStates = stores.data?.map((item) => item.status.state);

	const signals: Partial<Record<SectionPath, SectionSignal>> = {};
	if (architectures.data)
		signals["/strategies"] = architecturesSignal(architectures.data.length);
	if (experimentStatuses) {
		signals["/experiments"] = experimentsSignal(experimentStatuses);
	}
	if (knowledgeBases.data)
		signals["/knowledge-bases"] = knowledgeBasesSignal(knowledgeBases.data);
	if (testsets.data) signals["/testsets"] = testsetsSignal(testsets.data);
	if (providerStates) signals["/providers"] = connectionsSignal(providerStates);
	if (storeStates) signals["/infrastructure"] = connectionsSignal(storeStates);
	if (evaluators.data)
		signals["/evals"] = evalsSignal(evaluators.data.evaluators);
	const mcpSummary = mcp.data ? mcpSummaryOf(mcp.data) : null;
	if (mcpSummary) signals["/mcp"] = mcpSignal(mcpSummary);

	const running: RunningExperiment[] = (experiments.data ?? [])
		.filter((item) => item.status === "running")
		.map((item) => ({ experimentId: item.experiment_id, name: item.name }));

	return {
		signals,
		running,
		modelsHealth: providerStates ? connectionsHealth(providerStates) : null,
		storageHealth: storeStates ? connectionsHealth(storeStates) : null,
		mcpHealth:
			mcp.data && mcpSummary
				? mcpHealth(mcpSummary, mcp.data.active_window_minutes)
				: null,
	};
}
