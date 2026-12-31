import { z } from "zod";

import { isProblemState } from "@/shared/lib/connection-status";

import {
	activeConnectionOf,
	connectionsForKind,
	INFRASTRUCTURE_KINDS,
	KIND_LABELS,
} from "./infrastructure-catalog";
import type {
	ConnectionState,
	InfrastructureConnectionView,
	InfrastructureKind,
} from "./infrastructure-types";

export const isInfrastructureKind = (
	candidate: unknown,
): candidate is InfrastructureKind =>
	INFRASTRUCTURE_KINDS.some((kind) => kind === candidate);

/** The connection screen keeps the store chooser it was opened from, so Back returns there. */
export const infrastructureConnectionSearchSchema = z.object({
	kind: z
		.custom<InfrastructureKind>(isInfrastructureKind)
		.optional()
		.catch(undefined),
});

export type InfrastructureConnectionSearch = z.infer<
	typeof infrastructureConnectionSearchSchema
>;

export const chooserTitleOf = (kind: InfrastructureKind) =>
	`Choose the ${KIND_LABELS[kind].toLowerCase()}`;

export const KIND_CONTENTS: Record<InfrastructureKind, string> = {
	vector_store: "Holds the chunks and indexes of every knowledge base.",
	database: "Holds test sets and experiments.",
	graph_store:
		"Holds the links between documents, for the Knowledge graph architecture and the link following of Just grep, and the entity graph of each index.",
	lexical_store:
		"Holds the keyword index that BM25 searches. Every ingest writes to it.",
};

export const EMPTY_KIND_NOTES: Record<InfrastructureKind, string> = {
	vector_store:
		"Knowledge bases cannot be indexed until a vector store is active.",
	database:
		"Test sets and experiments cannot be saved until an app database is active.",
	graph_store:
		"The Knowledge graph and Entity graph architectures and the link following of Just grep stay off until a graph store is active.",
	lexical_store:
		"Hybrid search cannot match keywords until a lexical store is active.",
};

export const SOURCE_LABELS = {
	environment: "From environment",
	user: "Added here",
	builtin: "Built in",
} as const;

export interface StorageBay {
	kind: InfrastructureKind;
	active: InfrastructureConnectionView | null;
	standby: InfrastructureConnectionView[];
	standbyProblems: InfrastructureConnectionView[];
}

export function storageBays(
	connections: InfrastructureConnectionView[],
): StorageBay[] {
	return INFRASTRUCTURE_KINDS.map((kind) => {
		const active = activeConnectionOf(connections, kind);
		const standby = connectionsForKind(connections, kind).filter(
			(connection) => connection !== active,
		);
		return {
			kind,
			active,
			standby,
			standbyProblems: standby.filter((connection) =>
				isProblemState(connection.status.state),
			),
		};
	});
}

export function otherConnectionsLabel(
	standbyCount: number,
	failingCount: number,
): string {
	const connectionsLabel =
		standbyCount === 1
			? "1 other connection"
			: `${standbyCount} other connections`;
	return failingCount > 0
		? `${connectionsLabel}, ${failingCount} failing`
		: connectionsLabel;
}

const ADDRESS_SETTINGS = [
	"url",
	"uri",
	"database_url",
	"path",
	"folder",
	"bucket",
] as const;

export function connectionAddress(
	settings: Record<string, string>,
): string | null {
	if (settings.host) {
		return settings.port ? `${settings.host}:${settings.port}` : settings.host;
	}
	const field = ADDRESS_SETTINGS.find((name) => settings[name]);
	return field ? settings[field] : null;
}

export const makeActiveBlockReason = (state: ConnectionState): string | null =>
	isProblemState(state) ? "Test passes first" : null;
