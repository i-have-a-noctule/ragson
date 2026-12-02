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
	embedding: "embedding",
	decision: "decision",
	rerank: "rerank",
};

export const CAPABILITY_LABELS: Record<ProviderCapability, string> = {
	llm: "LLM",
	embedding: "Embedding",
	decision: "Decision",
	rerank: "Rerank",
};

export const ROLE_LABELS: Record<ProviderRole, string> = {
	llm: "LLM",
	judge_llm: "Judge LLM",
	embedding: "Embedding",
	decision: "Decision",
	rerank: "Rerank",
};

export const PROVIDER_ROLES: ProviderRole[] = [
	"llm",
	"judge_llm",
	"embedding",
	"decision",
	"rerank",
];

export const CAPABILITY_ROLES: Record<ProviderCapability, ProviderRole[]> = {
	llm: ["llm", "judge_llm", "rerank"],
	embedding: ["embedding"],
	decision: ["decision"],
	rerank: ["rerank"],
};

export const LOCAL_CONNECTION_ID = "builtin:local";

export const isProviderRole = (role: string): role is ProviderRole =>
	PROVIDER_ROLES.some((providerRole) => providerRole === role);

export const roleLabel = (role: string) =>
	isProviderRole(role) ? ROLE_LABELS[role] : role;

// Any LLM connection can rerank, as an LLM listwise reranker.
export const connectionsForRole = (
	role: ProviderRole,
	connections: ProviderConnectionView[],
) =>
	connections.filter(
		(connection) =>
			connection.enabled_capabilities.includes(ROLE_CAPABILITY[role]) ||
			(role === "rerank" && connection.enabled_capabilities.includes("llm")),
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
	rerank: "LLM reorders passages",
	decision: "off",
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

export function describeConnectionForRole(
	role: ProviderRole,
	connection: ProviderConnectionView,
): string {
	const isListwiseFallback =
		role === "rerank" && !connection.enabled_capabilities.includes("rerank");
	return isListwiseFallback
		? `${connection.display_name} (LLM reorders passages)`
		: connection.display_name;
}
