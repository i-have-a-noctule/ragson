import { compareProviderPopularity } from "./provider-popularity";
import { LOCAL_CONNECTION_ID, ROLE_CAPABILITY } from "./provider-roles";
import type {
	ProviderCapability,
	ProviderConnectionView,
	ProviderRole,
	ProviderType,
	ProviderTypeView,
	RoleDefaultsView,
} from "./provider-types";

export const ROLE_TAB_ORDER: readonly ProviderRole[] = [
	"llm",
	"judge_llm",
	"embedding",
	"rerank",
	"decision",
];
export const CONNECTIONS_TAB = "connections";
export const PROVIDER_TABS = [...ROLE_TAB_ORDER, CONNECTIONS_TAB] as const;
export type ProviderTab = (typeof PROVIDER_TABS)[number];

export const ROLE_TITLES: Record<ProviderRole, string> = {
	llm: "Answer LLM",
	judge_llm: "Judge LLM",
	embedding: "Embedding",
	rerank: "Rerank",
	decision: "Decision",
};

export const ROLE_DESCRIPTIONS: Record<ProviderRole, string> = {
	llm: "Writes every answer. Strategies that rewrite queries or run an agent call it too.",
	judge_llm:
		"Scores answers during evaluation. Without its own default it uses the answer LLM.",
	embedding:
		"Turns chunks and questions into vectors. Changing it needs an index built with the new model.",
	rerank:
		"Reorders retrieved chunks before the answer. A dedicated reranker scores each pair; any connected LLM can also rerank the list in one call.",
	decision:
		"Makes yes or no calls, such as the correctness check during evaluation. Leave it unset to skip them.",
};

export const OPTIONAL_ROLES: ReadonlySet<ProviderRole> = new Set([
	"judge_llm",
	"rerank",
	"decision",
]);

const MAX_PROVIDER_FILTERS = 6;

export interface RoleProviders {
	dedicated: ProviderConnectionView[];
	listwise: ProviderConnectionView[];
	available: ProviderTypeView[];
}

const byPopularityThenName = (
	first: ProviderConnectionView,
	second: ProviderConnectionView,
) =>
	compareProviderPopularity(first.provider_type, second.provider_type) ||
	first.display_name.localeCompare(second.display_name);

export function roleProviders(
	role: ProviderRole,
	connections: readonly ProviderConnectionView[],
	providerTypes: readonly ProviderTypeView[],
): RoleProviders {
	const capability = ROLE_CAPABILITY[role];
	const serves = (connection: ProviderConnectionView) =>
		connection.enabled_capabilities.includes(capability);
	const isListwiseReranker = (connection: ProviderConnectionView) =>
		role === "rerank" &&
		!serves(connection) &&
		connection.enabled_capabilities.includes("llm");
	const connectedTypes = new Set(
		connections.map((connection) => connection.provider_type),
	);
	return {
		dedicated: connections.filter(serves).sort(byPopularityThenName),
		listwise: connections.filter(isListwiseReranker).sort(byPopularityThenName),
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
		...providers.dedicated.map((connection) => connection.provider_type),
		...providers.listwise.map((connection) => connection.provider_type),
		...providers.available.map((providerType) => providerType.provider_type),
	]);
	return [...providerTypes]
		.sort(compareProviderPopularity)
		.slice(0, MAX_PROVIDER_FILTERS);
}

export function filteredRoleProviders(
	providers: RoleProviders,
	providerFilter: ProviderType | null,
): RoleProviders {
	if (providerFilter === null) return providers;
	const isChosen = (providerType: ProviderType) =>
		providerType === providerFilter;
	return {
		dedicated: providers.dedicated.filter((connection) =>
			isChosen(connection.provider_type),
		),
		listwise: providers.listwise.filter((connection) =>
			isChosen(connection.provider_type),
		),
		available: providers.available.filter((providerType) =>
			isChosen(providerType.provider_type),
		),
	};
}

export function listingCapabilityFor(
	role: ProviderRole,
	connection: ProviderConnectionView,
): ProviderCapability {
	const capability = ROLE_CAPABILITY[role];
	return connection.enabled_capabilities.includes(capability)
		? capability
		: "llm";
}

export function initialRoleConnectionId(
	role: ProviderRole,
	defaults: RoleDefaultsView,
	providers: RoleProviders,
): string | null {
	const defaultConnectionId = defaults.defaults[role]?.connection_id;
	if (defaultConnectionId) return defaultConnectionId;
	const remoteConnection = [...providers.dedicated, ...providers.listwise].find(
		(connection) => connection.connection_id !== LOCAL_CONNECTION_ID,
	);
	return (
		remoteConnection?.connection_id ??
		providers.dedicated[0]?.connection_id ??
		null
	);
}

export function isRoleDefault(
	role: ProviderRole,
	defaults: RoleDefaultsView,
	connectionId: string,
): boolean {
	const isChosenOnPurpose = defaults.sources[role] !== "fallback";
	return (
		isChosenOnPurpose && defaults.defaults[role]?.connection_id === connectionId
	);
}
