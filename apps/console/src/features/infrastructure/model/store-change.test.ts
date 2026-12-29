import { expect, test } from "vitest";
import type {
	InfrastructureConnectionView,
	InfrastructureTypeView,
} from "./infrastructure-types";
import { storeChoicesOf } from "./store-change";

const typeOf = (infrastructureType: string, kind = "vector_store") =>
	({
		infrastructure_type: infrastructureType,
		kind,
		display_name: infrastructureType,
	}) as InfrastructureTypeView;

const storeOf = (infrastructureType: string, active: boolean) =>
	({
		infrastructure_type: infrastructureType,
		kind: "vector_store",
		active,
	}) as InfrastructureConnectionView;

test("the choices leave the active store out and put the connected ones first", () => {
	expect(
		storeChoicesOf(
			[
				typeOf("chroma"),
				typeOf("qdrant"),
				typeOf("weaviate"),
				typeOf("neo4j", "graph_store"),
			],
			[storeOf("qdrant", true), storeOf("weaviate", false)],
		).map((choice) => [choice.type, choice.isConnected]),
	).toEqual([
		["weaviate", true],
		["chroma", false],
	]);
});
