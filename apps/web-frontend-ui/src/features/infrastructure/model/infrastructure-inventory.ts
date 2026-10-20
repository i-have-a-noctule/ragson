import { z } from "zod";

import {
	activeConnectionOf,
	INFRASTRUCTURE_KINDS,
} from "./infrastructure-catalog";
import type {
	InfrastructureConnectionView,
	InfrastructureKind,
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
