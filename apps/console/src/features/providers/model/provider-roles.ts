import type {
	ConnectionState,
	ProviderCapability,
	ProviderConnectionView,
	ProviderRole,
	RoleDefaultsView,
} from "./provider-types";

export const ROLE_CAPABILITY: Record<ProviderRole, ProviderCapability> = {
	llm: "llm",
	judge_llm: "llm",
	enrichment_llm: "llm",
	chunk_context_llm: "llm",
	entity_extraction_llm: "llm",
	vision_llm: "llm",
	embedding: "embedding",
	decision: "decision",
	routing_decision: "decision",
	rerank_decision: "decision",
	rerank: "rerank",
};

export const CAPABILITY_LABELS: Record<ProviderCapability, string> = {
	llm: "LLM",
	embedding: "Embedding",
	decision: "Decision",
	rerank: "Rerank",
	document_parser: "Document parser",
};

export const ROLE_LABELS: Record<ProviderRole, string> = {
	llm: "LLM",
	judge_llm: "Evidence judge LLM",
	enrichment_llm: "Enrichment LLM",
	chunk_context_llm: "Chunk context LLM",
	entity_extraction_llm: "Entity extraction LLM",
	vision_llm: "Vision LLM",
	embedding: "Embedding",
	decision: "Judge",
	routing_decision: "Routing model",
	rerank_decision: "Rerank decision model",
	rerank: "Rerank",
};

export const PROVIDER_ROLES: ProviderRole[] = [
	"llm",
	"judge_llm",
	"enrichment_llm",
	"chunk_context_llm",
	"entity_extraction_llm",
	"vision_llm",
	"embedding",
	"decision",
	"routing_decision",
	"rerank_decision",
	"rerank",
];

export const CAPABILITY_ROLES: Record<ProviderCapability, ProviderRole[]> = {
	llm: [
		"llm",
		"judge_llm",
		"enrichment_llm",
		"chunk_context_llm",
		"entity_extraction_llm",
		"vision_llm",
	],
	embedding: ["embedding"],
	decision: ["decision", "routing_decision", "rerank_decision"],
	rerank: ["rerank"],
	// An index names its parser, so no role has a default one.
	document_parser: [],
};

export const LOCAL_CONNECTION_ID = "builtin:local";

export const isProviderRole = (role: string): role is ProviderRole =>
	PROVIDER_ROLES.some((providerRole) => providerRole === role);

export const roleLabel = (role: string) =>
	isProviderRole(role) ? ROLE_LABELS[role] : role;

export const connectionsForRole = (
	role: ProviderRole,
	connections: ProviderConnectionView[],
) =>
	connections.filter((connection) =>
		connection.enabled_capabilities.includes(ROLE_CAPABILITY[role]),
	);

const BACKGROUND_TEST_WINDOW_MS = 30_000;

export function isAwaitingBackgroundTest(
	connection: { status: { state: ConnectionState }; updated_at: string | null },
	now: number,
): boolean {
	if (connection.status.state !== "unverified" || !connection.updated_at) {
		return false;
	}
	return now - Date.parse(connection.updated_at) < BACKGROUND_TEST_WINDOW_MS;
}

const ROLE_FALLBACK_LABELS: Partial<Record<ProviderRole, string>> = {
	judge_llm: "uses LLM",
	enrichment_llm: "uses LLM",
	decision: "off",
	routing_decision: "uses Judge",
	rerank_decision: "uses Judge",
};

export function describeRoleDefault(
	role: ProviderRole,
	defaults: RoleDefaultsView,
	connections: ProviderConnectionView[],
): string {
	const selection = defaults.defaults[role];
	if (!selection) return ROLE_FALLBACK_LABELS[role] ?? "none";
	const connection = connections.find(
		(candidate) => candidate.connection_id === selection.connection_id,
	);
	return `${connection?.display_name ?? selection.connection_id}, ${selection.model}`;
}
