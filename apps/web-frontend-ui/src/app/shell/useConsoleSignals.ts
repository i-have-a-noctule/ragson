import { useQuery } from "@tanstack/react-query";

import { datasetsQueryOptions } from "@/features/datasets";
import { experimentsQueryOptions } from "@/features/experiments";
import { infrastructureConnectionsQueryOptions } from "@/features/infrastructure";
import { knowledgeBasesQueryOptions } from "@/features/knowledge-bases";
import { providerConnectionsQueryOptions } from "@/features/providers";
import { parameterCatalogQueryOptions } from "@/features/strategies";
import {
	architecturesSignal,
	connectionsHealth,
	connectionsSignal,
	datasetsSignal,
	experimentsSignal,
	knowledgeBasesSignal,
	type SectionSignal,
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
	const datasets = useQuery(datasetsQueryOptions());
	const providers = useQuery(providerConnectionsQueryOptions());
	const stores = useQuery(infrastructureConnectionsQueryOptions());
	const architectures = useQuery(parameterCatalogQueryOptions());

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
	if (datasets.data) signals["/datasets"] = datasetsSignal(datasets.data);
	if (providerStates) signals["/providers"] = connectionsSignal(providerStates);
	if (storeStates) signals["/infrastructure"] = connectionsSignal(storeStates);

	const running: RunningExperiment[] = (experiments.data ?? [])
		.filter((item) => item.status === "running")
		.map((item) => ({ experimentId: item.experiment_id, name: item.name }));

	return {
		signals,
		running,
		modelsHealth: providerStates ? connectionsHealth(providerStates) : null,
		storageHealth: storeStates ? connectionsHealth(storeStates) : null,
	};
}
