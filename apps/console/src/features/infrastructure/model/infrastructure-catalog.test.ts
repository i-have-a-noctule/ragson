import { expect, test } from "vitest";

import {
	describeCopy,
	describeReadOnlySource,
	failingVectorStoresOf,
	unansweringVectorStoresOf,
	vectorStoreConnectionsOf,
} from "./infrastructure-catalog";
import type { InfrastructureConnectionView } from "./infrastructure-types";

const chroma: InfrastructureConnectionView = {
	connection_id: "builtin:chroma",
	infrastructure_type: "chroma",
	type_display_name: "Chroma",
	kind: "vector_store",
	display_name: "Chroma",
	source: "builtin",
	editable: false,
	active: true,
	settings: {},
	secret_hints: {},
	status: { state: "ok", checks: [] },
	created_at: null,
	updated_at: null,
};

test("describes where a read-only connection comes from", () => {
	expect(describeReadOnlySource(chroma, undefined)).toMatch(/Always available/);
	expect(
		describeReadOnlySource({ ...chroma, source: "environment" }, undefined),
	).toBe("Configured from environment variables.");
});

test("describes a database copy", () => {
	const copy = {
		source_connection_id: "a",
		target_connection_id: "b",
		state: "succeeded" as const,
		testsets_copied: 1,
		experiments_copied: 0,
		prompts_copied: 2,
		evaluators_copied: 3,
		judge_prompts_copied: 1,
		chunk_contexts_copied: 0,
		entity_extractions_copied: 0,
		entity_graphs_copied: 0,
		started_at: "2026-01-01T00:00:00Z",
	};
	expect(describeCopy(copy)).toBe(
		"Copy finished · 1 testsets, 0 experiments, 2 answer approaches, 3 metrics written by you, 1 judge prompts, 0 chunk contexts, 0 extracted chunks, 0 entity graph records",
	);
	expect(describeCopy({ ...copy, state: "failed" })).toBe(
		"Copy failed: unknown error",
	);
});

test("lists the vector stores an index can be built in, the active one first", () => {
	const qdrant = {
		...chroma,
		connection_id: "env:qdrant",
		infrastructure_type: "qdrant" as const,
		active: true,
	};
	const standby = { ...chroma, active: false };
	const failing = {
		...chroma,
		connection_id: "user:weaviate",
		active: false,
		status: { state: "failing" as const, checks: [] },
	};
	const database = {
		...chroma,
		connection_id: "builtin:sqlite",
		kind: "database" as const,
	};
	expect(
		vectorStoreConnectionsOf([standby, failing, database, qdrant]).map(
			(connection) => connection.connection_id,
		),
	).toEqual(["env:qdrant", "builtin:chroma"]);
});

test("names the failing vector stores, whose indexes are not listed", () => {
	const failing = {
		...chroma,
		status: { state: "failing" as const, checks: [] },
	};
	const failingDatabase = { ...failing, kind: "database" as const };
	expect(failingVectorStoresOf([chroma, failing, failingDatabase])).toEqual([
		failing,
	]);
});

test("a failing, locked or unsupported vector store may hold the default index", () => {
	const failing = {
		...chroma,
		connection_id: "user:weaviate",
		status: { state: "failing" as const, checks: [] },
	};
	const locked = {
		...chroma,
		connection_id: "user:pinecone",
		status: { state: "locked" as const, checks: [] },
	};
	const lockedDatabase = { ...locked, kind: "database" as const };
	expect(
		unansweringVectorStoresOf([chroma, failing, locked, lockedDatabase]).map(
			(connection) => connection.connection_id,
		),
	).toEqual(["user:weaviate", "user:pinecone"]);
});
