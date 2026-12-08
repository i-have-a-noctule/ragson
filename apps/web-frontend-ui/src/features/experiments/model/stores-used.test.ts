import { expect, test } from "vitest";

import { storesUsedRows } from "./stores-used";

test("each store reads as its kind, name and version", () => {
	expect(
		storesUsedRows([
			{
				kind: "lexical_store",
				connection_id: "builtin:sqlite_fts5",
				store_type: "sqlite_fts5",
				display_name: "SQLite FTS5 (default)",
				server_version: "3.54.1",
			},
			{
				kind: "vector_store",
				connection_id: "builtin:chroma",
				store_type: "chroma",
				display_name: "Chroma (local server)",
				server_version: null,
			},
		]),
	).toEqual([
		{
			connectionId: "builtin:sqlite_fts5",
			kindLabel: "Lexical store",
			store: "SQLite FTS5 (default)",
			version: "3.54.1",
		},
		{
			connectionId: "builtin:chroma",
			kindLabel: "Vector store",
			store: "Chroma (local server)",
			version: "Not reported",
		},
	]);
});
