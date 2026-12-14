import type { components } from "@/shared/api/schema.gen";

export type HealthStatus = components["schemas"]["HealthStatus"];

export type HealthState = "checking" | "syncing" | "ok" | "degraded" | "down";

export interface BackendHealth {
	state: HealthState;
	text: string;
}

export const CHECKING_HEALTH: BackendHealth = {
	state: "checking",
	text: "Checking backend",
};

export const DOWN_HEALTH: BackendHealth = {
	state: "down",
	text: "Backend unreachable",
};

// A proxy in front of something else can answer /health too; only ragson_server sends these fields.
export function isRagBackendHealth(candidate: unknown): boolean {
	if (typeof candidate !== "object" || candidate === null) return false;
	const graphStore =
		"graph_store" in candidate ? candidate.graph_store : undefined;
	return (
		"vector_store" in candidate &&
		typeof candidate.vector_store === "boolean" &&
		"database" in candidate &&
		typeof candidate.database === "boolean" &&
		(typeof graphStore === "boolean" || graphStore === null)
	);
}

export function describeHealth(health: HealthStatus): BackendHealth {
	if (health.status === "ok")
		return describeKnowledgeBaseSync(health.knowledge_bases);
	const unreachableStores = [
		health.vector_store === false && "Vector store",
		health.database === false && "App database",
		health.graph_store === false && "Graph store",
		health.lexical_store === false && "Lexical store",
	].filter(Boolean);
	return {
		state: "degraded",
		text: `${unreachableStores.join(" and ")} unreachable`,
	};
}

function describeKnowledgeBaseSync(
	knowledgeBaseSync: HealthStatus["knowledge_bases"],
): BackendHealth {
	if (knowledgeBaseSync === "syncing")
		return { state: "syncing", text: "Syncing knowledge bases" };
	if (knowledgeBaseSync === "failed")
		return { state: "degraded", text: "Knowledge base sync failed" };
	return { state: "ok", text: "Backend connected" };
}
