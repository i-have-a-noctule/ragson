import { expect, test } from "vitest";

import {
	availableInfrastructureTypes,
	connectionAddress,
	selectedConnectionOf,
	storageBays,
	storagePanels,
} from "./infrastructure-inventory";
import type {
	InfrastructureConnectionView,
	InfrastructureTypeView,
} from "./infrastructure-types";

const sqlite: InfrastructureConnectionView = {
	connection_id: "builtin:sqlite",
	infrastructure_type: "sqlite",
	type_display_name: "SQLite",
	kind: "database",
	display_name: "SQLite (default)",
	source: "builtin",
	editable: false,
	active: true,
	settings: { path: "data/rag.sqlite3" },
	secret_hints: {},
	status: { state: "ok", checks: [] },
	created_at: null,
	updated_at: null,
};

const chroma: InfrastructureConnectionView = {
	...sqlite,
	connection_id: "builtin:chroma",
	infrastructure_type: "chroma",
	type_display_name: "Chroma",
	kind: "vector_store",
	display_name: "Chroma (default)",
};

const standbyChroma: InfrastructureConnectionView = {
	...chroma,
	connection_id: "env:chroma",
	source: "environment",
	active: false,
};

test("opens the connection named in the URL", () => {
	expect(
		selectedConnectionOf([sqlite, chroma, standbyChroma], "env:chroma"),
	).toBe(standbyChroma);
});

test("falls back to the active vector store, then the next active kind", () => {
	expect(selectedConnectionOf([sqlite, standbyChroma, chroma], undefined)).toBe(
		chroma,
	);
	expect(selectedConnectionOf([standbyChroma, sqlite], "deleted")).toBe(sqlite);
});

test("opens any connection when none is active, and nothing when there are none", () => {
	expect(selectedConnectionOf([standbyChroma], undefined)).toBe(standbyChroma);
	expect(selectedConnectionOf([], undefined)).toBeNull();
});

const typeView = (
	infrastructureType: InfrastructureTypeView["infrastructure_type"],
	kind: InfrastructureTypeView["kind"],
	userCreatable = true,
): InfrastructureTypeView => ({
	infrastructure_type: infrastructureType,
	kind,
	display_name: infrastructureType,
	credential_fields: [],
	documentation_url: "",
	environment_variables: [],
	minimum_server_version: null,
	server_product: infrastructureType,
	user_creatable: userCreatable,
});

const types = [
	typeView("chroma", "vector_store", false),
	typeView("qdrant", "vector_store"),
	typeView("postgres", "database"),
	typeView("sqlite", "database"),
];

test("offers the creatable types that have no connection yet", () => {
	expect(
		availableInfrastructureTypes(types, [sqlite, chroma]).map(
			(infrastructureType) => infrastructureType.infrastructure_type,
		),
	).toEqual(["qdrant", "postgres"]);
});

test("each bay holds its active engine, the standby ones and the types to add", () => {
	const [vectorBay, databaseBay, graphBay] = storageBays(
		[sqlite, chroma, standbyChroma],
		types,
	);
	expect(vectorBay.kind).toBe("vector_store");
	expect(vectorBay.active).toBe(chroma);
	expect(vectorBay.standby).toEqual([standbyChroma]);
	expect(
		vectorBay.available.map(
			(infrastructureType) => infrastructureType.infrastructure_type,
		),
	).toEqual(["qdrant"]);
	expect(databaseBay.active).toBe(sqlite);
	expect(
		databaseBay.available.map(
			(infrastructureType) => infrastructureType.infrastructure_type,
		),
	).toEqual(["postgres"]);
	expect(graphBay.active).toBeNull();
	expect(graphBay.standby).toEqual([]);
});

test("lists each kind's active connection, its standbys, then the vendors to add", () => {
	const panels = storagePanels(
		storageBays([standbyChroma, sqlite, chroma], types),
	);
	expect(
		panels.map((panel) =>
			"connection" in panel
				? panel.connection.connection_id
				: `add:${panel.infrastructureType.infrastructure_type}:${panel.isKindEmpty}`,
		),
	).toEqual([
		"builtin:chroma",
		"env:chroma",
		"add:qdrant:false",
		"builtin:sqlite",
		"add:postgres:false",
	]);
	const neo4j = typeView("neo4j", "graph_store");
	expect(storagePanels(storageBays([], [neo4j]))).toEqual([
		{ kind: "graph_store", infrastructureType: neo4j, isKindEmpty: true },
	]);
});

test("shows host and port, else the first address setting, else nothing", () => {
	expect(connectionAddress({ host: "localhost", port: "8010" })).toBe(
		"localhost:8010",
	);
	expect(connectionAddress({ host: "chroma" })).toBe("chroma");
	expect(
		connectionAddress({ uri: "bolt://localhost:7687", user: "neo4j" }),
	).toBe("bolt://localhost:7687");
	expect(connectionAddress({ path: "data/rag.sqlite3" })).toBe(
		"data/rag.sqlite3",
	);
	expect(connectionAddress({ cloud: "aws", region: "us-east-1" })).toBeNull();
});
