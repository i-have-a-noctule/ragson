import { expect, test } from "vitest";

import { selectedConnectionOf } from "./infrastructure-inventory";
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
