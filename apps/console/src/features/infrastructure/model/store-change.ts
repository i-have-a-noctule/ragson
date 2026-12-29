import { connectionsForKind, typesForKind } from "./infrastructure-catalog";
import type {
	InfrastructureConnectionView,
	InfrastructureType,
	InfrastructureTypeView,
} from "./infrastructure-types";

/** The tools of the ragson MCP server that the prompt uses. */
export const STORE_CHANGE_TOOLS = [
	"get_status",
	"get_knowledge_base",
	"build_index",
] as const;

export interface StoreChoice {
	type: InfrastructureType;
	label: string;
	isConnected: boolean;
}

/** Every vector store except the active one, the connected ones first. */
export function storeChoicesOf(
	types: InfrastructureTypeView[],
	connections: InfrastructureConnectionView[],
): StoreChoice[] {
	const stores = connectionsForKind(connections, "vector_store");
	const activeType = stores.find((store) => store.active)?.infrastructure_type;
	return typesForKind(types, "vector_store")
		.filter((type) => type.infrastructure_type !== activeType)
		.map((type) => ({
			type: type.infrastructure_type,
			label: type.display_name,
			isConnected: stores.some(
				(store) => store.infrastructure_type === type.infrastructure_type,
			),
		}))
		.sort(
			(first, second) => Number(second.isConnected) - Number(first.isConnected),
		);
}

/** An agent can fill a store that is connected, but only the console can add one. */
export const storeChangePrompt = (label: string) =>
	`Use the ragson skill to build an index (its build-index action) of my knowledge base in ${label}, with the chunking and the embedding model of its default index. Tell me how many chunks you will embed before you start. If ${label} is not connected, stop and tell me to add it in Storage: never ask me for a key.`;
