import { isProblemState } from "@/shared/lib/connection-status";
import { compareProviderPopularity } from "./provider-popularity";
import { LOCAL_CONNECTION_ID, ROLE_CAPABILITY } from "./provider-roles";
import type {
	ProviderConnectionView,
	ProviderRole,
	ProviderType,
	ProviderTypeView,
	RoleDefaultsView,
} from "./provider-types";

// The judge LLM is not a tab: it uses the LLM default, and a run can pick its own judge.
export const ROLE_TABS = ["llm", "embedding", "rerank", "decision"] as const;
export type RoleTab = (typeof ROLE_TABS)[number];

export const isRoleTab = (value: string): value is RoleTab =>
	ROLE_TABS.some((tab) => tab === value);

export const ROLE_TITLES: Record<RoleTab, string> = {
	llm: "LLM",
	embedding: "Embedding",
	rerank: "Rerank",
	decision: "Decision",
};

export const ROLE_DESCRIPTIONS: Record<RoleTab, string> = {
	llm: "The default language model for every job that needs one: writing answers, rewriting queries, running agents and judging answers. A run can choose a different LLM for each job.",
	embedding:
		"Turns chunks and questions into vectors. Changing it needs an index built with the new model.",
	rerank:
		"A reranker scores each retrieved chunk against the question and reorders them before the answer. The default is a small cross-encoder that runs on this machine; Cohere, Jina or Voyage can replace it.",
	decision:
		"Makes yes or no calls, such as the correctness check during evaluation. Leave it unset to skip them.",
};

export const ROLE_SUMMARIES: Record<RoleTab, string> = {
	llm: "Writes answers, rewrites questions, runs agents and judges answers.",
	embedding: "Turns chunks and questions into vectors.",
	rerank: "Reorders the retrieved passages before the answer.",
	decision: "Makes yes or no calls during evaluation.",
};

export const OPTIONAL_ROLES: ReadonlySet<ProviderRole> = new Set([
	"rerank",
	"decision",
]);

export interface RoleProviders {
	connected: ProviderConnectionView[];
	available: ProviderTypeView[];
}

const byPopularityThenName = (
	first: ProviderConnectionView,
	second: ProviderConnectionView,
) =>
	compareProviderPopularity(first.provider_type, second.provider_type) ||
	first.display_name.localeCompare(second.display_name);

export function roleProviders(
	role: RoleTab,
	connections: readonly ProviderConnectionView[],
	providerTypes: readonly ProviderTypeView[],
): RoleProviders {
	const capability = ROLE_CAPABILITY[role];
	const connectedTypes = new Set(
		connections.map((connection) => connection.provider_type),
	);
	return {
		connected: connections
			.filter((connection) =>
				connection.enabled_capabilities.includes(capability),
			)
			.sort(byPopularityThenName),
		available: providerTypes
			.filter(
				(providerType) =>
					providerType.capabilities.includes(capability) &&
					!connectedTypes.has(providerType.provider_type) &&
					providerType.provider_type !== "local",
			)
			.sort((first, second) =>
				compareProviderPopularity(first.provider_type, second.provider_type),
			),
	};
}

export function providerFiltersOf(providers: RoleProviders): ProviderType[] {
	const providerTypes = new Set<ProviderType>([
		...providers.connected.map((connection) => connection.provider_type),
		...providers.available.map((providerType) => providerType.provider_type),
	]);
	return [...providerTypes].sort(compareProviderPopularity);
}

export function filteredRoleProviders(
	providers: RoleProviders,
	providerFilter: ProviderType | null,
): RoleProviders {
	if (providerFilter === null) return providers;
	return {
		connected: providers.connected.filter(
			(connection) => connection.provider_type === providerFilter,
		),
		available: providers.available.filter(
			(providerType) => providerType.provider_type === providerFilter,
		),
	};
}

export function initialRoleConnectionId(
	role: RoleTab,
	defaults: RoleDefaultsView,
	providers: RoleProviders,
): string | null {
	const defaultConnectionId = defaults.defaults[role]?.connection_id;
	const servesTheRole = providers.connected.some(
		(connection) => connection.connection_id === defaultConnectionId,
	);
	if (defaultConnectionId && servesTheRole) return defaultConnectionId;
	const remoteConnection = providers.connected.find(
		(connection) => connection.connection_id !== LOCAL_CONNECTION_ID,
	);
	return (
		remoteConnection?.connection_id ??
		providers.connected[0]?.connection_id ??
		null
	);
}

export function isRoleDefault(
	role: RoleTab,
	defaults: RoleDefaultsView,
	connectionId: string,
): boolean {
	const isChosenOnPurpose = defaults.sources[role] !== "fallback";
	return (
		isChosenOnPurpose && defaults.defaults[role]?.connection_id === connectionId
	);
}

export interface RoleProblem {
	connection: ProviderConnectionView;
	roles: RoleTab[];
}

// One entry per connection that needs a fix, with the default roles that depend on it.
export function roleProblems(
	defaults: RoleDefaultsView,
	connections: readonly ProviderConnectionView[],
): RoleProblem[] {
	return connections
		.filter((connection) => isProblemState(connection.status.state))
		.map((connection) => ({
			connection,
			roles: ROLE_TABS.filter(
				(role) =>
					defaults.defaults[role]?.connection_id === connection.connection_id,
			),
		}))
		.filter((problem) => problem.roles.length > 0);
}
