import { z } from "zod";

import {
	activeConnectionOf,
	connectionsForKind,
	INFRASTRUCTURE_KINDS,
} from "./infrastructure-catalog";
import type {
	InfrastructureConnectionView,
	InfrastructureKind,
	InfrastructureTypeView,
} from "./infrastructure-types";

export const infrastructureSearchSchema = z.object({
	connection: z.string().optional(),
});

export type InfrastructureSearch = z.infer<typeof infrastructureSearchSchema>;

export const KIND_CONTENTS: Record<InfrastructureKind, string> = {
	vector_store: "Holds the chunks and indexes of every knowledge base.",
	database: "Holds run history, datasets and experiments.",
	graph_store:
		"Holds the concept graph used by the knowledge graph strategy and agentic link following.",
};

export const SOURCE_LABELS = {
	environment: "From environment",
	user: "Added here",
	builtin: "Built in",
} as const;

// With nothing chosen in the URL, open the first active store, so the page never starts empty.
export function selectedConnectionOf(
	connections: InfrastructureConnectionView[],
	connectionId: string | undefined,
): InfrastructureConnectionView | null {
	const chosen = connections.find(
		(connection) => connection.connection_id === connectionId,
	);
	if (chosen) return chosen;
	for (const kind of INFRASTRUCTURE_KINDS) {
		const active = activeConnectionOf(connections, kind);
		if (active) return active;
	}
	return connections[0] ?? null;
}

export function availableInfrastructureTypes(
	infrastructureTypes: readonly InfrastructureTypeView[],
	connections: readonly InfrastructureConnectionView[],
): InfrastructureTypeView[] {
	const connectedTypes = new Set(
		connections.map((connection) => connection.infrastructure_type),
	);
	return infrastructureTypes.filter(
		(infrastructureType) =>
			infrastructureType.user_creatable &&
			!connectedTypes.has(infrastructureType.infrastructure_type),
	);
}

export interface StorageBay {
	kind: InfrastructureKind;
	active: InfrastructureConnectionView | null;
	standby: InfrastructureConnectionView[];
	available: InfrastructureTypeView[];
}

export function storageBays(
	connections: InfrastructureConnectionView[],
	infrastructureTypes: readonly InfrastructureTypeView[],
): StorageBay[] {
	const addableTypes = availableInfrastructureTypes(
		infrastructureTypes,
		connections,
	);
	return INFRASTRUCTURE_KINDS.map((kind) => {
		const active = activeConnectionOf(connections, kind);
		return {
			kind,
			active,
			standby: connectionsForKind(connections, kind).filter(
				(connection) => connection !== active,
			),
			available: addableTypes.filter(
				(infrastructureType) => infrastructureType.kind === kind,
			),
		};
	});
}
