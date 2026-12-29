import { isProblemState } from "@/shared/lib/connection-status";
import type {
	DatabaseCopyStatus,
	InfrastructureConnectionView,
	InfrastructureDefaultSource,
	InfrastructureKind,
	InfrastructureTypeView,
} from "./infrastructure-types";

export const INFRASTRUCTURE_KINDS: InfrastructureKind[] = [
	"vector_store",
	"database",
	"graph_store",
	"lexical_store",
];

export const KIND_LABELS: Record<InfrastructureKind, string> = {
	vector_store: "Vector store",
	database: "App database",
	graph_store: "Graph store",
	lexical_store: "Lexical store",
};

export const DEFAULT_SOURCE_LABELS: Record<
	InfrastructureDefaultSource,
	string
> = {
	user: "set here",
	environment: "from environment",
	fallback: "default",
	none: "not configured",
};

const MANAGED_SERVICE_LABEL = "Managed service";

export const typesForKind = (
	types: InfrastructureTypeView[],
	kind: InfrastructureKind,
) => types.filter((infrastructureType) => infrastructureType.kind === kind);

export const connectionsForKind = (
	connections: InfrastructureConnectionView[],
	kind: InfrastructureKind,
) => connections.filter((connection) => connection.kind === kind);

export const activeConnectionOf = (
	connections: InfrastructureConnectionView[],
	kind: InfrastructureKind,
) =>
	connectionsForKind(connections, kind).find(
		(connection) => connection.active,
	) ?? null;

/** The vector stores an index can be built in: every one that is not failing or locked, the active one first. */
export const vectorStoreConnectionsOf = (
	connections: InfrastructureConnectionView[],
) =>
	connectionsForKind(connections, "vector_store")
		.filter(
			(connection) =>
				!isProblemState(connection.status.state) &&
				connection.status.state !== "locked",
		)
		.sort((first, second) => Number(second.active) - Number(first.active));

/** A failing vector store gives no index rows, so the screens that list indexes name it instead. */
export const failingVectorStoresOf = (
	connections: InfrastructureConnectionView[],
) =>
	connectionsForKind(connections, "vector_store").filter(
		(connection) => connection.status.state === "failing",
	);

// Mirrors unreachable_connection_ids of ragson_server/application/indexes/stores.py: such a
// store may hold the default index, so the server never makes a first index the default then.
const UNANSWERING_STATES: ReadonlySet<string> = new Set([
	"failing",
	"locked",
	"unsupported",
]);

/** The vector stores that do not answer, which the server counts as a possible default. */
export const unansweringVectorStoresOf = (
	connections: InfrastructureConnectionView[],
) =>
	connectionsForKind(connections, "vector_store").filter((connection) =>
		UNANSWERING_STATES.has(connection.status.state),
	);

export const selectableConnectionsFor = (
	connections: InfrastructureConnectionView[],
	kind: InfrastructureKind,
) =>
	connectionsForKind(connections, kind).filter(
		(connection) => !connection.active && connection.status.state !== "locked",
	);

export const describeVersionRequirement = (
	infrastructureType: InfrastructureTypeView,
) =>
	infrastructureType.minimum_server_version
		? `Requires ${infrastructureType.server_product} ${infrastructureType.minimum_server_version} or newer.`
		: `${infrastructureType.server_product} is a managed service, so there is no server version to check.`;

export const versionLabel = (infrastructureType: InfrastructureTypeView) =>
	infrastructureType.minimum_server_version
		? `${infrastructureType.server_product} ${infrastructureType.minimum_server_version} or newer`
		: MANAGED_SERVICE_LABEL;

export function describeCopy(databaseCopy: DatabaseCopyStatus): string {
	if (databaseCopy.state === "running") return "Copy running";
	if (databaseCopy.state === "failed") {
		return `Copy failed: ${databaseCopy.error ?? "unknown error"}`;
	}
	return `Copy finished · ${databaseCopy.testsets_copied} testsets, ${databaseCopy.experiments_copied} experiments, ${databaseCopy.prompts_copied} answer approaches, ${databaseCopy.evaluators_copied} metrics written by you, ${databaseCopy.judge_prompts_copied} judge prompts, ${databaseCopy.chunk_contexts_copied} chunk contexts, ${databaseCopy.entity_extractions_copied} extracted chunks, ${databaseCopy.entity_graphs_copied} entity graph records`;
}

export function describeReadOnlySource(
	connection: InfrastructureConnectionView,
	infrastructureType: InfrastructureTypeView | undefined,
) {
	if (connection.source === "builtin")
		return "Always available. Its settings come from the backend configuration.";
	const environmentVariables =
		infrastructureType?.environment_variables.join(", ");
	return environmentVariables
		? `Configured from environment variables: ${environmentVariables}`
		: "Configured from environment variables.";
}
