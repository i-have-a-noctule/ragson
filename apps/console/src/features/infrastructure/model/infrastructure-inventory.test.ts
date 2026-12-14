import { expect, test } from "vitest";

import {
	connectionAddress,
	infrastructureConnectionSearchSchema,
	makeActiveBlockReason,
	otherConnectionsLabel,
	storageBays,
} from "./infrastructure-inventory";
import type { InfrastructureConnectionView } from "./infrastructure-types";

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

test("each bay holds its active store and the standby ones", () => {
	const [vectorBay, databaseBay, graphBay, lexicalBay] = storageBays([
		sqlite,
		chroma,
		standbyChroma,
	]);
	expect(vectorBay.kind).toBe("vector_store");
	expect(vectorBay.active).toBe(chroma);
	expect(vectorBay.standby).toEqual([standbyChroma]);
	expect(databaseBay.active).toBe(sqlite);
	expect(databaseBay.standby).toEqual([]);
	expect(graphBay.active).toBeNull();
	expect(graphBay.standby).toEqual([]);
	expect(lexicalBay.kind).toBe("lexical_store");
	expect(lexicalBay.active).toBeNull();
});

test("a bay lists its failing standby connections apart", () => {
	const failingChroma: InfrastructureConnectionView = {
		...standbyChroma,
		connection_id: "user:chroma-local",
		status: { state: "failing", checks: [] },
	};
	const [vectorBay, databaseBay] = storageBays([
		sqlite,
		chroma,
		standbyChroma,
		failingChroma,
	]);
	expect(vectorBay.standby).toEqual([standbyChroma, failingChroma]);
	expect(vectorBay.standbyProblems).toEqual([failingChroma]);
	expect(databaseBay.standbyProblems).toEqual([]);
});

test("counts the other connections and names the failing ones", () => {
	expect(otherConnectionsLabel(1, 0)).toBe("1 other connection");
	expect(otherConnectionsLabel(2, 0)).toBe("2 other connections");
	expect(otherConnectionsLabel(2, 1)).toBe("2 other connections, 1 failing");
});

test("keeps a known kind in the URL and drops anything else", () => {
	expect(
		infrastructureConnectionSearchSchema.parse({ kind: "graph_store" }),
	).toEqual({ kind: "graph_store" });
	expect(infrastructureConnectionSearchSchema.parse({ kind: "cache" })).toEqual(
		{ kind: undefined },
	);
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

test("makeActiveBlockReason blocks only stores whose test did not pass", () => {
	expect(makeActiveBlockReason("failing")).toBe("Test passes first");
	expect(makeActiveBlockReason("degraded")).toBe("Test passes first");
	expect(makeActiveBlockReason("unsupported")).toBe("Test passes first");
	expect(makeActiveBlockReason("ok")).toBeNull();
	expect(makeActiveBlockReason("unverified")).toBeNull();
});
